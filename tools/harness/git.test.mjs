import { describe, expect, test } from 'vitest';
import { EMPTY_TREE, diffNumstat, resolveBase } from './git.mjs';

/** GitRunner falso: responde según el primer argumento distintivo; lanza si no hay respuesta. */
function fakeGit(answers) {
  return (args) => {
    const key = args.join(' ');
    for (const [pattern, out] of Object.entries(answers)) if (key.includes(pattern)) return out;
    throw new Error(`git ${key}: fatal`);
  };
}

describe('resolveBase', () => {
  test('usa origin/main si existe', () => {
    expect(resolveBase(fakeGit({ 'merge-base HEAD origin/main': 'aaa' }))).toBe('aaa');
  });

  test('si no hay origin/main, usa main', () => {
    expect(resolveBase(fakeGit({ 'merge-base HEAD main': 'bbb' }))).toBe('bbb');
  });

  test('sin main ni origin/main, el primer commit', () => {
    expect(resolveBase(fakeGit({ 'rev-list --max-parents=0 HEAD': 'ccc\nddd' }))).toBe('ccc');
  });

  test('para un agente autónomo (ADR 0045), la base es origin/agentes, de donde salen sus ramas', () => {
    const git = fakeGit({ 'merge-base HEAD origin/agentes': 'agt', 'merge-base HEAD origin/main': 'aaa' });
    expect(resolveBase(git, 'HEAD', { agentes: true })).toBe('agt');
    expect(resolveBase(git, 'HEAD')).toBe('aaa');
  });

  test('para un agente autónomo sin origin/agentes, vuelve a origin/main', () => {
    expect(resolveBase(fakeGit({ 'merge-base HEAD origin/main': 'aaa' }), 'HEAD', { agentes: true })).toBe('aaa');
  });

  test('sin commits, el árbol vacío (nunca lanza)', () => {
    expect(resolveBase(fakeGit({}))).toBe(EMPTY_TREE);
    expect(EMPTY_TREE).toBe('4b825dc642cb6eb9a060e54bf8d69288fbee4904');
  });
});

describe('diffNumstat', () => {
  test('normaliza rutas de Windows y une líneas con estado', () => {
    const git = fakeGit({ '--numstat': '3\t1\tpackages\\x\\src\\a.ts\n10\t0\tb.md', '--name-status': 'M\tpackages/x/src/a.ts\nA\tb.md' });
    expect(diffNumstat(git, 'a', 'b')).toEqual([
      { path: 'packages/x/src/a.ts', added: 3, removed: 1, status: 'M' },
      { path: 'b.md', added: 10, removed: 0, status: 'A' },
    ]);
  });

  test('los binarios cuentan como 0 líneas y aguanta CRLF', () => {
    const git = fakeGit({ '--numstat': '-\t-\timg.png\r\n', '--name-status': 'A\timg.png\r\n' });
    expect(diffNumstat(git, 'a', 'b')).toEqual([{ path: 'img.png', added: 0, removed: 0, status: 'A' }]);
  });

  test('sin diferencias, lista vacía', () => {
    expect(diffNumstat(fakeGit({ '--numstat': '', '--name-status': '' }), 'a', 'a')).toEqual([]);
  });
});
