import { expect, test } from 'vitest';
import { emptyCartridge, FakeSave } from '../test/fake-save';
import { lastSaved, sectorSum } from './saved-game';

const save = (badges: number) => {
  const s = new FakeSave().begin();
  for (let i = 0; i < badges; i++) s.badge(i);
  return s;
};
const badge = (block?: Uint8Array) => block && [0, 1, 2].filter((i) => (block[0x1270 + ((0x867 + i) >> 3)] >> ((0x867 + i) & 7)) & 1).length;

test('la suma es la de las palabras, doblada', () => {
  expect(sectorSum(new Uint8Array(Uint32Array.of(0xffff_ffff, 0x0001_0003).buffer))).toBe(0x0003);
});

test('guardando dos veces cuenta la última, esté en la copia que esté', () => {
  const sram = save(1).saveTo(emptyCartridge(), 6);
  expect(badge(lastSaved(sram)?.block1)).toBe(1);
  save(2).saveTo(sram, 7);
  expect(badge(lastSaved(sram)?.block1)).toBe(2);
  save(3).saveTo(sram, 8);
  expect(badge(lastSaved(sram)?.block1)).toBe(3);
});

test('el contador da la vuelta', () => {
  const sram = save(1).saveTo(emptyCartridge(), 0xffff_ffff);
  expect(badge(lastSaved(save(2).saveTo(sram, 0))?.block1)).toBe(2);
});

test('una copia a medio escribir no vale: queda la otra', () => {
  for (const broken of [0, 0xff4, 0xff6, 0xff8, 0xffc, 5 * 0x1000 + 0x10]) {
    const sram = save(1).saveTo(emptyCartridge(), 7);
    save(2).saveTo(sram, 8);
    sram[broken] ^= 1;
    expect(badge(lastSaved(sram)?.block1), broken.toString(16)).toBe(1);
  }
});

test('los dos bloques salen con todo, también el final', () => {
  const s = save(0);
  s.one.put(0x3d84, Uint8Array.of(1, 2, 3, 4));
  s.two.put(0xf28, Uint8Array.of(5, 6, 7, 8));
  const last = lastSaved(s.saveTo(emptyCartridge(), 1))!;
  expect([...last.block1.slice(0x3d84, 0x3d88)]).toEqual([1, 2, 3, 4]);
  expect([...last.block2.slice(0xf28)]).toEqual([5, 6, 7, 8]);
});

test('un cartucho vacío o más pequeño no tiene nada', () => {
  expect(lastSaved(emptyCartridge())).toBeNull();
  expect(lastSaved(new Uint8Array(0x20000))).toBeNull();
  expect(lastSaved(new Uint8Array(0x2000))).toBeNull();
});
