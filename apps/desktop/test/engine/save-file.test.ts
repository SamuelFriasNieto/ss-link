import { expect, test } from 'vitest';
import { importBackupKey, rawSave, sameSize } from '../../src/engine/save-file';

const dsv = (save: Uint8Array) => {
  const snip = '|<--Snip above here to create a raw sav by excluding this DeSmuME savedata footer:';
  return new Uint8Array([...save, ...Buffer.from(snip), ...new Uint8Array(24), ...Buffer.from('|-DESMUME SAVE-|')]);
};

test('a un .dsv de DeSmuME se le quita lo que lleva detrás; una partida normal no cambia', () => {
  const save = Uint8Array.from({ length: 1024 }, (_, i) => i);
  expect(rawSave(dsv(save))).toEqual(save);
  expect(rawSave(save)).toEqual(save);
  expect(rawSave(new Uint8Array(0))).toEqual(new Uint8Array(0));
});

test('la hora que añaden detrás otros emuladores de GBA no cuenta en el tamaño', () => {
  const of = (n: number) => new Uint8Array(n);
  expect(sameSize(of(0x20010), of(0x20000))).toBe(true);
  expect(sameSize(of(0x20000), of(0x20010))).toBe(true);
  expect(sameSize(of(0x10000), of(0x20000))).toBe(false);
  expect(sameSize(of(0x20020), of(0x20000))).toBe(false);
});

test('cada copia lleva su fecha', () => {
  expect(importBackupKey('saves/juego.sav', new Date(2026, 0, 5, 9, 3, 7))).toBe('saves/juego.sav.antes-de-importar-2026-01-05_09-03-07.bak');
});
