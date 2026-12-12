import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { affectsApp, gitRepo, nextRelease, nextVersion } from './next.mjs';

describe('qué versión toca', () => {
  test('una más que la última publicada', () => {
    expect(nextVersion({ tags: ['v0.3.0'], packageVersion: '0.3.0' })).toBe('0.3.1');
    expect(nextVersion({ tags: ['v0.3.9', 'v0.3.10', 'v0.2.50'], packageVersion: '0.3.0' })).toBe('0.3.11'); // por número, no por texto
  });

  test('si package.json va por delante, la suya: así se sube de 0.3 a 0.4', () => {
    expect(nextVersion({ tags: ['v0.3.7'], packageVersion: '0.4.0' })).toBe('0.4.0');
    expect(nextVersion({ tags: ['v0.4.0', 'v0.3.7'], packageVersion: '0.4.0' })).toBe('0.4.1');
  });

  test('sin ninguna publicada, la de package.json; las etiquetas que no son versiones no cuentan', () => {
    expect(nextVersion({ tags: [], packageVersion: '0.3.0' })).toBe('0.3.0');
    expect(nextVersion({ tags: ['v9', 'prueba', 'v1.0.0-beta'], packageVersion: '0.3.0' })).toBe('0.3.0');
  });

  test.each(['0.4', '0.4.0-beta', 'v0.4.0'])('una versión mal escrita en package.json se dice, no se publica: %s', (packageVersion) => {
    expect(() => nextVersion({ tags: [], packageVersion })).toThrow(new RegExp(`package\\.json.*${packageVersion}`));
    expect(() => nextVersion({ tags: ['v0.3.0'], packageVersion })).toThrow(/package\.json/);
  });
});

describe('qué cambios llegan a la app', () => {
  test.each([
    'apps/desktop/src/main/main.ts',
    'apps/desktop/rooms.json',
    'apps/desktop/assets/icon.ico',
    'packages/features/friend-panel/src/ui/index.tsx',
    'packages/engines/pokemon-hgss/versions/soul-silver-es.json',
    'tools/core/pinned-core.mjs',
    'pnpm-lock.yaml',
    'tsconfig.base.json',
    'apps/desktop/scripts/installer.mjs',
  ])('%s: sí', (path) => expect(affectsApp([path])).toBe(true));

  test.each([
    'README.md',
    'apps/desktop/CLAUDE.md',
    'docs/adr/0001-x.md',
    'apps/desktop/test/main/startup.test.ts',
    'packages/core/src/room.test.ts',
    'tools/core/pinned-core.test.mjs',
    'apps/rooms-server/src/room.ts',
    'tools/harness/gate.mjs',
    '.github/workflows/ci.yml',
    'apps/desktop/scripts/try-installer.ps1',
    'apps/desktop/vitest.config.ts',
  ])('%s: no', (path) => expect(affectsApp([path])).toBe(false));

  test('basta con que uno sí', () => {
    expect(affectsApp(['README.md', 'packages/core/src/room.ts'])).toBe(true);
    expect(affectsApp([])).toBe(false);
  });
});

describe('nextRelease', () => {
  /** `position`: dónde está este commit respecto a la última versión publicada. */
  const repo = (tags, changed, position = 'ahead') => ({
    tags,
    packageVersion: '0.3.0',
    changedSince: (tag) => changed[tag],
    position: () => position,
  });

  test('compara con la última versión, no con el último cambio: si una publicación falló, la siguiente lo incluye todo', () => {
    expect(nextRelease(repo(['v0.2.0', 'v0.3.0'], { 'v0.3.0': ['packages/core/src/room.ts', 'README.md'] }))).toBe('0.3.1');
  });

  test('si desde la última versión no ha cambiado nada de la app, no toca publicar', () => {
    expect(nextRelease(repo(['v0.3.0'], { 'v0.3.0': ['README.md'] }))).toBeNull();
  });

  test('la primera versión se publica siempre', () => {
    expect(nextRelease(repo([], {}))).toBe('0.3.0');
  });

  test('relanzar una publicación antigua no reparte código viejo con un número más alto', () => {
    const old = repo(['v0.3.0', 'v0.3.1'], { 'v0.3.1': ['packages/core/src/room.ts'] }, 'behind');
    expect(nextRelease(old)).toBeNull();
  });

  test('si este código no viene de la última versión publicada, no se publica y se dice', () => {
    expect(() => nextRelease(repo(['v0.3.1'], { 'v0.3.1': ['packages/core/src/room.ts'] }, 'diverged'))).toThrow(/v0\.3\.1/);
  });

  test('el ensayo de un PR tiene siempre versión, aunque el PR no toque la app', () => {
    expect(nextRelease(repo(['v0.3.0'], { 'v0.3.0': ['.github/workflows/release.yml'] }), { rehearse: true })).toBe('0.3.1');
  });
});

describe('con un repositorio de verdad', () => {
  let root;
  const git = (...args) => execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@ejemplo.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' }).trim();
  /** Un commit que cambia `path`; devuelve su huella. */
  const commit = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
    git('add', '.');
    git('commit', '-q', '-m', text);
    return git('rev-parse', 'HEAD');
  };
  const next = () => nextRelease(gitRepo(root));

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'sslink-release-'));
    git('init', '-q');
    commit('apps/desktop/package.json', JSON.stringify({ version: '0.3.0' }));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  test('una publicación falla, sale la siguiente y alguien relanza la primera: no se publica el código viejo', () => {
    expect(next()).toBe('0.3.0');
    git('tag', 'v0.3.0');
    expect(next()).toBeNull();

    const a = commit('packages/core/src/a.ts', 'A');
    expect(next()).toBe('0.3.1'); // supongamos que esta falla
    const b = commit('packages/core/src/b.ts', 'B');
    expect(next()).toBe('0.3.1');
    git('tag', 'v0.3.1');

    git('checkout', '-q', a);
    expect(next()).toBeNull();

    git('checkout', '-q', b);
    commit('README.md', 'solo documentación');
    expect(next()).toBeNull();
  });

  test('un código que no viene de la última versión se rechaza', () => {
    const base = git('rev-parse', 'HEAD');
    commit('packages/core/src/a.ts', 'A');
    git('tag', 'v0.3.0');
    git('checkout', '-q', base);
    commit('packages/core/src/c.ts', 'C');
    expect(next).toThrow(/v0\.3\.0/);
  });
});
