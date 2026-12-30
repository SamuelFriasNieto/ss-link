// Lo que sale de `pnpm build`: la carpeta que se abre con doble clic y se publica tal cual.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Script } from 'node:vm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildSite } from '../build.mjs';
import { DOCS } from '../docs.mjs';

/** La página en inglés, que es la portada, y la que está en español. */
const PAGES = ['index.html', 'es/index.html'];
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
    for (const page of PAGES) expect(existsSync(out(page)), page).toBe(true);
  });

  test.each(PAGES)('todo lo demás que carga %s está, y también la página del otro idioma', (page) => {
    const urls = [...text(page).matchAll(/<(?:link|script|a class="lang")[^>]* (?:href|src)="([^":]+)"/g)].map((m) => join(dirname(page), m[1]));
    expect(urls.map((u) => u.replaceAll('\\', '/')).sort()).toEqual(['icon.svg', 'site.js', 'style.css', PAGES.find((p) => p !== page)].sort());
    for (const url of [...urls, ...[...text('style.css').matchAll(/url\('([^']+)'\)/g)].map((m) => m[1])]) expect(existsSync(out(url)), url).toBe(true);
  });

  test('/discord lleva a la invitación, y se puede cambiar: el navegador no se la aprende', () => {
    const { redirects } = JSON.parse(text('vercel.json'));
    expect(redirects.filter((r) => r.source === '/discord')).toEqual([
      { source: '/discord', destination: expect.stringMatching(/^https:\/\/discord\.gg\/\w+$/), permanent: false },
    ]);
  });

  test('cada carpeta escrita sin la barra final lleva a la que la tiene: sin ella, los enlaces de la página se romperían', () => {
    const { redirects, trailingSlash } = JSON.parse(text('vercel.json'));
    const folders = ['es', ...DOCS.map((d) => dirname(d.out))].map((folder) => ({ source: `/${folder}`, destination: `/${folder}/`, permanent: false }));
    expect(redirects.filter((r) => r.source !== '/discord')).toEqual(folders);
    expect(trailingSlash).toBeUndefined(); // lo haría de una vez, pero llevaría /discord a /discord/, que no existe
  });

  test('las letras van con su licencia', () => {
    const files = readdirSync(out('fonts'));
    expect(files.filter((f) => f.endsWith('.woff2'))).toHaveLength(2);
    const licenses = files.filter((f) => f.endsWith('.txt'));
    expect(licenses).toHaveLength(2);
    for (const f of licenses) expect(text(join('fonts', f))).toContain('SIL OPEN FONT LICENSE');
  });

  test('se abre con doble clic: el programa es un archivo normal, que los módulos no cargan sin servidor', () => {
    for (const page of PAGES) expect(text(page)).not.toContain('type="module"');
    expect(() => new Script(text('site.js'))).not.toThrow(); // con un import o un export dentro, no valdría
  });

  test('sin fotos ni clips, lo que se baja no llega a 150 KB', () => {
    const size = [
      'index.html',
      'style.css',
      'site.js',
      ...readdirSync(out('fonts'))
        .filter((f) => f.endsWith('.woff2'))
        .map((f) => join('fonts', f)),
    ].reduce((n, f) => n + statSync(out(f)).size, 0);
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
