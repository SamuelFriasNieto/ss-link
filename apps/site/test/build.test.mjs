// Lo que sale de `pnpm build`: la carpeta que se abre con doble clic y se publica tal cual.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildSite } from '../build.mjs';

const media = JSON.parse(readFileSync('media.json', 'utf8'));
let dir;
const out = (...path) => join(dir, 'dist', ...path);
const text = (file) => readFileSync(out(file), 'utf8');

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'ss-link-site-'));
  mkdirSync(join(dir, 'media'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const build = () => buildSite({ outDir: join(dir, 'dist'), mediaDir: join(dir, 'media') });

describe('sin lo que sale del juego (no está en git)', () => {
  test('se construye igual y dice qué falta', async () => {
    expect(await build()).toEqual({ missing: media });
    expect(existsSync(out('index.html'))).toBe(true);
  });

  test('todo lo demás que carga la página está', () => {
    const urls = [...text('index.html').matchAll(/<(?:link|script)[^>]* (?:href|src)="([^":]+)"/g), ...text('style.css').matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
    expect(urls).toEqual(expect.arrayContaining(['style.css', 'site.js', 'icon.svg']));
    for (const url of urls) expect(existsSync(out(url)), url).toBe(true);
  });

  test('las letras van con su licencia', () => {
    const files = readdirSync(out('fonts'));
    expect(files.filter((f) => f.endsWith('.woff2'))).toHaveLength(2);
    const licenses = files.filter((f) => f.endsWith('.txt'));
    expect(licenses).toHaveLength(2);
    for (const f of licenses) expect(text(join('fonts', f))).toContain('SIL OPEN FONT LICENSE');
  });

  test('se abre con doble clic: el programa es un archivo normal, que los módulos no cargan sin servidor', () => {
    expect(text('index.html')).not.toContain('type="module"');
    expect(() => new Script(text('site.js'))).not.toThrow(); // con un import o un export dentro, no valdría
  });

  test('sin fotos ni clips, lo que se baja no llega a 150 KB', () => {
    const size = ['index.html', 'style.css', 'site.js', ...readdirSync(out('fonts')).filter((f) => f.endsWith('.woff2')).map((f) => join('fonts', f))].reduce((n, f) => n + statSync(out(f)).size, 0);
    expect(size).toBeLessThan(150_000);
  });
});

test('con ello, copia justo lo de la lista', async () => {
  for (const file of [...media, 'nota-suelta.txt']) writeFileSync(join(dir, 'media', file), file);
  expect(await build()).toEqual({ missing: [] });
  expect(readdirSync(out('media')).sort()).toEqual([...media].sort());
});

test('no deja restos de la vez anterior', async () => {
  writeFileSync(out('viejo.html'), '');
  await build();
  expect(existsSync(out('viejo.html'))).toBe(false);
});
