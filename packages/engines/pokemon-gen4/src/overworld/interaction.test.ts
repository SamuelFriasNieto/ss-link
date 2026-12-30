import { CapabilityRegistry, EventBus, isUnavailable, MEMORY, PortRegistry, type CoreEvents } from '@ss-link/core';
import { FRIEND_INTERACTION, OVERWORLD } from '@ss-link/family-pokemon';
import { gen4Engine } from '../index';
import { CodeFinder } from '@ss-link/system-nds';
import { expect, test, vi } from 'vitest';
import { dataFor, type MapProgram } from '../game';
import { FakeGame } from '../test/fake-game';
import { runThumb } from '@ss-link/system-nds/testing';
import { installInteraction } from './interaction';

const FACE = 0x02022000;
const START = 0x02024000;
const HGSS = dataFor('soul-silver') as MapProgram;
const PT = dataFor('platinum') as MapProgram;
const PROGRAMS = [
  ['HeartGold y SoulSilver', HGSS],
  ['Platino', PT],
] as const;
const face = 'b538 1c0c 1c05 f7ff ffc5 6820 2800 d00b f021 fd28 2801 d107 6c28 6821 f7ff ffa8 2801 d101 2001 bd38 2000 bd38';
const start = 'b5f8 1c05 1c0e 1c17 f000 f8ce 1c04 2000 9000 1c28 1c21 1c32 1c3b f000 f8e5 4903 1c28 1c22 f010 fb2a bdf8 46c0';
function setup(program = HGSS) {
  const game = new FakeGame(12, { program });
  game.enterMap(33, 654, 408);
  const code = (at: number, text: string) => game.memory.write('main', at, new Uint8Array(Uint16Array.from(text.split(' '), (x) => parseInt(x, 16)).buffer));
  code(FACE, face);
  code(START, start);
  game.w(START + 44, 0x02026001);
  return { game, code };
}

test.each(['ausente', 'repetida'])('con una huella %s no escribe nada', (which) => {
  const { game, code } = setup();
  if (which === 'ausente') game.w(START, 0);
  else code(FACE + 128, face);
  const before = game.ram.slice();
  expect(installInteraction(game.memory, 'main', HGSS)).toBeNull();
  expect(game.ram.every((v, i) => v === before[i])).toBe(true);
});

test.each(PROGRAMS)('en %s, la A da prioridad al personaje del juego y solo espera por un amigo hasta cancelar', (_, program) => {
  const { game } = setup(program);
  const friend = game.put(232, 33, 97, 654, 407, 1)!;
  const npc = game.put(10, 33, 2, 654, 407, 1)!;
  const find = () => new CodeFinder(game.memory.read('main')!);
  const original = find();
  const talk = installInteraction(game.memory, 'main', program)!;
  expect(talk).toBeTruthy();
  const patched = find();
  const r = new Uint32Array(16);
  const out = 0x02350000;
  const resume = vi.fn(() => 1);
  let task = 0;
  const calls = new Map<number, () => void>([
    [original.callAt(FACE + 6)!, () => game.w(out, friend)],
    [
      original.callAt(START + 36)!,
      () => {
        task = r[1];
      },
    ],
    [game.r(START + 44) - 1, resume],
  ]);
  const run = (at: number) => {
    r[13] = out;
    runThumb({ r, calls, load32: game.r, store32: game.w, load16: (a) => game.r(a) & 65535 }, at);
  };
  r[4] = out;
  r[5] = 0x022a0000;
  run(patched.callAt(FACE + 6)!);
  expect(game.r(out)).toBe(npc);
  const launch = (object: number) => {
    r[1] = game.r(START + 44);
    r[6] = 0;
    r[7] = object;
    run(patched.callAt(START + 36)!);
  };
  launch(npc);
  expect(task).toBe(game.r(START + 44));
  game.w(npc, 0);
  run(patched.callAt(FACE + 6)!);
  expect(game.r(out)).toBe(friend);
  launch(friend);
  run(task);
  expect(r[0]).toBe(0);
  expect(resume).not.toHaveBeenCalled();
  talk.cancel();
  run(task);
  expect(resume).toHaveBeenCalledOnce();

  // Estado cargado sin nadie que renueve la espera ni pueda cancelar.
  launch(friend);
  for (let i = 0; i < 60; i++) run(task);
  expect(resume).toHaveBeenCalledOnce();
  run(task);
  expect(resume).toHaveBeenCalledTimes(2);
});
test('reconoce el enganche y cancelar tras cargar un estado anterior no pisa su memoria', () => {
  const { game } = setup();
  const before = game.ram.slice();
  const write = vi.spyOn(game.memory, 'writeCode');
  const talk = installInteraction(game.memory, 'main', HGSS)!;
  expect(installInteraction(game.memory, 'main', HGSS)).toBeTruthy();
  expect(write).toHaveBeenCalledOnce();
  game.ram.set(before);
  const data = vi.spyOn(game.memory, 'write');
  talk.cancel();
  expect(data).not.toHaveBeenCalled();
});
test.each([
  ['soul-silver', 'IPGX', HGSS],
  ['platinum', 'CPUX', PT],
] as const)('con %s, registrar el motor y mostrar amigos no instala nada hasta pedir la escucha', (gameId, gameCode, program) => {
  const { game } = setup(program);
  const write = vi.spyOn(game.memory, 'writeCode');
  const capabilities = new CapabilityRegistry();
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  const match = { engineId: 'pokemon-gen4', gameId, level: 'prefix' as const, versionId: null, label: gameId };
  const engine = gen4Engine.activate(
    {
      ports,
      capabilities,
      match,
      locale: 'es',
      events: new EventBus<CoreEvents>(),
      rom: { sha1: 'x', header: { title: 'T', gameCode }, systemId: 'nds' },
      memory: (region, part) => game.memory.read(region ?? 'main', part),
    },
    match,
  );
  const map = capabilities.get(OVERWORLD);
  const talk = capabilities.get(FRIEND_INTERACTION);
  if (isUnavailable(map) || isUnavailable(talk)) throw new Error('Falta el mapa o la interacción');
  map.show(new Map());
  expect(write).not.toHaveBeenCalled();
  expect(talk.listen()).toBe(true);
  expect(talk.listen()).toBe(true);
  expect(write).toHaveBeenCalledOnce();
  engine.dispose();
  expect(isUnavailable(capabilities.get(FRIEND_INTERACTION))).toBe(true);
});
