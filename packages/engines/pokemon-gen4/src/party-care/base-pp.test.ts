import { narcFile, ndsRom } from '@ss-link/system-nds/testing';
import { expect, test } from 'vitest';
import { loadBasePp } from './base-pp';

/** Un movimiento de `a/0/1/1` (`MoveTbl` de pret): 16 bytes, los PP base en `+6`. */
const move = (pp: number) => {
  const out = new Uint8Array(16);
  out[6] = pp;
  return out;
};
const reader = (rom: Uint8Array) => ({ read: async (offset: number, length: number) => rom.slice(offset, offset + length) });

test('los PP base de cada movimiento, por su número; el 0 no es ninguno', async () => {
  const pp = await loadBasePp(reader(ndsRom({ 'a/0/1/1': narcFile([move(0), move(35), move(25), new Uint8Array(4)]) })), 'a/0/1/1');
  expect(pp?.get(1)).toBe(35);
  expect(pp?.get(2)).toBe(25);
  expect(pp?.has(0)).toBe(false);
  expect(pp?.has(3)).toBe(false); // corto: no se inventa
});

test('sin el archivo, null', async () => {
  expect(await loadBasePp(reader(ndsRom({ 'a/0/0/2': narcFile([move(1)]) })), 'a/0/1/1')).toBeNull();
});
