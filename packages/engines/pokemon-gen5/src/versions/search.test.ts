import type { RomReader } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { codeRom, FOUND, type RomParts, romParts } from '../test/fake-code';
import { flaky } from '../test/fake-rom';
import { loadVersions } from './index';
import { searchData } from './search';

const search = async (parts: RomParts) => {
  const data = searchData(codeRom(parts), 'black');
  await data.ready;
  return data;
};

describe('una versión sin datos los saca del código de su ROM', () => {
  test.each(loadVersions())('$id: salen los mismos que dicen sus datos', async (version) => {
    const { savePointer, gamePointer, battlePointer, buttonsPointer, outbreaks } = version;
    const known = { savePointer, gamePointer, battlePointer, buttonsPointer, outbreaks };
    expect(await search(romParts(known))).toMatchObject({ gameId: 'black', missing: false, ...known });
  });

  test('hasta que se lee la ROM no señala a nada, y no dice que falte', () => {
    expect(searchData(codeRom(romParts()), 'black')).toMatchObject({
      savePointer: 0,
      gamePointer: 0,
      battlePointer: 0,
      buttonsPointer: 0,
      outbreaks: [],
      missing: false,
    });
  });

  test.each(['save', 'game', 'battle', 'buttons'] as const)('si falta una dirección (%s), ninguna', async (name) => {
    expect(await search(romParts(FOUND, { without: name }))).toMatchObject({
      savePointer: 0,
      gamePointer: 0,
      battlePointer: 0,
      buttonsPointer: 0,
      missing: true,
    });
  });

  test.each(['save', 'game', 'battle', 'buttons'] as const)('si hay dos que podrían ser (%s), tampoco', async (name) => {
    expect(await search(romParts(FOUND, { twice: name }))).toMatchObject({ missing: true });
  });

  test('una constante que no señala a la memoria no vale', async () => {
    expect(await search(romParts({ ...FOUND, gamePointer: 0x12345678 }))).toMatchObject({ missing: true });
    expect(await search(romParts({ ...FOUND, buttonsPointer: 0x0214697e }))).toMatchObject({ missing: true });
  });

  test('sin la tabla de los enjambres, o con dos, solo faltan ellos', async () => {
    for (const change of [{ without: 'outbreaks' }, { twice: 'outbreaks' }] as const)
      expect(await search(romParts(FOUND, change))).toMatchObject({ savePointer: FOUND.savePointer, outbreaks: [], missing: false });
  });

  test('si no se puede leer la ROM, falta todo y no rechaza', async () => {
    const data = searchData(flaky(codeRom(romParts())).reader, 'black');
    expect(await data.ready).toBe(false);
    expect(data.missing).toBe(true);
    const empty: RomReader = { read: async () => new Uint8Array(0) };
    expect(await searchData(empty, 'black').ready).toBe(false);
  });
});
