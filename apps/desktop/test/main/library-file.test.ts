import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { desktopLibrary } from '../../src/main/library-file';
import { romWithCode } from '../engine/fakes';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ss-library-'));
  const path = join(root, 'Juego.nds');
  writeFileSync(path, romWithCode('IPGS'));
  const file = join(root, 'rom-library.json');
  const lib = desktopLibrary(root, async () => -1, () => 'es');
  return { root, path, file, lib, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('la lista sobrevive al reinicio y --rom respeta una partida reservada', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  mkdirSync(join(s.root, 'saves'));
  const save = join(s.root, 'saves/Juego.sav');
  writeFileSync(save, 'partida');
  await s.lib.migrate();
  expect(await s.lib.add(s.path)).toBeNull();
  const entry = await s.lib.add(s.path, true);
  expect(entry).toMatchObject({ save: 'Juego', game: 'soul-silver', version: expect.any(String) });
  const again = desktopLibrary(s.root, async () => -1, () => 'es');
  expect((await again.add(s.path))?.id).toBe(entry?.id);
  expect(readFileSync(save, 'utf8')).toBe('partida');
});

test('una lista dañada no se sustituye ni permite salir de saves', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  await s.lib.migrate(s.path);
  const bad = readFileSync(s.file, 'utf8').replace('"Juego"', '"../Juego"');
  writeFileSync(s.file, bad);
  await expect(s.lib.add(s.path)).rejects.toThrow();
  expect(readFileSync(s.file, 'utf8')).toBe(bad);
});

test('la última ROM ilegible no impide abrir otra ni adopta su partida', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  const old = join(s.root, 'Rota.nds');
  writeFileSync(old, '');
  mkdirSync(join(s.root, 'saves'));
  writeFileSync(join(s.root, 'saves/Rota.sav'), 'anterior');
  await s.lib.migrate(old);
  expect((await s.lib.add(s.path, true))?.save).toBe('Juego');
  writeFileSync(old, romWithCode('IPGS'));
  expect(await s.lib.add(old)).toBeNull();
  expect(readFileSync(join(s.root, 'saves/Rota.sav'), 'utf8')).toBe('anterior');
});

test('los estados y las copias de seguridad sin .sav también reservan su nombre', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  const dir = join(s.root, 'states/Juego');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '1.state'), 'estado');
  mkdirSync(join(s.root, 'saves'));
  writeFileSync(join(s.root, 'saves/Juego (2).sav.bak'), 'anterior');
  writeFileSync(join(s.root, 'saves/Juego (3).sav.estado.bak'), 'anterior');
  writeFileSync(join(s.root, 'saves/Juego (4).sav.reparada.bak'), 'anterior');
  await s.lib.migrate();
  expect((await s.lib.add(s.path, true))?.save).toBe('Juego (5)');
  expect(readFileSync(join(dir, '1.state'), 'utf8')).toBe('estado');
});

test('actualiza etiquetas antiguas sin perder ids, y rechaza juegos desconocidos en el selector', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  await s.lib.migrate(s.path);
  const [entry] = JSON.parse(readFileSync(s.file, 'utf8'));
  writeFileSync(s.file, JSON.stringify([{ ...entry, game: 'Pokémon SoulSilver', code: undefined }]));
  await s.lib.migrate();
  expect(JSON.parse(readFileSync(s.file, 'utf8'))[0]).toMatchObject({ id: entry.id, game: 'soul-silver', code: 'IPGS' });
  writeFileSync(s.path, romWithCode('ZZZZ'));
  await expect(s.lib.preview(s.path)).rejects.toThrow(/compatible/);
});
