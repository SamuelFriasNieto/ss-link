// La configuración de release-please (ADR 0017) decide qué número lleva cada versión y qué cambios cuentan.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const config = json('release-please-config.json');
const manifest = json('.release-please-manifest.json');
const app = config.packages['.'];
const excluded = new Set(app['exclude-paths']);

describe('release-please', () => {
  test('un solo paquete, la raíz, con etiquetas vX.Y.Z como las de antes', () => {
    expect(Object.keys(config.packages)).toEqual(['.']);
    expect(app['include-component-in-tag']).toBe(false);
    expect(app['include-v-in-tag'] ?? true).toBe(true);
  });

  test('crea la versión en borrador y con su etiqueta: la publica el flujo cuando el instalador está subido', () => {
    expect(config.draft).toBe(true);
    expect(config['force-tag-creation']).toBe(true);
  });

  test('antes de 1.0, feat sube el segundo número y un cambio incompatible también: pasar a 1.0 es a propósito', () => {
    expect(config['bump-minor-pre-major']).toBe(true);
    expect(config['bump-patch-for-minor-pre-major'] ?? false).toBe(false);
  });

  test('sube la versión de la app, que es la que se empaqueta', () => {
    expect(app['extra-files']).toContainEqual({ type: 'json', path: 'apps/desktop/package.json', jsonpath: '$.version' });
  });

  test('el manifiesto, package.json de la raíz y el de la app dicen la misma versión', () => {
    expect(json('package.json').version).toBe(manifest['.']);
    expect(json('apps/desktop/package.json').version).toBe(manifest['.']);
  });

  test('no cuentan los cambios que no llegan a la app', () => {
    for (const path of ['docs', 'apps/rooms-server', 'apps/site', 'videos', '.claude', '.github']) expect(excluded).toContain(path);
  });

  test('de tools/ solo cuenta el núcleo fijado: una herramienta nueva hay que añadirla a exclude-paths', () => {
    // Las versionadas: una carpeta local que git no ve (la salida de una herramienta) no cuenta.
    const tools = execFileSync('git', ['ls-tree', '-d', '--name-only', 'HEAD', 'tools/'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
    expect(tools).toContain('tools/core');
    for (const tool of tools) expect(excluded.has(tool), tool).toBe(tool !== 'tools/core');
  });

  test('ninguna carpeta de la app ni de los paquetes queda fuera', () => {
    for (const path of excluded) expect(path).not.toMatch(/^(apps\/desktop|packages)(\/|$)/);
  });

  test('el changelog enseña lo que nota quien juega y esconde lo interno', () => {
    const sections = Object.fromEntries(config['changelog-sections'].map((s) => [s.type, s]));
    for (const type of ['feat', 'fix', 'perf', 'revert']) expect(sections[type].hidden ?? false, type).toBe(false);
    for (const type of ['docs', 'test', 'refactor', 'chore', 'build', 'ci', 'style']) expect(sections[type].hidden, type).toBe(true);
  });
});
