import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { branchFolder, parsePushes, realRun, runGate } from './gate.mjs';

const TREE = 'tree-actual';
const SHA = 'c0ffee';
const BASE = 'base-main';
const BRANCH = 'feat/x';
const ZERO = '0000000000000000000000000000000000000000';
const numstat = (changes) => changes.map((c) => `${c.added}\t${c.removed}\t${c.path}`).join('\n');
const nameStatus = (changes) => changes.map((c) => `${c.status ?? 'M'}\t${c.path}`).join('\n');

const big = [{ path: 'packages/features/x/src/logic/index.ts', added: 50, removed: 0 }];
const port = [{ path: 'packages/core/src/ports.ts', added: 1, removed: 1 }];
const small = [{ path: 'packages/features/x/src/logic/index.ts', added: 5, removed: 0 }];
const readme3 = [{ path: 'README.md', added: 3, removed: 0 }];

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function writeReports(dir, reports) {
  mkdirSync(dir, { recursive: true });
  reports.forEach((r, i) => {
    const f = join(dir, `${r.tree}.md`);
    const level = r.level ? `level: ${r.level}\n` : '';
    writeFileSync(f, `---\ntree: ${r.tree}\nbase: ${r.base}\nround: ${r.round}\nblocking: ${r.blocking}\n${level}---\n`);
    const t = new Date(2026, 11, 7, 10, i);
    utimesSync(f, t, t);
  });
}

/**
 * Dependencias falsas de la puerta.
 * - changes: cambios desde la última revisión de la rama (o la base) hasta TREE
 * - between: cambios entre dos árboles concretos, { 'desde..hasta': [...] }; si no están, valen `changes`
 * - reports: informes de esta rama [{ tree, base, round, blocking, level? }], del más antiguo al más reciente
 * - otherBranchReports: informes de otra rama, que no deben contar
 * - unstaged / untracked: archivos del disco que no van en el commit (modificados sin `git add`, o nuevos sin añadir)
 * - staged: archivos añadidos sin commit
 * - onDisk: el árbol del commit que está en el disco (HEAD)
 */
function deps({
  checksFail = false,
  changes = [],
  between = {},
  reports = [],
  otherBranchReports = [],
  gitThrows = false,
  unstaged = [],
  untracked = [],
  staged = [],
  onDisk = TREE,
} = {}) {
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
    if (key === `rev-parse ${SHA}^{tree}`) return TREE;
    if (key === 'rev-parse HEAD^{tree}') return onDisk;
    if (key === 'diff --name-only HEAD') return [...staged, ...unstaged].join('\n');
    if (key.startsWith('diff --name-only')) return unstaged.join('\n');
    if (key.startsWith('ls-files --others')) return untracked.join('\n');
    const [from, to] = args.slice(-2);
    const diff = from === to ? [] : (between[`${from}..${to}`] ?? changes);
    if (key.includes('--numstat')) return numstat(diff);
    if (key.includes('--name-status')) return nameStatus(diff);
    throw new Error(`git ${key}`);
  };
  const run = (cmd) => {
    ran.push(cmd);
    return checksFail && /typecheck/.test(cmd) ? { ok: false, output: 'error TS2322: Type string is not assignable to type number' } : { ok: true, output: '' };
  };
  const said = [];
  return { git, run, reviewsRoot, ran, say: (text) => said.push(text), said };
}

const agent = { agent: true };
const human = { agent: false };
const push = (extra = {}) => ({ agent: true, pushes: [{ ref: `refs/heads/${BRANCH}`, sha: SHA }], ...extra });

describe('commit hecho por Claude Code', () => {
  test('con comprobaciones en rojo se bloquea con el error', () => {
    const r = runGate('commit', agent, deps({ checksFail: true }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/TS2322/);
  });

  test('solo pasa lo rápido, lint y tipos, del repositorio entero: los tests y el build son del push', () => {
    const d = deps({ changes: readme3 });
    runGate('commit', agent, d);
    expect(d.ran).toEqual(['pnpm lint', 'pnpm typecheck']);
  });

  test('un cambio grande, o de contrato, se commitea sin revisión: la revisión es al publicar la rama', () => {
    expect(runGate('commit', agent, deps({ changes: big }))).toEqual({ exit: 0, message: '' });
    expect(runGate('commit', agent, deps({ changes: port }))).toEqual({ exit: 0, message: '' });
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
  test('solo comprueba', () => {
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

describe('push: las comprobaciones, antes que la revisión', () => {
  const ALL = ['pnpm lint', 'pnpm typecheck', 'pnpm test', 'pnpm build'];
  const byHuman = { ...push(), agent: false };

  test('las pasa todas, del repositorio entero, lo publique quien lo publique: lo que no ha cambiado lo salta la caché, no un filtro (#541)', () => {
    for (const input of [push(), byHuman]) {
      const d = deps({ changes: readme3 });
      expect(runGate('push', input, d)).toEqual({ exit: 0, message: '' });
      expect(d.ran).toEqual(ALL);
    }
  });

  test('varias ramas a la vez las pasan una sola vez', () => {
    const d = deps({ changes: readme3 });
    const { pushes } = push();
    runGate('push', push({ pushes: [...pushes, { ref: 'refs/heads/otra', sha: SHA }] }), d);
    expect(d.ran).toEqual(ALL);
  });

  test('en rojo no se publica, y no se pide revisar código roto', () => {
    for (const input of [push(), byHuman]) {
      const r = runGate('push', input, deps({ checksFail: true, changes: big }));
      expect(r.exit).toBe(2);
      expect(r.message).toMatch(/Push bloqueado[\s\S]*TS2322/);
      expect(r.message).not.toMatch(/revisor/);
    }
  });

  test('lo del disco que no está en el commit bloquea a Claude Code, también con `git add`, y a una persona la avisa', () => {
    for (const extra of [{ unstaged: ['packages/x/src/a.ts'] }, { untracked: ['packages/x/src/a.ts'] }, { staged: ['packages/x/src/a.ts'] }]) {
      const d = deps({ changes: readme3, ...extra });
      const r = runGate('push', push(), d);
      expect(r.exit).toBe(2);
      expect(r.message).toMatch(/packages\/x\/src\/a\.ts/);
      expect(d.ran).toEqual([]);

      const h = deps({ changes: readme3, ...extra });
      const warned = runGate('push', byHuman, h);
      expect(warned.exit).toBe(0);
      expect(warned.message).toMatch(/Aviso[\s\S]*packages\/x\/src\/a\.ts/);
      expect(h.ran).toEqual(ALL);
    }
  });

  test('un commit que no es el del disco no se puede comprobar: bloquea a Claude Code y avisa a una persona', () => {
    const d = deps({ changes: readme3, onDisk: 'otro-arbol' });
    const r = runGate('push', push(), d);
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/feat\/x/);
    const warned = runGate('push', byHuman, d);
    expect(warned.exit).toBe(0);
    expect(warned.message).toMatch(/Aviso[\s\S]*feat\/x/);
    expect(d.ran).toEqual([]);
  });

  test('un rechazo que ya se sabe no paga las comprobaciones: informe con hallazgos para este árbol, o rondas agotadas', () => {
    const blocked = [{ tree: TREE, base: BASE, round: 1, blocking: true }];
    const spent = [
      { tree: 'T1', base: BASE, round: 1, blocking: true },
      { tree: 'T2', base: 'T1', round: 2, blocking: true },
    ];
    for (const reports of [blocked, spent]) {
      const d = deps({ changes: big, reports });
      expect(runGate('push', push(), d).exit).toBe(2);
      expect(d.ran).toEqual([]);
    }
    // pedir una revisión, en cambio, va después de comprobar
    const d = deps({ changes: big });
    expect(runGate('push', push(), d).message).toMatch(/revisor/);
    expect(d.ran).toEqual(ALL);
  });

  test('dice qué está comprobando, para que el push no parezca colgado', () => {
    const d = deps({ changes: readme3 });
    runGate('push', byHuman, d);
    expect(d.said).toEqual(['Comprobando lint…', 'Comprobando typecheck…', 'Comprobando test…', 'Comprobando build…']);
  });

  test('borrar una rama o publicar una etiqueta no comprueba nada', () => {
    const d = deps({ changes: big });
    for (const p of [
      { ref: `refs/heads/${BRANCH}`, sha: ZERO },
      { ref: 'refs/tags/v1', sha: SHA },
    ])
      expect(runGate('push', push({ pushes: [p] }), d).exit).toBe(0);
    expect(d.ran).toEqual([]);
  });
});

describe('push hecho por Claude Code: la revisión de la rama (ADR 0034)', () => {
  test('un cambio corriente sin informe pide el revisor ligero con base, tree, ronda y ruta del informe', () => {
    const r = runGate('push', push(), deps({ changes: big }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(new RegExp(`\`revisor-ligero\`[\\s\\S]*base=${BASE}[\\s\\S]*tree=${TREE}[\\s\\S]*round=1`));
    expect(r.message).toContain(`.claude/reviews/${branchFolder(BRANCH)}/${TREE}.md`);
    expect(r.message).toMatch(/push/);
  });

  test('un cambio de contrato pide el revisor completo', () => {
    const r = runGate('push', push(), deps({ changes: port }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/`revisor`/);
    expect(r.message).not.toMatch(/revisor-ligero/);
  });

  test('un cambio minúsculo o solo de interfaz pequeño se publica sin revisión', () => {
    expect(runGate('push', push(), deps({ changes: small })).exit).toBe(0);
    expect(runGate('push', push(), deps({ changes: [{ path: 'apps/desktop/src/renderer/App.tsx', added: 40, removed: 0 }] })).exit).toBe(0);
  });

  test('con un informe aprobado para este estado exacto, pasa', () => {
    expect(runGate('push', push(), deps({ changes: big, reports: [{ tree: TREE, base: BASE, round: 1, blocking: false, level: 'ligero' }] })).exit).toBe(0);
    expect(runGate('push', push(), deps({ changes: port, reports: [{ tree: TREE, base: BASE, round: 1, blocking: false, level: 'completo' }] })).exit).toBe(0);
  });

  test('un informe ligero no vale para un cambio que pide la revisión completa', () => {
    const r = runGate('push', push(), deps({ changes: port, reports: [{ tree: TREE, base: BASE, round: 1, blocking: false, level: 'ligero' }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/`revisor`/);
  });

  test('un informe ligero insuficiente tampoco vale de punto de partida tras otro commit', () => {
    const between = { [`${BASE}..T1`]: port, [`T1..${TREE}`]: readme3, [`${BASE}..${TREE}`]: [...port, ...readme3] };
    const r = runGate('push', push(), deps({ between, reports: [{ tree: 'T1', base: BASE, round: 1, blocking: false, level: 'ligero' }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(new RegExp(`\`revisor\`[\\s\\S]*base=${BASE} `));
  });

  test('un informe ligero suficiente sí vale de punto de partida', () => {
    const between = { [`${BASE}..T1`]: big, [`T1..${TREE}`]: readme3 };
    expect(runGate('push', push(), deps({ between, reports: [{ tree: 'T1', base: BASE, round: 1, blocking: false, level: 'ligero' }] })).exit).toBe(0);
  });

  test('con un informe bloqueante para este estado, no pasa', () => {
    const r = runGate('push', push(), deps({ changes: big, reports: [{ tree: TREE, base: BASE, round: 1, blocking: true }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/hallazgos/);
  });

  test('tras un informe bloqueante, cualquier arreglo (aunque sea pequeño) necesita la ronda 2, con el revisor ligero', () => {
    const r = runGate('push', push(), deps({ changes: readme3, reports: [{ tree: 'T1', base: BASE, round: 1, blocking: true }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/`revisor-ligero`[\s\S]*base=T1[\s\S]*round=2/);
  });

  test('si el arreglo toca un contrato, la ronda 2 es completa', () => {
    const r = runGate('push', push(), deps({ changes: port, reports: [{ tree: 'T1', base: BASE, round: 1, blocking: true }] }));
    expect(r.message).toMatch(/`revisor`[\s\S]*round=2/);
    expect(r.message).not.toMatch(/revisor-ligero/);
  });

  test('tras dos rondas bloqueantes, se pasa la decisión al humano', () => {
    const reports = [
      { tree: 'T1', base: BASE, round: 1, blocking: true },
      { tree: 'T2', base: 'T1', round: 2, blocking: true },
    ];
    const r = runGate('push', push(), deps({ changes: big, reports }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/humano/);
    expect(r.message).toMatch(/blocking: false/);
    expect(r.message).toMatch(/Decisión humana/);
  });

  test('los informes de otra rama no cuentan', () => {
    const otherBranchReports = [
      { tree: 'O1', base: BASE, round: 1, blocking: true },
      { tree: 'O2', base: 'O1', round: 2, blocking: true },
    ];
    const r = runGate('push', push(), deps({ changes: big, otherBranchReports }));
    expect(r.message).toMatch(new RegExp(`base=${BASE}[\\s\\S]*round=1`));
    expect(r.message).not.toMatch(/humano/);
  });

  test('se mide lo acumulado desde la última revisión de la rama', () => {
    const threeTimesTen = ['a', 'b', 'c'].map((n) => ({ path: `packages/features/x/src/logic/${n}.ts`, added: 10, removed: 0 }));
    const r = runGate('push', push(), deps({ changes: threeTimesTen, reports: [{ tree: 'T0', base: BASE, round: 1, blocking: false }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/base=T0/);
  });

  test('borrar una rama o publicar una etiqueta no pide nada', () => {
    const d = deps({ changes: big });
    expect(runGate('push', push({ pushes: [{ ref: `refs/heads/${BRANCH}`, sha: ZERO }] }), d).exit).toBe(0);
    expect(runGate('push', push({ pushes: [{ ref: 'refs/tags/v1', sha: SHA }] }), d).exit).toBe(0);
  });

  test('si la propia puerta falla, nunca bloquea', () => {
    expect(runGate('push', push(), deps({ gitThrows: true })).exit).toBe(0);
  });

  test('si no se puede leer lo que se publica, avisa en vez de callar', () => {
    const input = {
      agent: true,
      get pushes() {
        throw new Error('sin entrada');
      },
    };
    const r = runGate('push', input, deps());
    expect(r.exit).toBe(0);
    expect(r.message).toMatch(/puerta ha fallado.*sin entrada/);
  });

  test('una persona publica sin revisión', () => {
    expect(runGate('push', { ...push(), agent: false }, deps({ changes: port })).exit).toBe(0);
  });
});

describe('parsePushes', () => {
  test('lee lo que git pasa al pre-push: referencia local, sha local, referencia y sha remotos', () => {
    const stdin = `refs/heads/feat/x ${SHA} refs/heads/feat/x ${ZERO}\nrefs/tags/v1 abc refs/tags/v1 ${ZERO}\n`;
    expect(parsePushes(stdin)).toEqual([
      { ref: 'refs/heads/feat/x', sha: SHA },
      { ref: 'refs/tags/v1', sha: 'abc' },
    ]);
    // `git push origin HEAD:feat/x`: la rama es la remota; la referencia local es solo `HEAD`
    expect(parsePushes(`HEAD ${SHA} refs/heads/feat/x ${ZERO}\n`)).toEqual([{ ref: 'refs/heads/feat/x', sha: SHA }]);
    expect(parsePushes('')).toEqual([]);
  });
});

describe('realRun', () => {
  afterEach(() => vi.unstubAllEnvs());

  test('las comprobaciones no heredan el repositorio del gancho: sus tests con git real escribirían en él', () => {
    // En un worktree, git pasa estas variables al pre-commit, y mandan sobre el `cwd` de cualquier git que se lance.
    vi.stubEnv('GIT_DIR', 'C:/no-existe/.git');
    vi.stubEnv('GIT_INDEX_FILE', 'C:/no-existe/.git/index');
    vi.stubEnv('SSLINK_PRUEBA', 'sigue');
    const r = realRun(tmpdir())(`node -p "[process.env.GIT_DIR, process.env.GIT_INDEX_FILE, process.env.SSLINK_PRUEBA].join()"`);
    expect(r).toEqual({ ok: true, output: ',,sigue\n' });
  });
});

describe('branchFolder', () => {
  test('convierte el nombre de la rama en una carpeta segura', () => {
    expect(branchFolder('feat/arquitectura')).toBe('feat_arquitectura');
    expect(branchFolder('HEAD')).toBe('HEAD');
  });
});
