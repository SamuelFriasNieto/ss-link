import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { findFollowerCode } from './follower-code';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
// Lo que hay de verdad en SoulSilver España: `FollowMon_GetSpriteID` y las tres funciones que leen sus tablas, y
// `FollowMon_SetObjectParams`. Los saltos (f000 …, f7bb …) son relativos: valen mientras todo se mueva junto.
const GET_SPRITE =
  'b5f8 1c05 1c0e 1c17 2d00 dd02 4910 428d dd02 246b 00a4 e019 f000 fabc 216b 0089 1844 1c28 f000 fad0 2800 d003 2f01 d108 1c64 e006 1c28 f000 fab3 4286 dd00 2600 19a4 4804 4284 dd01 246b 00a4 1c20 bdf8 01ed 0000 03e1 0000';
const OFFSET = '0041 4801 5a40 4770';
const COUNT = 'b508 2800 dd02 4906 4288 dd03 f7bb f8fe 2000 e000 1e40 0041 4802 5a40 bd08 46c0 01ed 0000';
const SET_PARAMS = 'b570 1c0c 1c05 1c16 1c19 f000 f8c5 1c28 1c21 1c32 f000 f8f0 1c28 1c21 2200 f7f5 f9e3 bd70';
const AT = { getSprite: 0x02069d70, offset: 0x0206a304, forms: 0x0206a310, female: 0x0206a338, setParams: 0x02069ee8 };
const TABLES = { offset: 0x020ff078, forms: 0x020fe8c4, female: 0x020fec9e };

function game({ shift = 0, without = '' } = {}): MemoryView {
  const raw = new Uint8Array(MAIN.size);
  const dv = new DataView(raw.buffer);
  const code = (at: number, text: string) => text.split(' ').forEach((h, i) => dv.setUint16(at + shift - MAIN.base + i * 2, parseInt(h, 16), true));
  const u16 = (at: number, v: number) => dv.setUint16(at + shift - MAIN.base, v, true);
  const u32 = (at: number, v: number) => dv.setUint32(at + shift - MAIN.base, v + shift, true);
  if (without !== 'getSprite') code(AT.getSprite, GET_SPRITE);
  if (without !== 'offset') code(AT.offset, OFFSET);
  u32(AT.offset + 8, TABLES.offset);
  code(AT.forms, COUNT);
  u32(AT.forms + 0x24, TABLES.forms);
  code(AT.female, COUNT.replace('f7bb f8fe', 'f7bb f8ea'));
  u32(AT.female + 0x24, TABLES.female);
  if (without !== 'setParams') code(AT.setParams, SET_PARAMS);
  // Unas pocas especies, con los números de verdad.
  u16(TABLES.offset + 74 * 2, 75); // Geodude
  u16(TABLES.offset + 3 * 2, 3); // Venusaur, con dibujo de hembra
  u16(TABLES.female + 2 * 2, 1);
  u16(TABLES.offset + 201 * 2, 214); // Unown, con 28 formas
  u16(TABLES.forms + 200 * 2, 27);
  u16(TABLES.offset + 493 * 2, 548); // Arceus, con 18
  u16(TABLES.forms + 492 * 2, 17);
  return new MemoryView(MAIN, raw);
}

describe('findFollowerCode: el dibujo y los datos del Pokémon que sigue (ADR 0049)', () => {
  test('encuentra las funciones y lee las tablas del juego', () => {
    const code = findFollowerCode(game())!;
    expect(code.setParams).toBe(AT.setParams);
    expect(code.sprite(74, 0, false)).toBe(503);
  });

  test('estén donde estén', () => {
    const code = findFollowerCode(game({ shift: 0x10 }))!;
    expect(code.setParams).toBe(AT.setParams + 0x10);
    expect(code.sprite(74, 0, false)).toBe(503);
  });

  test('las hembras con dibujo propio llevan el de al lado; las demás, el mismo', () => {
    const code = findFollowerCode(game())!;
    expect([code.sprite(3, 0, false), code.sprite(3, 0, true)]).toEqual([431, 432]);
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

  test.each(['getSprite', 'offset', 'setParams'])('sin %s no hay nada', (without) => {
    expect(findFollowerCode(game({ without }))).toBeNull();
  });
});
