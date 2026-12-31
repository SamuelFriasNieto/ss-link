import { expect, test } from 'vitest';
import { dataFor, game, type StoryProgram } from '../game';
import type { Boss } from '../story/bosses';
import { crc16 } from '../story/cartridge';
import { compareSaves } from './save-diff';

const { blockHeader, cartridgeSize, footer, profile, varsFlags, tmPocket, keyPocket } = game;
const boss: Boss = {
  key: 'x',
  name: 'X',
  awayFrom: [],
  badge: { bit: 0, name: 'Medalla' },
  tm: { item: 378, flag: 115, name: 'MT51' },
  gym: [29],
  set: [402],
  clear: [741],
  vars: [[16500, 1]],
  items: [{ item: 476, name: 'Llave' }],
};
const at = (offset: number) => offset - blockHeader;
const FLAGS = at(varsFlags.at + varsFlags.vars * 2);

/** Un cartucho con un guardado en la primera mitad, tras aplicarle `edit`. */
function saved(edit: (sram: Uint8Array, dv: DataView) => void = () => {}, count = 1) {
  const sram = new Uint8Array(0x80000);
  const dv = new DataView(sram.buffer);
  sram[FLAGS + (741 >> 3)] |= 1 << (741 & 7);
  dv.setUint16(at(tmPocket.at), 400, true);
  dv.setUint16(at(tmPocket.at) + 2, 1, true);
  edit(sram, dv);
  const end = cartridgeSize - footer.size;
  dv.setUint32(end + footer.count, count, true);
  dv.setUint32(end + footer.length, cartridgeSize, true);
  dv.setUint16(end + footer.crc, crc16(sram.subarray(0, end)), true);
  return sram;
}
const flag = (sram: Uint8Array, id: number) => (sram[FLAGS + (id >> 3)] ^= 1 << (id & 7));
const gift = (sram: Uint8Array, dv: DataView) => {
  sram[at(profile.at) + 26] |= 1;
  for (const id of [115, 402, 741, 1360 + 29]) flag(sram, id);
  dv.setUint16(at(varsFlags.at) + 2 * (16500 - 16384), 1, true);
  // La MT nueva va delante de la que había, que se mueve sin cambiar.
  [378, 1, 400, 1].forEach((n, i) => dv.setUint16(at(tmPocket.at) + 2 * i, n, true));
  [476, 1].forEach((n, i) => dv.setUint16(at(keyPocket.at) + 2 * i, n, true));
};
const unexpected = (a: Uint8Array, b: Uint8Array) =>
  compareSaves(a, b, game, [boss])
    .filter((c) => !c.expected)
    .map((c) => c.what);

test('dos partidas iguales no tienen diferencias', () => {
  expect(compareSaves(saved(), saved(), game, [boss])).toEqual([]);
});

test('lo que da el jefe se espera, y sale en la lista', () => {
  const changes = compareSaves(saved(), saved(gift), game, [boss]);
  expect(changes.filter((c) => !c.expected)).toEqual([]);
  expect(changes.map((c) => c.what)).toEqual([
    'medalla 0: 0 → 1',
    'marca 115: 0 → 1',
    'marca 402: 0 → 1',
    'marca 741: 1 → 0',
    'marca 1389: 0 → 1',
    'variable 16500: 0 → 1',
    'objeto 476 (objetos clave): 0 → 1',
    'objeto 378 (MT y MO): 0 → 1',
    'suma de comprobación',
  ]);
});

test('lo que no da el jefe no se espera', () => {
  expect(
    unexpected(
      saved(),
      saved((s) => flag(s, 5)),
    ),
  ).toEqual(['marca 5: 0 → 1']);
  expect(
    unexpected(
      saved(),
      saved((s) => (s[at(profile.at) + 26] |= 2)),
    ),
  ).toEqual(['medalla 1: 0 → 1']);
  expect(
    unexpected(
      saved(),
      saved((_, dv) => dv.setUint16(at(varsFlags.at), 3, true)),
    ),
  ).toEqual(['variable 16384: 0 → 3']);
  expect(
    unexpected(
      saved(),
      saved((_, dv) => dv.setUint16(at(tmPocket.at) + 2, 5, true)),
    ),
  ).toEqual(['objeto 400 (MT y MO): 1 → 5']);
  expect(
    unexpected(
      saved(),
      saved((s) => s.fill(1, 0x3000, 0x3004)),
    ),
  ).toEqual(['0x3010 a 0x3013 del bloque']);
});

test('de un líder con escena pendiente se espera su marca, y no lo que se retiene hasta entrar en su gimnasio', () => {
  const waits: Boss = { ...boss, exit: { map: 1, place: 'el gimnasio', leader: 20, set: [5] } };
  const given = saved((s, dv) => (gift(s, dv), flag(s, 1360 + 20)));
  expect(compareSaves(saved(), given, game, [waits]).filter((c) => !c.expected)).toEqual([]);
  expect(
    compareSaves(
      saved(),
      saved((s) => flag(s, 5)),
      game,
      [waits],
    )
      .filter((c) => !c.expected)
      .map((c) => c.what),
  ).toEqual(['marca 5: 0 → 1']);
});

test('la MO que da un jefe se espera en el bolsillo de las MT, y la Ball, en el suyo', () => {
  const program = dataFor('platinum') as StoryProgram;
  const gives: Boss = { key: 'x', name: 'X', awayFrom: [], items: [{ item: 422, name: 'MO03' }], bonus: [{ item: 1, name: 'una Master Ball' }] };
  const { footer, cartridgeSize } = program;
  const pt = (tm: number, balls: number) => {
    const sram = new Uint8Array(0x80000);
    const dv = new DataView(sram.buffer);
    dv.setUint32(program.tmPocket.at - program.blockHeader, tm, true);
    dv.setUint32(program.ballPocket!.at - program.blockHeader, balls, true);
    const end = cartridgeSize - footer.size;
    dv.setUint32(end + footer.count, 1, true);
    dv.setUint32(end + footer.length, cartridgeSize, true);
    dv.setUint16(end + footer.crc, crc16(sram.subarray(0, end)), true);
    return sram;
  };
  const changes = (balls: number) => compareSaves(pt(0, 1 | (1 << 16)), pt(422 | (1 << 16), balls), program, [gives]);
  expect(changes(1 | (2 << 16))).toEqual([
    { what: 'objeto 422 (MT y MO): 0 → 1', expected: true },
    { what: 'objeto 1 (Balls): 1 → 2', expected: true },
    { what: 'suma de comprobación', expected: true },
  ]);
  expect(changes(1 | (3 << 16)).filter((c) => !c.expected)).toHaveLength(1);
});

test('un cambio al revés de lo que hace el jefe no se espera', () => {
  const has = (s: Uint8Array) => flag(s, 402);
  expect(unexpected(saved(has), saved())).toEqual(['marca 402: 1 → 0']);
});

test('un objeto movido de sitio dentro de su bolsillo sin que cambie nada más se dice', () => {
  const two = (order: number[]) => saved((_, dv) => order.forEach((n, i) => dv.setUint16(at(tmPocket.at) + 2 * i, n, true)));
  expect(unexpected(two([400, 1, 401, 1]), two([401, 1, 400, 1]))).toEqual(['orden de MT y MO']);
});

test('fuera de los datos de la partida tampoco debe cambiar nada', () => {
  expect(
    unexpected(
      saved(),
      saved((s) => (s[cartridgeSize + 8] = 1)),
    ),
  ).toEqual([`0x${(cartridgeSize + 8).toString(16)} del cartucho`]);
});

test('hace falta un guardado que cuadre, en la misma mitad', () => {
  expect(() => compareSaves(saved(), new Uint8Array(0x80000), game, [])).toThrow(/guardado/);
});
