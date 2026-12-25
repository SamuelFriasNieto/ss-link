// La orden que baja de la web publicada lo que no está en git, para quien quiera trabajar en ella.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fetchMedia } from '../fetch-media.mjs';

const media = JSON.parse(readFileSync('media.json', 'utf8'));
let dir;
const mediaDir = () => join(dir, 'media');
const web = () => vi.fn(async (url) => new Response(`de ${url}`));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ss-link-media-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('baja todo lo de la lista, aunque no exista la carpeta', async () => {
  const fetch = web();
  expect(await fetchMedia({ mediaDir: mediaDir(), fetch })).toEqual(media);
  expect(readdirSync(mediaDir()).sort()).toEqual([...media].sort());
  expect(readFileSync(join(mediaDir(), 'map.mp4'), 'utf8')).toBe('de https://ss-link-app.vercel.app/media/map.mp4');
});

test('no toca lo que ya está: puede ser un clip nuevo sin publicar', async () => {
  await fetchMedia({ mediaDir: mediaDir(), fetch: web() });
  writeFileSync(join(mediaDir(), 'map.mp4'), 'el mío');
  rmSync(join(mediaDir(), 'map.webp'));
  const fetch = web();
  expect(await fetchMedia({ mediaDir: mediaDir(), fetch })).toEqual(['map.webp']);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(readFileSync(join(mediaDir(), 'map.mp4'), 'utf8')).toBe('el mío');
});

test('si la web no lo tiene, falla sin guardar la página de error', async () => {
  const fetch = async () => new Response('no está', { status: 404 });
  await expect(fetchMedia({ mediaDir: mediaDir(), fetch })).rejects.toThrow('404');
  expect(readdirSync(mediaDir())).toEqual([]);
});

test('si se corta a medias, no queda un archivo cortado', async () => {
  const fetch = async () => ({ ok: true, status: 200, arrayBuffer: () => Promise.reject(new Error('cortado')) });
  await expect(fetchMedia({ mediaDir: mediaDir(), fetch })).rejects.toThrow('cortado');
  expect(readdirSync(mediaDir())).toEqual([]);
});
