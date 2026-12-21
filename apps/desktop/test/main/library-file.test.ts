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
  const lib = desktopLibrary(root, async () => -1);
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
  expect(entry).toMatchObject({ save: 'Juego', game: expect.any(String), version: expect.any(String) });
  const again = desktopLibrary(s.root, async () => -1);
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
