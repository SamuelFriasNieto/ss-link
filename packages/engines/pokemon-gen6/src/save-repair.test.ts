import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, MEMORY, PortRegistry, SAVE_REPAIR, type SaveRepair } from '@ss-link/core';
import { crc16, POSITION } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { gen6Engine } from './index';
import { FakeGame } from './test/fake-game';
import { fakeSave, PLACE, putPlace, SAVE_SIZE, seal } from './test/fake-save';

function open(game: FakeGame) {
  const rom = { sha1: '0', header: { title: 'Pokémon', gameCode: 'EK2A' }, systemId: '3ds' };
  const match = gen6Engine.identify(rom)!;
  const [capabilities, ports, events] = [new CapabilityRegistry(), new PortRegistry(), new EventBus<CoreEvents>()];
  ports.set(MEMORY, game.memory);
  const active = gen6Engine.activate({ locale: 'es', rom, match, capabilities, ports, events, memory: () => null }, match);
  const repair = capabilities.get(SAVE_REPAIR) as SaveRepair;
  const position = capabilities.get(POSITION);
  let frame = 0;
  const seconds = (n: number) => {
    for (let i = 0; i < n * 60; i++) events.emit('frame', ++frame);
    return repair.stuck();
  };
  return { repair, seconds, position: () => (isUnavailable(position) ? position : position.read()), dispose: () => active.dispose() };
}

test('un Buffer de Node tampoco se cambia: es la copia de seguridad', () => {
  const save = Buffer.from(fakeSave(64));
  const before = Buffer.from(save);
  expect(open(new FakeGame()).repair.repair(save)).not.toBeNull();
  expect(Buffer.compare(save, before)).toBe(0);
});

describe('el cuelgue de Ciudad Luminalia (#445)', () => {
  test('en una calle, sin posición y sin haberla tenido, a los diez segundos', () => {
    const game = new FakeGame();
    game.lostPlace(64);
    const { seconds, position } = open(game);
    expect(seconds(8)).toBe(false);
    expect(seconds(4)).toBe(true);
    expect(position()).toMatchObject({ unavailable: true }); // la casilla (0,0) no es de nadie
  });

  test('como en el juego: del título al mapa hay un rato sin nada cargado', () => {
    const game = new FakeGame();
    const { seconds } = open(game);
    game.modules('DllTitle');
    seconds(1);
    game.modules();
    seconds(2);
    game.modules('DllField');
    game.lostPlace(64);
    expect(seconds(12)).toBe(true);
  });

  test.each([62, 69, 83])('en el mapa %i no', (map) => {
    const game = new FakeGame();
    game.lostPlace(map);
    expect(open(game).seconds(30)).toBe(false);
  });

  test('no si ya se estaba jugando: solo pasa al cargar la partida', () => {
    const game = new FakeGame();
    game.place({ map: 64, x: 11, y: 126 });
    const { seconds } = open(game);
    seconds(1);
    game.lostPlace(64);
    expect(seconds(30)).toBe(false);
    game.modules('DllTitle');
    seconds(1);
    game.modules('DllField');
    expect(seconds(12)).toBe(true); // tras volver al título, sí
  });

  test('una carga lenta que acaba bien, o cargar un estado, lo quita', () => {
    const game = new FakeGame();
    game.lostPlace(64);
    const { seconds } = open(game);
    expect(seconds(12)).toBe(true);
    game.place({ map: 64, x: 11, y: 126 });
    expect(seconds(1)).toBe(false);
  });

  test('cada carga cuenta desde cero, y al cerrar se deja de mirar', () => {
    const game = new FakeGame();
    game.lostPlace(64);
    const { seconds, dispose } = open(game);
    seconds(8);
    game.modules('DllTitle');
    seconds(1);
    game.modules('DllField');
    expect(seconds(8)).toBe(false);
    dispose();
    expect(seconds(30)).toBe(false);
  });
});

describe('la partida reparada', () => {
  const { repair } = open(new FakeGame()).repair;

  test.each([
    [63, 88],
    [64, 91],
    [65, 114],
    [66, 109],
    [67, 122],
    [68, 117],
  ])('de la calle %i se vuelve al edificio %i, que da a ella', (street, building) => {
    const save = fakeSave(street);
    const before = save.slice();
    const fixed = repair(save)!;
    expect(save).toEqual(before); // la que recibe no se toca
    const v = new DataView(fixed.buffer);
    for (const [map, rails] of [
      [PLACE + 0x02, PLACE + 0x0c],
      [PLACE + 0xf4, PLACE + 0x100],
    ]) {
      expect(v.getUint16(map, true)).toBe(building);
      expect(v.getUint32(rails, true)).toBe(0); // ya no va sobre raíles
      expect([28, 32, 36, 40].map((o) => v.getFloat32(rails + o - 12, true))).toEqual([0, 0, 0, 1]); // mirando al fondo
    }
    expect(fixed[PLACE + 0x143]).toBe(1);
  });

  test('solo cambian el sitio, los personajes del mapa y sus dos sumas', () => {
    const save = fakeSave(64);
    const fixed = repair(save)!;
    const table = SAVE_SIZE - 0x200 + 0x14;
    const allowed = (i: number) =>
      [
        [PLACE + 2, 2],
        [PLACE + 6, 2],
        [PLACE + 0x0c, 44],
        [PLACE + 0xf4, 2],
        [PLACE + 0xf6, 2],
        [PLACE + 0x100, 44],
        [PLACE + 0x143, 1],
        [0x2000, 0x2100],
        [table + 4 * 8 + 6, 2],
        [table + 10 * 8 + 6, 2],
      ].some(([at, length]) => i >= at && i < at + length);
    expect([...fixed.keys()].filter((i) => fixed[i] !== save[i] && !allowed(i))).toEqual([]);
    expect(fixed.subarray(0x2000, 0x4100).every((b) => b === 0)).toBe(true);
    const v = new DataView(fixed.buffer);
    expect(v.getUint16(table + 4 * 8 + 6, true)).toBe(crc16(fixed.subarray(PLACE, PLACE + 0x150)));
    expect(v.getUint16(table + 10 * 8 + 6, true)).toBe(crc16(fixed.subarray(0x2000, 0x4100)));
  });

  test('lo que no es una partida guardada en una calle no se toca', () => {
    expect(repair(fakeSave(83))).toBeNull();
    expect(repair(fakeSave(64).subarray(1))).toBeNull();
    expect(repair(new Uint8Array(SAVE_SIZE))).toBeNull();
    const damaged = fakeSave(64);
    damaged[PLACE + 0x20] ^= 1; // ya no cuadra su suma
    expect(repair(damaged)).toBeNull();
    const other = fakeSave(64);
    putPlace(other, 64);
    other[SAVE_SIZE - 0x200 + 0x14 + 4 * 8] ^= 1; // un bloque de otro tamaño: otra versión
    expect(repair(other)).toBeNull();
    const mine = fakeSave(64);
    seal(mine);
    expect(repair(mine)).not.toBeNull();
  });
});
