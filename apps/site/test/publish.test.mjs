// La orden de publicar: sube la página recién construida, y se niega si está a medias o pesa de más.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MAX_BYTES, PROJECT, publish } from '../publish.mjs';

const media = JSON.parse(readFileSync('media.json', 'utf8'));
let mediaDir;

beforeEach(() => {
  mediaDir = mkdtempSync(join(tmpdir(), 'ss-link-publish-'));
  for (const file of media) writeFileSync(join(mediaDir, file), file);
});
afterEach(() => rmSync(mediaDir, { recursive: true, force: true }));

test('sube a su proyecto la página entera, y después no deja nada', async () => {
  let seen;
  const upload = vi.fn((dir, project) => {
    seen = { dir, project, files: readdirSync(dir), media: readdirSync(join(dir, 'media')).sort(), js: readFileSync(join(dir, 'site.js'), 'utf8') };
  });
  await publish({ mediaDir, upload });
  expect(upload).toHaveBeenCalledTimes(1);
  expect(seen.project).toBe(PROJECT);
  expect(seen.files).toEqual(expect.arrayContaining(['index.html', 'es', 'site.js', 'style.css', 'fonts']));
  expect(seen.media).toEqual([...media].sort());
  // el mapa del código lleva las carpetas del equipo de quien publica
  expect(seen.files).not.toContain('site.js.map');
  expect(seen.js).not.toContain('sourceMappingURL');
  expect(existsSync(seen.dir)).toBe(false);
});

test('la dirección de la página es la del proyecto al que se sube', () => {
  expect(readFileSync('src/index.html', 'utf8')).toContain(`<link rel="canonical" href="https://${PROJECT}.vercel.app/">`);
  expect(readFileSync('src/es/index.html', 'utf8')).toContain(`<link rel="canonical" href="https://${PROJECT}.vercel.app/es/">`);
});

test('si falta un archivo, no publica y dice cuál', async () => {
  rmSync(join(mediaDir, 'map.mp4'));
  const upload = vi.fn();
  await expect(publish({ mediaDir, upload })).rejects.toThrow('map.mp4');
  expect(upload).not.toHaveBeenCalled();
});

test('si la página pasa de 5 MB, no publica', async () => {
  expect(MAX_BYTES).toBe(5_000_000);
  writeFileSync(join(mediaDir, 'towns.mp4'), Buffer.alloc(MAX_BYTES));
  const upload = vi.fn();
  await expect(publish({ mediaDir, upload })).rejects.toThrow('5 MB');
  expect(upload).not.toHaveBeenCalled();
});

test('si la subida falla, lo dice y tampoco deja nada', async () => {
  let used;
  const upload = (dir) => {
    used = dir;
    throw new Error('sin sesión');
  };
  await expect(publish({ mediaDir, upload })).rejects.toThrow('sin sesión');
  expect(existsSync(used)).toBe(false);
});
