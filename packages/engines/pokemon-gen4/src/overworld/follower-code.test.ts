import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { FOLLOWER_AT, type FollowerPart, writeFakeFollowerCode } from '../test/fake-follower';
import { findFollowerCode } from './follower-code';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };

function game(options: Parameters<typeof writeFakeFollowerCode>[2] = {}): MemoryView {
  const raw = new Uint8Array(MAIN.size);
  const dv = new DataView(raw.buffer);
  writeFakeFollowerCode(
    (at, v) => dv.setUint16(at - MAIN.base, v, true),
    (at, v) => dv.setUint32(at - MAIN.base, v, true),
    options,
  );
  return new MemoryView(MAIN, raw);
}

describe('findFollowerCode: el dibujo y los datos del Pokémon que sigue (ADR 0049)', () => {
  test('encuentra las funciones y lee las tablas del juego', () => {
    const code = findFollowerCode(game())!;
    expect(code.setParams).toBe(FOLLOWER_AT.setParams);
    expect(code.redraw).toBe(FOLLOWER_AT.redraw);
    expect(code.sprite(74, 0, false)).toBe(503);
  });

  test('estén donde estén', () => {
    const code = findFollowerCode(game({ shift: 0x10 }))!;
    expect(code.setParams).toBe(FOLLOWER_AT.setParams + 0x10);
    expect(code.sprite(74, 0, false)).toBe(503);
  });

  test('las hembras con dibujo propio llevan el de al lado; las demás, el mismo', () => {
    const code = findFollowerCode(game())!;
    expect([code.sprite(3, 0, false), code.sprite(3, 0, true)]).toEqual([430, 431]);
    expect(code.sprite(74, 0, true)).toBe(503);
  });

  test('cada forma tiene el suyo; una que no existe, el de la primera', () => {
    const code = findFollowerCode(game())!;
    expect([code.sprite(201, 0, false), code.sprite(201, 27, false), code.sprite(201, 28, false)]).toEqual([642, 669, 642]);
    expect(code.sprite(493, 17, false)).toBe(993);
  });

  test('como el juego: una especie que no existe, o un dibujo pasado del último, es el primero', () => {
    const code = findFollowerCode(game())!;
    expect([code.sprite(0, 0, false), code.sprite(494, 0, false), code.sprite(-1, 0, false)]).toEqual([428, 428, 428]);
  });

  test.each<FollowerPart>(['getSprite', 'offset', 'setParams', 'redraw'])('sin %s no hay nada', (without) => {
    expect(findFollowerCode(game({ without }))).toBeNull();
  });
});
