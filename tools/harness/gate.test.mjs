import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { formatFiles, isFormatted } from './format.mjs';
import { branchFolder, parsePushes, realRun, runGate } from './gate.mjs';
import { realGit } from './git.mjs';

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
    if (key.startsWith('diff --cached --raw')) return staged.map((f) => `:100644 100644 aaa bbb M\t${f}`).join('\n');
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
  const formatted = [];
  const format = (files) => {
    formatted.push(...files);
    return { ok: true, output: '' };
  };
  return { git, run, format, isFormatted: () => true, formatted, reviewsRoot, ran, say: (text) => said.push(text), said };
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

  test('solo pasa lo rápido, formato, lint y tipos, del repositorio entero: los tests y el build son del push', () => {
    const d = deps({ changes: readme3 });
    runGate('commit', agent, d);
    expect(d.ran).toEqual(['pnpm format:check', 'pnpm lint', 'pnpm typecheck']);
  });

  test('un cambio grande, o de contrato, se commitea sin revisión: la revisión es al publicar la rama', () => {
    expect(runGate('commit', agent, deps({ changes: big }))).toEqual({ exit: 0, message: '' });
    expect(runGate('commit', agent, deps({ changes: port }))).toEqual({ exit: 0, message: '' });
  });

  test('si hay cambios en disco que no van en el commit, se bloquea sin comprobar nada (las comprobaciones verían otro código)', () => {
    for (const extra of [{ unstaged: ['packages/x/src/a.ts'] }, { untracked: ['packages/x/src/nuevo.ts'] }]) {
      const d = deps({ changes: readme3, staged: ['packages/x/src/b.ts'], ...extra });
      const r = runGate('commit', agent, d);
      expect(d.formatted).toEqual([]);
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

describe('el commit formatea lo que lleva', () => {
  const UGLY = 'export const  a = "1"\n';
  const TIDY = "export const a = '1';\n";

  function repo(files) {
    const root = mkdtempSync(join(tmpdir(), 'sslink-format-'));
    dirs.push(root);
    const git = realGit(root);
    git(['init', '-q']);
    git(['config', 'user.name', 'x']);
    git(['config', 'user.email', 'x@example.invalid']);
    git(['config', 'core.autocrlf', 'false']);
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
    git(['add', '-A']);
    git(['commit', '-qm', 'base']);
    const ran = [];
    const said = [];
    const run = (cmd) => {
      ran.push(cmd);
      return { ok: true, output: '' };
    };
    return {
      git,
      ran,
      said,
      link: (target, name) => symlinkSync(target, join(root, name)),
      write: (name, text) => writeFileSync(join(root, name), text),
      disk: (name) => readFileSync(join(root, name), 'utf8'),
      index: (name) => git(['show', `:${name}`]),
      gate: (input) =>
        runGate('commit', input, {
          git,
          run,
          format: (list) => formatFiles(root, list),
          isFormatted: (name, text) => isFormatted(root, name, text),
          reviewsRoot: join(root, 'reviews'),
          say: (text) => said.push(text),
        }),
    };
  }

  test('lo formatea, lo vuelve a añadir y dice qué ha cambiado', () => {
    const r = repo({ 'a.ts': TIDY, 'con espacio $x.ts': TIDY });
    for (const name of ['a.ts', 'con espacio $x.ts', 'nuevo.ts']) r.write(name, UGLY);
    r.git(['add', '-A']);
    expect(r.gate(agent)).toEqual({ exit: 0, message: '' });
    for (const name of ['a.ts', 'con espacio $x.ts', 'nuevo.ts']) {
      expect(r.index(name)).toBe(TIDY);
      expect(r.disk(name)).toBe(TIDY);
    }
    expect(r.said.join('\n')).toMatch(/nuevo\.ts/);
    expect(r.ran.length).toBeGreaterThan(0);
  });

  test('no toca lo que no va en el commit, aunque esté sin formatear', () => {
    const r = repo({ 'a.ts': TIDY, 'otro.ts': TIDY, 'viejo.ts': UGLY });
    r.write('a.ts', UGLY);
    r.git(['add', 'a.ts']);
    r.write('otro.ts', UGLY);
    r.write('suelto.ts', UGLY);
    expect(r.gate(human).exit).toBe(0);
    expect(r.index('a.ts')).toBe(TIDY);
    for (const name of ['otro.ts', 'viejo.ts', 'suelto.ts']) expect(r.disk(name), name).toBe(UGLY);
    expect(r.git(['diff', '--cached', '--name-only']).trim()).toBe('');
    expect(r.git(['diff', '--name-only']).trim()).toBe('otro.ts');
  });

  test('los corchetes de un nombre no son un patrón: no arrastra a otro archivo', () => {
    const r = repo({ 'a[1].ts': TIDY, 'a1.ts': TIDY });
    r.write('a[1].ts', UGLY);
    r.git(['--literal-pathspecs', 'add', 'a[1].ts']);
    r.write('a1.ts', UGLY);
    r.gate(human);
    expect(r.index('a[1].ts')).toBe(TIDY);
    expect(r.index('a1.ts')).toBe(TIDY);
    expect(r.disk('a1.ts')).toBe(UGLY);
  });

  test('un archivo añadido a medias no se toca: si lo añadido está sin formatear, bloquea aunque el disco esté bien', () => {
    const r = repo({ 'a.ts': TIDY });
    r.write('a.ts', UGLY);
    r.git(['add', 'a.ts']);
    r.write('a.ts', `${TIDY}export const c = 3;\n`);
    const got = r.gate(human);
    expect(got.exit).toBe(2);
    expect(got.message).toMatch(/a\.ts/);
    expect(r.index('a.ts')).toBe(UGLY);
    expect(r.disk('a.ts')).toBe(`${TIDY}export const c = 3;\n`);
  });

  test('a medias, pero con lo añadido ya formateado o que oxfmt no formatea, pasa', () => {
    const r = repo({ 'a.ts': TIDY, 'nota.txt': 'hola\n' });
    r.write('a.ts', `${TIDY}export const b = 2;\n`);
    r.write('nota.txt', 'adiós\n');
    r.git(['add', '-A']);
    r.write('a.ts', `${UGLY}export const b = 2;\n`);
    r.write('nota.txt', 'otra vez\n');
    expect(r.gate(human).exit).toBe(0);
  });

  test('si no se puede leer lo añadido a medias, bloquea en vez de dejar pasar el commit sin comprobar', () => {
    const d = deps({ staged: ['a.ts'], unstaged: ['a.ts'] });
    const git = (args) => {
      if (args[0] === 'show') throw new Error('ENOBUFS');
      return d.git(args);
    };
    const r = runGate('commit', human, { ...d, git });
    expect(r.exit).toBe(2);
    expect(r.message).toMatch(/ENOBUFS/);
  });

  test('si uno no se puede formatear, los demás quedan añadidos: al repetir el commit van formateados', () => {
    const r = repo({ 'a.ts': TIDY, 'b.ts': TIDY });
    r.write('a.ts', UGLY);
    r.write('b.ts', 'const = (\n');
    r.git(['add', '-A']);
    expect(r.gate(agent).exit).toBe(2);
    expect(r.index('a.ts')).toBe(TIDY);
    r.write('b.ts', UGLY);
    r.git(['add', 'b.ts']);
    expect(r.gate(agent)).toEqual({ exit: 0, message: '' });
    for (const name of ['a.ts', 'b.ts']) expect(r.index(name), name).toBe(TIDY);
  });

  test('si no se puede volver a añadir, bloquea en vez de dejar pasar el commit sin comprobar', () => {
    const r = repo({ 'a.ts': TIDY });
    r.write('a.ts', UGLY);
    r.git(['add', 'a.ts']);
    r.write('.git/index.lock', '');
    const got = r.gate(agent);
    expect(got.exit).toBe(2);
    expect(got.message).toMatch(/index\.lock/);
  });

  test.skipIf(process.platform === 'win32')('no sigue un enlace simbólico: formatearía un archivo que no va en el commit', () => {
    const r = repo({ 'viejo.ts': UGLY });
    r.link('viejo.ts', 'enlace.ts');
    r.git(['add', '-A']);
    expect(r.gate(agent).exit).toBe(0);
    expect(r.disk('viejo.ts')).toBe(UGLY);
  });

  test('con un commit de solo unos archivos (`git commit <archivo>`) no formatea: el índice de verdad se quedaría atrás', () => {
    const r = repo({ 'a.ts': TIDY });
    r.write('a.ts', UGLY);
    r.git(['add', 'a.ts']);
    r.gate({ ...agent, partial: true });
    expect(r.disk('a.ts')).toBe(UGLY);
    expect(r.ran[0]).toBe('pnpm format:check');
  });

  test('vale con archivos borrados, renombrados o que oxfmt no formatea', () => {
    const r = repo({ 'a.ts': TIDY, 'b.ts': `${TIDY}export const b = 2;\n`, 'nota.txt': 'hola\n' });
    r.git(['rm', '-q', 'a.ts']);
    r.git(['mv', 'b.ts', 'c.ts']);
    r.write('nota.txt', 'adiós\n');
    r.git(['add', '-A']);
    expect(r.gate(agent)).toEqual({ exit: 0, message: '' });
    expect(r.said).not.toContainEqual(expect.stringMatching(/Formateado/));
  });

  test('si no se puede formatear, bloquea con el error y no comprueba nada más', () => {
    const r = repo({ 'a.ts': TIDY });
    r.write('a.ts', 'const = (\n');
    r.git(['add', 'a.ts']);
    const got = r.gate(agent);
    expect(got.exit).toBe(2);
    expect(got.message).toMatch(/a\.ts/);
    expect(r.ran).toEqual([]);
  });

  test.each([
    ['commit', ['-qm', 'x'], TIDY],
    ['commit -a', ['-qam', 'x'], TIDY],
    ['commit <archivo>, que solo se comprueba', ['-qm', 'x', 'a.ts'], UGLY],
  ])('con git de verdad y `%s`, no quedan cambios sueltos', (_name, args, first) => {
    const r = repo({ 'a.ts': TIDY });
    const hook = `import { isPartial, runGate } from ${JSON.stringify(new URL('gate.mjs', import.meta.url).href)};
import { formatFiles, isFormatted } from ${JSON.stringify(new URL('format.mjs', import.meta.url).href)};
import { realGit } from ${JSON.stringify(new URL('git.mjs', import.meta.url).href)};
const root = process.cwd();
const r = runGate('commit', { agent: false, partial: isPartial(process.env) }, { git: realGit(root), run: () => ({ ok: true, output: '' }), format: (list) => formatFiles(root, list), isFormatted: (name, text) => isFormatted(root, name, text), reviewsRoot: root, say() {} });
process.exit(r.exit);
`;
    r.write('.git/hook.mjs', hook);
    writeFileSync(join(r.git(['rev-parse', '--show-toplevel']).trim(), '.git/hooks/pre-commit'), '#!/bin/sh\nexec node .git/hook.mjs\n', { mode: 0o755 });
    r.write('a.ts', `${UGLY}export const n = 1;\n`);
    if (!args.includes('-qam')) r.git(['add', 'a.ts']);
    r.git(['commit', ...args]);
    expect(r.git(['show', 'HEAD:a.ts'])).toBe(`${first}export const n = 1;\n`);
    expect(r.git(['status', '--short'])).toBe('');
  });
});

describe('push: las comprobaciones, antes que la revisión', () => {
  const ALL = ['pnpm format:check', 'pnpm lint', 'pnpm typecheck', 'pnpm test', 'pnpm build'];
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
    expect(d.said).toEqual(['Comprobando format:check…', 'Comprobando lint…', 'Comprobando typecheck…', 'Comprobando test…', 'Comprobando build…']);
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
