import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { runGate } from './gate.mjs';

const TREE = 'tree-actual';
const BASE = 'base-main';
const numstat = (changes) => changes.map((c) => `${c.added}\t${c.removed}\t${c.path}`).join('\n');
const nameStatus = (changes) => changes.map((c) => `${c.status ?? 'M'}\t${c.path}`).join('\n');

const big = [{ path: 'packages/features/x/src/logic/index.ts', added: 50, removed: 0 }];
const readme3 = [{ path: 'README.md', added: 3, removed: 0 }];

/**
 * Dependencias falsas de la puerta.
 * - changes: cambios desde la última revisión (o la base) hasta TREE
 * - reports: informes existentes [{ tree, base, round, blocking }], del más antiguo al más reciente
 */
function deps({ checksFail = false, changes = [], reports = [], gitThrows = false, dirty = true } = {}) {
  const dir = join(mkdtempSync(join(tmpdir(), 'sslink-gate-')), 'reviews');
  mkdirSync(dir);
  reports.forEach((r, i) => {
    const f = join(dir, `${r.tree}.md`);
    writeFileSync(f, `---\ntree: ${r.tree}\nbase: ${r.base}\nround: ${r.round}\nblocking: ${r.blocking}\n---\n`);
    const t = new Date(2026, 11, 7, 10, i);
    utimesSync(f, t, t);
  });
  const ran = [];
  const git = (args) => {
    if (gitThrows) throw new Error('git roto');
    const key = args.join(' ');
    if (key.startsWith('merge-base')) return BASE;
    if (key === 'write-tree') return TREE;
    if (key.startsWith('status')) return dirty ? ' M a.ts' : '';
    if (key.includes('--numstat')) return numstat(changes);
    if (key.includes('--name-status')) return nameStatus(changes);
    throw new Error(`git ${key}`);
  };
  const run = (cmd) => {
    ran.push(cmd);
    return checksFail && /typecheck/.test(cmd) ? { ok: false, output: 'error TS2322: Type string is not assignable to type number' } : { ok: true, output: '' };
  };
  return { git, run, reviewsDir: dir, ran };
}

const commit = { command: 'git commit -m "feat: algo"' };

describe('pre-tool', () => {
  test('cualquier comando que no es un commit pasa sin comprobar nada', () => {
    const d = deps({ checksFail: true });
    expect(runGate('pre-tool', { command: 'pnpm test' }, d).exit).toBe(0);
    expect(d.ran).toEqual([]);
  });

  test('un commit con comprobaciones en rojo se bloquea con el error', () => {
    const r = runGate('pre-tool', commit, deps({ checksFail: true }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/TS2322/);
  });

  test('las comprobaciones son lint, typecheck, tests y build de lo afectado', () => {
    const d = deps({ changes: readme3 });
    runGate('pre-tool', commit, d);
    expect(d.ran.join('\n')).toMatch(/lint[\s\S]*typecheck[\s\S]*test[\s\S]*build/);
    expect(d.ran.find((c) => c.includes('typecheck'))).toContain(`...[${BASE}]`);
    // el paquete raíz no: sus scripts son recursivos y lo ejecutarían todo dos veces
    expect(d.ran.find((c) => c.includes('typecheck'))).toContain('--filter "!ss-link"');
  });

  test('un cambio grande sin informe pide el revisor con base, tree y ronda', () => {
    const r = runGate('pre-tool', commit, deps({ changes: big }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(new RegExp(`revisor[\\s\\S]*base=${BASE}[\\s\\S]*tree=${TREE}[\\s\\S]*round=1`));
  });

  test('con un informe aprobado para este estado exacto, pasa', () => {
    const r = runGate('pre-tool', commit, deps({ changes: big, reports: [{ tree: TREE, base: BASE, round: 1, blocking: false }] }));
    expect(r.exit).toBe(0);
  });

  test('con un informe bloqueante para este estado, no pasa', () => {
    const r = runGate('pre-tool', commit, deps({ changes: big, reports: [{ tree: TREE, base: BASE, round: 1, blocking: true }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/hallazgos/);
  });

  test('la ronda siguiente a un informe bloqueante es la 2 y revisa desde ese estado', () => {
    const r = runGate('pre-tool', commit, deps({ changes: big, reports: [{ tree: 'T1', base: BASE, round: 1, blocking: true }] }));
    expect(r.message).toMatch(/base=T1[\s\S]*round=2/);
  });

  test('tras dos rondas bloqueantes, se pasa la decisión al humano', () => {
    const reports = [
      { tree: 'T1', base: BASE, round: 1, blocking: true },
      { tree: 'T2', base: 'T1', round: 2, blocking: true },
    ];
    const r = runGate('pre-tool', commit, deps({ changes: big, reports }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/humano/);
  });

  test('un README de 3 líneas pasa sin revisión', () => {
    expect(runGate('pre-tool', commit, deps({ changes: readme3 })).exit).toBe(0);
  });

  test('tres cambios seguidos de 10 líneas desde la última revisión piden revisión', () => {
    const threeTimesTen = ['a', 'b', 'c'].map((n) => ({ path: `packages/features/x/src/logic/${n}.ts`, added: 10, removed: 0 }));
    const r = runGate('pre-tool', commit, deps({ changes: threeTimesTen, reports: [{ tree: 'T0', base: BASE, round: 1, blocking: false }] }));
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/base=T0/);
  });

  test('si la propia puerta falla, nunca bloquea', () => {
    const r = runGate('pre-tool', commit, deps({ gitThrows: true }));
    expect(r.exit).toBe(0);
    expect(r.message).toMatch(/puerta ha fallado/);
  });

  test('también reconoce commits con opciones y encadenados', () => {
    expect(runGate('pre-tool', { command: 'git add -A && git commit --amend --no-edit' }, deps({ checksFail: true })).exit).toBe(2);
    expect(runGate('pre-tool', { command: 'git -C sub commit -m x' }, deps({ checksFail: true })).exit).toBe(2);
    expect(runGate('pre-tool', { command: 'echo "git commit"' }, deps({ checksFail: true })).exit).toBe(0);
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

describe('git-hook', () => {
  test('solo comprueba; no pide revisión', () => {
    expect(runGate('git-hook', {}, deps({ changes: big })).exit).toBe(0);
    expect(runGate('git-hook', {}, deps({ checksFail: true })).exit).toBe(2);
  });
});
