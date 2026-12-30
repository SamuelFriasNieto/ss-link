import { isUnavailable } from '@ss-link/core';
import { expect, test } from 'vitest';
import { dataFor, type StoryProgram } from '../game';
import type { Field } from '../overworld/field';
import { watchField } from '../overworld/field-watch';
import type { MapProgram } from '../game';
import { FakeGame, FREE } from '../test/fake-game';
import { type RematchData, rematchData } from './data';
import { GameRematch } from './rematch';

const SAVE = 0x02270000;
const ENV = 0x022b0000;
const CONTEXT = 0x022b0200;
const FILE = 0x022b1020;
const PROGRAMS = [
  ['HeartGold y SoulSilver', 'soul-silver'],
  ['Platino', 'platinum'],
  ['Diamante', 'diamond'],
] as const;

const hex = (words: number[]) =>
  words
    .flatMap((w) => [w & 255, w >> 8])
    .map((b) => b.toString(16))
    .join(' ');

/** Ejecuta las órdenes como el juego, hasta que una espera, y apunta las que no son de saltar ni de contar. */
function interpreter(game: FakeGame, { ops, vars, battleEnd, beforeBattle }: RematchData) {
  const log: string[] = [];
  const state = { won: true, double: false, enough: true, button: false, waiting: false, ended: false };
  let compared = 0;
  const u16 = (at: number) => game.ram[at - 0x02000000] | (game.ram[at + 1 - 0x02000000] << 8);
  const get = (v: number) => (v >= 0x8000 ? u16(ENV + vars + (v - 0x8000) * 2) : v);
  const set = (v: number, n: number) => game.memory.write('main', ENV + vars + (v - 0x8000) * 2, new Uint8Array(Uint16Array.of(n).buffer));
  const frame = () => {
    let at = game.r(CONTEXT + 8);
    if (state.waiting) {
      if (!state.button) return;
      state.button = state.waiting = false;
    }
    const word = () => ((at += 2), u16(at - 2));
    const jump = () => {
      const to = u16(at) | (u16(at + 2) << 16);
      at += 4;
      return at + to;
    };
    for (let i = 0; i < 100 && !state.ended; i++) {
      const op = word();
      let stop = false;
      if (op === 0x02) state.ended = stop = true;
      else if (op === 0x03) {
        at += 4;
        stop = true;
      } else if (op === 0x11) compared = Math.sign(get(word()) - word());
      else if (op === 0x16) at = jump();
      else if (op === 0x1c) {
        const [condition, to] = [game.ram[at++ - 0x02000000], jump()];
        if (condition === 1 ? compared === 0 : compared !== 0) at = to;
      } else if (op === 0x61) log.push('soltar');
      else if (op === ops.setVar) set(word(), word());
      else if (op === ops.subVar) {
        const v = word();
        set(v, get(v) - word());
      } else if (op === ops.waitButton) stop = state.waiting = true;
      else if (op === ops.openMsg) log.push('abrir');
      else if (op === ops.closeMsg) log.push('cerrar');
      else if (op === ops.encounterMusic) log.push(`música ${get(word())}`);
      else if (op === ops.trainerMsgParams) {
        set(word(), 7);
        word();
        word();
      } else if (op === ops.trainerMessage) log.push(`frase ${get(word())} ${get(word())}`);
      else if (op === ops.trainerIsDouble) set(word(), +state.double);
      else if (op === ops.partyCheckForDouble) set(word(), +state.enough);
      else if (op === ops.trainerBattle) {
        log.push(`combate ${word()} ${word()}`);
        at += battleEnd.length;
      } else if (op === ops.checkBattleWon) set(word(), +state.won);
      else if (op === ops.whiteOut) log.push('derrota');
      else if (!beforeBattle.includes(op)) throw new Error(`orden ${op.toString(16)} en ${(at - 2).toString(16)}`);
      if (stop) break;
    }
    game.w(CONTEXT + 8, at);
  };
  return { log, state, frame };
}

function setup(id: string = 'soul-silver') {
  const program = dataFor(id) as MapProgram & StoryProgram;
  const data = rematchData(program)!;
  const game = new FakeGame(12, { program });
  game.enterMap(135, 15, 5, 1);
  const watch = watchField(game.memory, 'main', program);
  const make = () => new GameRematch({ program, data, memory: game.memory, region: 'main', field: () => watch.read(), save: () => SAVE });
  const vm = interpreter(game, data);
  const put = (at: number, bit: number, on = true) => (on ? (game.ram[at - 0x02000000] |= 1 << bit) : (game.ram[at - 0x02000000] &= ~(1 << bit)));
  const s = {
    game,
    data,
    vm,
    make,
    rematch: make(),
    at: watch,
    beat(trainer: number, on = true) {
      const flag = program.trainerFlagBase + trainer;
      put(SAVE + program.varsFlags.at + program.varsFlags.vars * 2 + (flag >> 3), flag & 7, on);
    },
    badge: (bit: number) => put(SAVE + program.profile.at + program.badges[bit >> 3], bit & 7),
    /** Le habla a alguien: su frase está en pantalla y el guion espera al botón. */
    talk(number: number, after = [0x61, 0x02]) {
      const { ops } = data;
      game.talk({ number, files: [hex([ops.openMsg, ops.waitButton, ops.closeMsg, ...after, 0, 0, 0, 0])] });
      game.w(CONTEXT + 8, FILE);
      Object.assign(vm.state, { ended: false, waiting: false, button: false });
      vm.log.length = 0;
      vm.frame();
      vm.log.length = 0;
    },
    /** Fotogramas de la app y del juego. */
    run(n: number, on = true) {
      let last: ReturnType<GameRematch['update']> = null;
      for (let i = 0; i < n; i++) {
        last = s.rematch.update(on);
        if (!vm.state.ended) vm.frame();
      }
      return last;
    },
    press() {
      vm.state.button = true;
    },
  };
  return s;
}

/** Le habla a uno corriente ya vencido y pasa su frase: ya pregunta. */
function asked(id?: string, trainer = 51) {
  const s = setup(id);
  s.beat(trainer);
  s.talk(2999 + trainer);
  s.run(3);
  s.press();
  s.run(3);
  return s;
}

test.each(PROGRAMS)('en %s, un vencido espera la respuesta después de su frase, y al decir que sí combate', (_, id) => {
  const s = setup(id);
  s.beat(51);
  s.talk(3050);
  expect(s.run(5)).toBeNull(); // la frase sigue en pantalla hasta que se pulsa
  s.press();
  s.run(2);
  expect(s.run(600)).toEqual({ trainer: 51, leader: false });
  expect(s.vm.log).toEqual([]);
  s.rematch.answer(true);
  s.run(3);
  expect(s.vm.log).toEqual(['cerrar', 'música 51', 'abrir', 'frase 51 7', 'cerrar', 'combate 51 0', 'soltar']);
  expect(s.vm.state.ended).toBe(true);
});

test('al decir que no, se cierra como en el juego y no se vuelve a preguntar en esa conversación', () => {
  const s = asked();
  s.rematch.answer(false);
  expect(s.run(3)).toBeNull();
  expect(s.vm.log).toEqual(['cerrar', 'soltar']);
  s.game.busy = false;
  s.run(2);
  s.talk(3050);
  s.run(3);
  s.press();
  expect(s.run(3)).toEqual({ trainer: 51, leader: false });
});

test('si se pierde, la derrota del juego', () => {
  const s = asked();
  s.vm.state.won = false;
  s.rematch.answer(true);
  s.run(3);
  expect(s.vm.log.slice(-3)).toEqual(['combate 51 0', 'derrota', 'soltar']);
});

test('si la app deja de atender, la frase vuelve a esperar al botón y sigue sola', () => {
  const s = asked();
  for (let i = 0; i < 70; i++) s.vm.frame();
  expect(s.vm.state.waiting).toBe(true);
  s.press();
  s.vm.frame();
  expect(s.vm.log).toEqual(['cerrar', 'soltar']);
});

test('apagarlo mientras espera deja seguir al juego', () => {
  const s = asked();
  expect(s.run(70, false)).toBeNull();
  expect(s.vm.state.waiting).toBe(true);
});

test('apagado no toca nada', () => {
  const s = setup();
  s.beat(51);
  s.talk(3050);
  const before = s.game.ram.slice();
  expect(s.rematch.update(false)).toBeNull();
  expect(s.game.ram).toEqual(before);
});

test('a quien no estaba vencido al empezar a hablar no se le pregunta, aunque lo esté al acabar', () => {
  const s = setup();
  s.talk(3050);
  s.run(1);
  s.beat(51); // el combate de esta misma conversación
  s.press();
  expect(s.run(5)).toBeNull();
  expect(s.vm.log).toEqual(['cerrar', 'soltar']);
});

test('el mapa que desaparece durante el combate no hace olvidar cómo empezó la conversación', () => {
  const s = setup();
  s.badge(1);
  s.talk(2);
  s.run(1);
  s.game.leaveMap();
  s.run(3);
  s.badge(0);
  s.game.w(0x021d4198, 0x022a0000); // de vuelta en el mapa, con el mismo guion
  s.press();
  expect(s.run(5)).toBeNull();
});

test('el segundo de una pareja de entrenadores es el mismo entrenador', () => {
  const s = setup();
  s.beat(10);
  s.talk(5009);
  s.run(2);
  s.press();
  expect(s.run(3)).toEqual({ trainer: 10, leader: false });
});

test.each([
  [true, { trainer: 10, leader: false }],
  [false, null],
])('en un combate doble solo pregunta si hay dos Pokémon que puedan luchar: %s', (enough, expected) => {
  const s = setup();
  s.vm.state.double = true;
  s.vm.state.enough = enough;
  s.beat(10);
  s.talk(3009);
  s.run(2);
  s.press();
  expect(s.run(4)).toEqual(expected);
});

test.each(PROGRAMS)('en %s, cada líder con su medalla pregunta en su gimnasio y va directo al combate', (_, id) => {
  for (const [map, script, trainer, badge] of rematchData(dataFor(id))!.leaders) {
    const s = setup(id);
    s.game.enterMap(map, 15, 5, 1);
    s.talk(script);
    s.run(2);
    s.press();
    expect(s.run(3)).toBeNull(); // sin la medalla
    s.game.busy = false;
    s.run(1);
    s.badge(badge);
    s.talk(script);
    s.run(2);
    s.press();
    expect(s.run(3)).toEqual({ trainer, leader: true });
    s.rematch.answer(true);
    s.run(3);
    expect(s.vm.log).toEqual(['cerrar', `combate ${trainer} 0`, 'soltar']);
  }
});

test('otro personaje del gimnasio, o el mismo guion en otro mapa, no pregunta', () => {
  const s = setup();
  s.badge(0);
  for (const [map, script] of [
    [135, 3],
    [136, 2],
  ]) {
    s.game.enterMap(map, 15, 5, 1);
    s.talk(script);
    s.run(2);
    s.press();
    expect(s.run(3)).toBeNull();
  }
});

test('una frase con algo detrás no es la de despedida: ahí no se pregunta', () => {
  const s = setup();
  s.beat(51);
  s.talk(3050, [0x61, 0x29, 0x410a, 1, 0x02]);
  const at = s.game.r(CONTEXT + 8);
  s.run(3);
  expect(s.game.r(CONTEXT + 8)).toBe(at);
});

test('un estado guardado mientras preguntaba, cargado en otra sesión, vuelve a preguntar', () => {
  const s = asked();
  s.rematch = s.make();
  expect(s.run(2)).toEqual({ trainer: 51, leader: false });
  s.rematch.answer(true);
  s.run(3);
  expect(s.vm.log).toContain('combate 51 0');
});

test('contestar sin que nadie espere no hace nada, y una respuesta no se cambia', () => {
  const s = setup();
  s.beat(51);
  s.talk(3050);
  const before = s.game.ram.slice();
  s.rematch.answer(true);
  expect(s.game.ram).toEqual(before);
  const t = asked();
  t.rematch.answer(false);
  t.rematch.answer(true);
  t.run(3);
  expect(t.vm.log).toEqual(['cerrar', 'soltar']);
});

test('si su sitio en la memoria libre está ocupado, no pregunta ni lo pisa', () => {
  const s = setup();
  s.beat(51);
  s.game.w(FREE.to - 0x8100, 1234);
  s.talk(3050);
  s.run(2);
  s.press();
  expect(s.run(3)).toBeNull();
  expect(s.game.r(FREE.to - 0x8100)).toBe(1234);
});

test('sin partida cargada no pregunta', () => {
  const s = setup();
  s.beat(51);
  const program = dataFor('soul-silver') as MapProgram & StoryProgram;
  const field = s.at.read() as Field;
  const none = new GameRematch({ program, data: s.data, memory: s.game.memory, region: 'main', field: () => field, save: () => null });
  s.talk(3050);
  const got = none.update(true);
  expect(isUnavailable(got)).toBe(false);
  expect(got).toBeNull();
});
