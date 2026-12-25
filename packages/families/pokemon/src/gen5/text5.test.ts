import { expect, test } from 'vitest';
import { decodeText5, encodeText5 } from './text5';

const units = (...u: number[]) => Uint16Array.from(u);

test('es UTF-16 hasta el 0xFFFF', () => {
  expect(decodeText5(units(0x50, 0xed, 0x30d4, 0xffff, 0x41))).toBe('Píピ');
  expect([...encodeText5('Pí')]).toEqual([0x50, 0xed, 0xffff]);
});

test('sin terminador, entero', () => {
  expect(decodeText5(units(0x41, 0x42))).toBe('AB');
});

test('los símbolos de sexo del juego no son los de Unicode, y van y vuelven', () => {
  expect(decodeText5(units(0x246d, 0x246e, 0xffff))).toBe('♂♀');
  expect([...encodeText5('♂♀')]).toEqual([0x246d, 0x246e, 0xffff]);
});

// Un carácter oculto o partido haría que los demás descartasen el Pokémon entero (`parseWirePartyMon`).
test('lo que no se puede enseñar sale como «?»', () => {
  expect(decodeText5(units(0x41, 0x202e, 0xd800, 0xe000, 0x07, 0xffff))).toBe('A????');
});
