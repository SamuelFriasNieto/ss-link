// El código del juego para el Pokémon que sigue (ADR 0049), de mentira, para los tests: lo que hay de verdad en SoulSilver
// España (`FollowMon_GetSpriteID`, las tres funciones que leen sus tablas, `FollowMon_SetObjectParams` y `sub_0205E3AC`), con unas pocas
// especies en las tablas. Los saltos son relativos: valen mientras todo se mueva junto (`shift`).
const GET_SPRITE =
  'b5f8 1c05 1c0e 1c17 2d00 dd02 4910 428d dd02 246b 00a4 e019 f000 fabc 216b 0089 1844 1c28 f000 fad0 2800 d003 2f01 d108 1c64 e006 1c28 f000 fab3 4286 dd00 2600 19a4 4804 4284 dd01 246b 00a4 1c20 bdf8 01ed 0000 03e1 0000';
const OFFSET = '0041 4801 5a40 4770';
const COUNT = 'b508 2800 dd02 4906 4288 dd03 f7bb f8fe 2000 e000 1e40 0041 4802 5a40 bd08 46c0 01ed 0000';
const SET_PARAMS = 'b570 1c0c 1c05 1c16 1c19 f000 f8c5 1c28 1c21 1c32 f000 f8f0 1c28 1c21 2200 f7f5 f9e3 bd70';
/** `sub_0205E3AC(object, sprite)`: deshace el dibujo de un personaje y lo prepara de nuevo. */
const REDRAW = 'b538 1c05 1c0c f001 f9c3 2801 d102 1c28 f000 f830 1c28 1c21 f7ff ffe2 bd38';
export const FOLLOWER_AT = { getSprite: 0x02069d70, offset: 0x0206a304, forms: 0x0206a310, female: 0x0206a338, setParams: 0x02069ee8, redraw: 0x0205e3ac };
const TABLES = { offset: 0x020ff078, forms: 0x020fe8c4, female: 0x020fec9e };

export type FollowerPart = 'getSprite' | 'offset' | 'setParams' | 'redraw';

export function writeFakeFollowerCode(
  put16: (address: number, value: number) => void,
  put32: (address: number, value: number) => void,
  { shift = 0, without }: { shift?: number; without?: FollowerPart } = {},
): void {
  const code = (at: number, text: string) => text.split(' ').forEach((h, i) => put16(at + shift + i * 2, parseInt(h, 16)));
  const u16 = (at: number, v: number) => put16(at + shift, v);
  if (without !== 'getSprite') code(FOLLOWER_AT.getSprite, GET_SPRITE);
  if (without !== 'offset') code(FOLLOWER_AT.offset, OFFSET);
  put32(FOLLOWER_AT.offset + 8 + shift, TABLES.offset + shift);
  code(FOLLOWER_AT.forms, COUNT);
  put32(FOLLOWER_AT.forms + 0x24 + shift, TABLES.forms + shift);
  code(FOLLOWER_AT.female, COUNT.replace('f7bb f8fe', 'f7bb f8ea'));
  put32(FOLLOWER_AT.female + 0x24 + shift, TABLES.female + shift);
  if (without !== 'setParams') code(FOLLOWER_AT.setParams, SET_PARAMS);
  if (without !== 'redraw') code(FOLLOWER_AT.redraw, REDRAW);
  // Unas pocas especies, con sus números de verdad: Bulbasaur es el primer dibujo.
  u16(TABLES.offset + 3 * 2, 2); // Venusaur, con dibujo de hembra
  u16(TABLES.female + 2 * 2, 1);
  u16(TABLES.offset + 74 * 2, 75); // Geodude
  u16(TABLES.offset + 156 * 2, 158); // Quilava
  u16(TABLES.offset + 201 * 2, 214); // Unown, con 28 formas
  u16(TABLES.forms + 200 * 2, 27);
  u16(TABLES.offset + 493 * 2, 548); // Arceus, con 18
  u16(TABLES.forms + 492 * 2, 17);
}
