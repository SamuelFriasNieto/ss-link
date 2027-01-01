import { MemoryView } from '@ss-link/core';
import { expect, test } from 'vitest';
import { ADDRESSES, FakeDuo, mon } from '../test/fake-duo';
import { ORAS, XY } from '../test/fake-game';
import { BLOCK } from '../test/fake-map';
import { findDuoCode, oneFoePieces, ROLL, rollLinks, VERSUS_EXP, versusExpPieces } from './functions';

const program = (game: FakeDuo) => game.memory.read('main', { address: 0x0010_0000, length: BLOCK - 0x0010_0000 })!;
const view = (words: number[]) => new MemoryView({ name: 'main', base: 0x70_0000, size: words.length * 4 }, new Uint8Array(Uint32Array.from(words).buffer));

test.each([XY, ORAS])('todas las funciones, por su huella, y la clase del evento: $programId', (version) => {
  const game = new FakeDuo([mon({ pid: 1, level: 5 })], version);
  expect(findDuoCode(program(game), version.programId)).toMatchObject({
    net: ADDRESSES.net,
    ...ADDRESSES.game,
    eventClass: ADDRESSES.eventClass,
    stepSlot: ADDRESSES.eventClass + 0x10,
  });
});

test('si falta una, ninguna', () => {
  const game = new FakeDuo([mon({ pid: 1, level: 5 })]);
  game.w32(ADDRESSES.net.waited + 8, 0);
  expect(findDuoCode(program(game), 'xy')).toBeNull();
});

test('lo que la cuenta de una captura pregunta a la partida: dónde está la dirección de cada función', () => {
  // Cada pregunta, con su `bl` a un salto indirecto de los del final.
  const names = Object.keys(ROLL) as (keyof typeof ROLL)[];
  const code = names.flatMap((name) => ROLL[name].print.map(({ value }) => value));
  const stubs = code.length;
  let from = 0;
  for (const [i, name] of names.entries()) {
    const site = from + ROLL[name].call;
    code[site] = 0xeb00_0000 | (stubs + i * 2 - site - 2);
    from += ROLL[name].print.length;
  }
  for (const i of names.keys()) code.push(0xe51f_f004, 0x4b_0000 + i);
  expect(rollLinks(view(code))).toEqual(Object.fromEntries(names.map((name, i) => [name, 0x70_0000 + (stubs + i * 2 + 1) * 4])));
  expect(rollLinks(view(code.with(ROLL.caught.call, 0xeb00_0000)))).toBeNull();
  expect(rollLinks(view([1, 2, 3, 4]))).toBeNull();
});

test('de un combate que no es el que se conoce no se cambia nada', () => {
  const seats = [0xe3a03003, 0xe5c417ee, 0xe5c437ef, 0xe5d0104a];
  expect(oneFoePieces(view(seats), false)).toEqual([{ address: 0x70_0000, bytes: Uint8Array.of(0x01, 0x30, 0xa0, 0xe3) }]);
  expect(oneFoePieces(view(seats), true)).toBeNull();
  expect(oneFoePieces(view([1, 2, 3, 4]), false)).toBeNull();
});

test('entre jugadores, la experiencia: que se calcule y, en el puesto 1, que mire a los del otro bando', () => {
  const { foe, side } = VERSUS_EXP;
  const code = [...foe.print, ...side.print].map(({ value }) => value);
  const [skip, less] = [0x70_0000 + foe.at, 0x70_0000 + foe.print.length * 4 + side.at];
  const nop = { address: skip, bytes: Uint8Array.of(0, 0xf0, 0x20, 0xe3) };
  expect(versusExpPieces(view(code), 0)).toEqual([nop]);
  const pieces = versusExpPieces(view(code), 1)!;
  expect([pieces[0], pieces[1].address, pieces[1].bytes[3]]).toEqual([nop, less, 0x2a]);
  expect(versusExpPieces(view(code.slice(1)), 0)).toBeNull();
  expect(versusExpPieces(view(code.slice(0, 6)), 1)).toBeNull();
});
