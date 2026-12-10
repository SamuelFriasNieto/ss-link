import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { branchFolder, runGate } from './gate.mjs';

const TREE = 'tree-actual';
const BASE = 'base-main';
const BRANCH = 'feat/x';
const numstat = (changes) => changes.map((c) => `${c.added}\t${c.removed}\t${c.path}`).join('\n');
const nameStatus = (changes) => changes.map((c) => `${c.status ?? 'M'}\t${c.path}`).join('\n');

const big = [{ path: 'packages/features/x/src/logic/index.ts', added: 50, removed: 0 }];
const readme3 = [{ path: 'README.md', added: 3, removed: 0 }];

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function writeReports(dir, reports) {
  mkdirSync(dir, { recursive: true });
  reports.forEach((r, i) => {
    const f = join(dir, `${r.tree}.md`);
    writeFileSync(f, `---\ntree: ${r.tree}\nbase: ${r.base}\nround: ${r.round}\nblocking: ${r.blocking}\n---\n`);
    const t = new Date(2026, 11, 7, 10, i);
    utimesSync(f, t, t);
  });
}

/**
 * Dependencias falsas de la puerta.
 * - changes: cambios desde la última revisión de la rama (o la base) hasta TREE
 * - reports: informes de esta rama [{ tree, base, round, blocking }], del más antiguo al más reciente
 * - otherBranchReports: informes de otra rama, que no deben contar
 * - unstaged / untracked: archivos del disco que no van en el commit (modificados sin `git add`, o nuevos sin añadir)
 */
function deps({ checksFail = false, changes = [], reports = [], otherBranchReports = [], gitThrows = false, dirty = true, unstaged = [], untracked = [] } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-gate-'));
  dirs.push(tmp);
  const reviewsRoot = join(tmp, 'reviews');
  writeReports(join(reviewsRoot, branchFolder(BRANCH)), reports);
  writeReports(join(reviewsRoot, branchFolder('otra')), otherBranchReports);
  const ran = [];
  const git = (args) => {
    if (gitThrows) throw new Error('git roto');
    const key = args.join(' ');
    if (key.startsWith('merge-base')) return BASE;
    if (key === 'write-tree') return TREE;
    if (key === 'rev-parse --abbrev-ref HEAD') return BRANCH;
    if (key.startsWith('status')) return dirty ? ' M a.ts' : '';
    if (key.startsWith('diff --name-only')) return unstaged.join('\n');
    if (key.startsWith('ls-files --others')) return untracked.join('\n');
    if (key.includes('--numstat')) return numstat(changes);
    if (key.includes('--name-status')) return nameStatus(changes);
    throw new Error(`git ${key}`);
  };
  const run = (cmd) => {
    ran.push(cmd);
    return checksFail && /typecheck/.test(cmd) ? { ok: false, output: 'error TS2322: Type string is not assignable to type number' } : { ok: true, output: '' };
  };
  return { git, run, reviewsRoot, ran };
}

const agent = { agent: true };
const human = { agent: false };

describe('commit hecho por Claude Code', () => {
  test('con comprobaciones en rojo se bloquea con el error', () => {
    const r = runGate('commit', agent, deps({ checksFail: true }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/TS2322/);
  });

  test('las comprobaciones son lint, typecheck, tests y build de lo afectado, sin el paquete raíz', () => {
    const d = deps({ changes: readme3 });
    runGate('commit', agent, d);
    expect(d.ran.join('\n')).toMatch(/lint[\s\S]*typecheck[\s\S]*test[\s\S]*build/);
    const typecheck = d.ran.find((c) => c.includes('typecheck'));
    expect(typecheck).toContain(`...[${BASE}]`);
    // el paquete raíz no: sus scripts son recursivos y lo ejecutarían todo dos veces
    expect(typecheck).toContain('--filter "!ss-link"');
  });

  test('un cambio grande sin informe pide el revisor con base, tree, ronda y ruta del informe', () => {
    const r = runGate('commit', agent, deps({ changes: big }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(new RegExp(`revisor[\\s\\S]*base=${BASE}[\\s\\S]*tree=${TREE}[\\s\\S]*round=1`));
    expect(r.message).toContain(`.claude/reviews/${branchFolder(BRANCH)}/${TREE}.md`);
  });

  test('con un informe aprobado para este estado exacto, pasa', () => {
    expect(runGate('commit', agent, deps({ changes: big, reports: [{ tree: TREE, base: BASE, round: 1, blocking: false }] })).exit).toBe(0);
  });

  test('con un informe bloqueante para este estado, no pasa', () => {
    const r = runGate('commit', agent, deps({ changes: big, reports: [{ tree: TREE, base: BASE, round: 1, blocking: true }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/hallazgos/);
  });

  test('tras un informe bloqueante, cualquier arreglo (aunque sea pequeño) necesita la ronda 2', () => {
    const r = runGate('commit', agent, deps({ changes: readme3, reports: [{ tree: 'T1', base: BASE, round: 1, blocking: true }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/base=T1[\s\S]*round=2/);
  });

  test('tras dos rondas bloqueantes, se pasa la decisión al humano', () => {
    const reports = [
      { tree: 'T1', base: BASE, round: 1, blocking: true },
      { tree: 'T2', base: 'T1', round: 2, blocking: true },
    ];
    const r = runGate('commit', agent, deps({ changes: big, reports }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/humano/);
    // el mensaje dice cómo decide el humano: aceptar los hallazgos editando el último informe
    expect(r.message).toMatch(/blocking: false/);
    expect(r.message).toMatch(/Decisión humana/);
  });

  test('los informes de otra rama no cuentan', () => {
    const otherBranchReports = [
      { tree: 'O1', base: BASE, round: 1, blocking: true },
      { tree: 'O2', base: 'O1', round: 2, blocking: true },
    ];
    const r = runGate('commit', agent, deps({ changes: big, otherBranchReports }));
    expect(r.message).toMatch(new RegExp(`base=${BASE}[\\s\\S]*round=1`));
    expect(r.message).not.toMatch(/humano/);
  });

  test('un README de 3 líneas pasa sin revisión', () => {
    expect(runGate('commit', agent, deps({ changes: readme3 })).exit).toBe(0);
  });

  test('tres cambios seguidos de 10 líneas desde la última revisión piden revisión', () => {
    const threeTimesTen = ['a', 'b', 'c'].map((n) => ({ path: `packages/features/x/src/logic/${n}.ts`, added: 10, removed: 0 }));
    const r = runGate('commit', agent, deps({ changes: threeTimesTen, reports: [{ tree: 'T0', base: BASE, round: 1, blocking: false }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/base=T0/);
  });

  test('si hay cambios en disco que no van en el commit, se bloquea sin comprobar nada (las comprobaciones verían otro código)', () => {
    for (const extra of [{ unstaged: ['packages/x/src/a.ts'] }, { untracked: ['packages/x/src/nuevo.ts'] }]) {
      const d = deps({ changes: readme3, ...extra });
      const r = runGate('commit', agent, d);
      expect(r.exit).toBe(2);
      expect(r.message).toMatch(/packages\/x\/src\/(a|nuevo)\.ts/);
      expect(r.message).toMatch(/git add/);
      expect(d.ran).toEqual([]);
    }
  });

  test('lo que no es código ni configuración (worktrees, volcados, capturas) no bloquea aunque no esté añadido', () => {
    const untracked = ['.claude/worktrees/x/', 'tools/salida/runA-a.ram', 'tools/salida/runA-a.png', 'apps/desktop/captura.png', 'apps/desktop/captura.txt'];
    const d = deps({ changes: readme3, untracked });
    const r = runGate('commit', agent, d);
    expect(r.exit).toBe(0);
    expect(d.ran.length).toBeGreaterThan(0);
  });

  test('el mensaje por archivos sueltos no invita a añadir lo que no va en el commit', () => {
    const r = runGate('commit', agent, deps({ changes: readme3, unstaged: ['packages/x/src/a.ts'] }));
    expect(r.message).toMatch(/si van en este commit/);
    expect(r.message).toMatch(/git stash push/);
  });

  test('si la propia puerta falla, nunca bloquea', () => {
    const r = runGate('commit', agent, deps({ gitThrows: true }));
    expect(r.exit).toBe(0);
    expect(r.message).toMatch(/puerta ha fallado/);
  });
});

describe('commit hecho por una persona', () => {
  test('solo comprueba; no pide revisión', () => {
    expect(runGate('commit', human, deps({ changes: big })).exit).toBe(0);
    expect(runGate('commit', human, deps({ checksFail: true })).exit).toBe(2);
  });

  test('con cambios en disco que no van en el commit, a una persona solo la avisa', () => {
    const d = deps({ changes: big, unstaged: ['packages/x/src/a.ts'] });
    const r = runGate('commit', human, d);
    expect(r.exit).toBe(0);
    expect(r.message).toMatch(/packages\/x\/src\/a\.ts/);
    expect(d.ran.length).toBeGreaterThan(0);
  });
});

describe('stop', () => {
  test('nunca bloquea, pero avisa si hay cambios que no pasan', () => {
    const r = runGate('stop', {}, deps({ checksFail: true }));
    expect(r.exit).toBe(0);
    expect(r.message).toMatch(/TS2322|no pasan/);
  });

  test('sin cambios pendientes no comprueba nada', () => {
    const d = deps({ checksFail: true, dirty: false });
    expect(runGate('stop', {}, d)).toEqual({ exit: 0, message: '' });
    expect(d.ran).toEqual([]);
  });
});

describe('branchFolder', () => {
  test('convierte el nombre de la rama en una carpeta segura', () => {
    expect(branchFolder('feat/arquitectura')).toBe('feat_arquitectura');
    expect(branchFolder('HEAD')).toBe('HEAD');
  });
});
