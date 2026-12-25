import { describe, expect, test, vi } from 'vitest';
import { archive, fakeRom, flaky } from './test/fake-rom';
import { zoneTable } from './test/fake-game';
import { outdoorMaps } from './zones';

describe('outdoorMaps: qué mapas son de los exteriores que se tocan', () => {
  const table = zoneTable({});
  new DataView(table.buffer).setUint16(28 * 48 + 4, 9, true); // Ciudad Porcelana tiene su propia matriz
  const { reader } = fakeRom({ 'a/0/1/2': archive(1, { 0: table }) });

  test('los de la matriz 0; mientras se lee la ROM, ninguno', async () => {
    const outdoors = outdoorMaps(reader);
    expect(outdoors(317)).toBe(false);
    await vi.waitFor(() => expect(outdoors(317)).toBe(true));
    expect([28, 427].map(outdoors)).toEqual([false, false]);
  });

  test('si la ROM no se puede leer, ninguno', async () => {
    const outdoors = outdoorMaps(flaky(reader).reader);
    await new Promise((done) => setTimeout(done, 20));
    expect(outdoors(317)).toBe(false);
  });
});
