import { isUnavailable } from '@ss-link/core';
import { REMATCH, type PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { beforeEach, expect, test } from 'vitest';
import { program } from '../game';
import { sessionOf } from '../test/fake-game';
import { FakeMap } from '../test/fake-map';
import { BLOCK_AT, PATIENCE } from './script';

const [HEADER, EVENTS, PEOPLE, SCRIPT, AFTER, INTRO, DEFEAT] = [0x0870_0000, 0x0870_0100, 0x0870_0200, 0x0870_1000, 0x0870_2000, 0x0870_3000, 0x0870_4000];
/** El final de «mensaje y cerrar», que llaman todos: esperar botón, soltar y volver. */
const COMMON = 0x0870_5000;
const [NATIVE, BYTECODE] = [2, 1];
const [RUNNING, STOPPED] = [0, 2];
const NORMAN = 269;
const GYM = 0x0801;

const word = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24];
const half = (n: number) => [n & 0xff, n >> 8];
const mon = (change: Partial<PartyMon> = {}) => partyMon({ pid: 0x1234, species: 255, nickname: 'TORCHIC', level: 5, hp: 20, maxHp: 20, ...change });

let game: FakeMap;
let log: string[];
let button: boolean;
const context = () => game.version.scriptContext;
const u8 = (at: number) => game.memory.read('main', { address: at, length: 1 })!.raw[0];
const pointer = () => game.u32(context() + 8);
const mode = () => u8(context() + 1);
const variables = new Map<number, number>();

/** Un fotograma del intérprete de guiones del juego. */
function frame() {
  if (u8(context() - 8) === STOPPED) return;
  let at = pointer();
  const byte = () => u8(at++);
  const short = () => byte() | (byte() << 8);
  const long = () => ((at += 4), game.u32(at - 4));
  let compared = 0;
  if (mode() === NATIVE) {
    if (waitingButton() && !button) return;
    button = false;
    game.set(context() + 1, [BYTECODE]);
  }
  for (let i = 0; i < 100; i++) {
    const op = byte();
    if (op === 0x02) {
      log.push('fin');
      game.set(context() - 8, [STOPPED]);
      break;
    } else if (op === 0x03) {
      const depth = u8(context()) - 1;
      game.set(context(), [depth]);
      at = game.u32(context() + 12 + depth * 4);
    } else if (op === 0x05) at = long();
    else if (op === 0x06) {
      const [when, to] = [byte(), long()];
      if (when === 1 ? compared === 0 : when === 5 ? compared !== 0 : fail(`condición ${when}`)) at = to;
    } else if (op === 0x11) {
      const value = byte();
      game.set(long(), [value]);
    } else if (op === 0x16) variables.set(short(), short());
    else if (op === 0x18) {
      const v = short();
      variables.set(v, variables.get(v)! - short());
    } else if (op === 0x1f) compared = u8(long()) - byte();
    else if (op === 0x21) compared = variables.get(short())! - short();
    else if (op === 0x28) {
      short();
      game.set(context() + 1, [NATIVE]);
      break;
    } else if (op === 0x5c) {
      log.push(`combate ${[byte(), short(), short()].join(' ')} ${long().toString(16)}`);
      break; // al volver sigue detrás
    } else if (op === 0x66) log.push('esperar texto');
    else if (op === 0x67) log.push(`texto ${long().toString(16)}`);
    else if (op === 0x68) log.push('cerrar');
    else if (op === 0x6b || op === 0x6c) log.push('soltar');
    else if (op === 0x6d) {
      game.set(context() + 1, [NATIVE]);
      break;
    } else fail(`orden ${op.toString(16)}`);
  }
  game.word(context() + 8, at);
}
const fail = (why: string): never => {
  throw new Error(why);
};
const waitingButton = () => u8(pointer() - 1) === 0x6d;

/** Le habla a alguien con ese guion: su frase ya está escrita. Lo que sigue a la frase es `after`. */
function talk(script: readonly number[], after: readonly number[] = [0x02], common: readonly number[] = [0x6d, 0x6c, 0x03]) {
  game.set(SCRIPT, script);
  game.set(AFTER, after);
  game.set(COMMON, common);
  game.word(context() + 8, COMMON + 1);
  game.set(context(), [1, NATIVE]);
  game.word(context() + 12, AFTER);
  game.set(context() - 8, [RUNNING]);
}
const single = (trainer: number, kind = 0) => [0x5c, kind, ...half(trainer), 0, 0, ...word(INTRO), ...word(DEFEAT), ...word(0x0870_6000), ...word(0x0870_6100)];
const beat = (trainer: number) => {
  const flag = program.story.trainerFlag + trainer;
  const at = program.items.flags.at + (flag >> 3);
  game.saved(at, [1 << (flag & 7)]);
};
const open = () => {
  const rematch = sessionOf(game).ctx.capabilities.get(REMATCH);
  if (isUnavailable(rematch)) throw new Error(rematch.reason);
  return rematch;
};
type Rematch = ReturnType<typeof open>;
/** Un fotograma de la app y otro del juego. */
const turns = (rematch: Rematch, times: number, on = true) => {
  let said: ReturnType<Rematch['update']> = null;
  for (let i = 0; i < times; i++) {
    said = rematch.update(on);
    frame();
  }
  return said;
};

beforeEach(() => {
  game = new FakeMap();
  log = [];
  button = false;
  variables.clear();
  game.party([mon(), mon({ pid: 0x5678 })]);
  game.word(game.version.mapHeader, HEADER);
  game.word(game.version.mapHeader + 4, EVENTS);
  game.set(EVENTS, [2, 0, 0, 0, ...word(PEOPLE)]);
  const row = (id: number, script: number) => [id, ...new Array(15).fill(0), ...word(script), 0, 0, 0, 0];
  game.set(PEOPLE, [...row(4, 0), ...row(7, SCRIPT)]);
  // Mira hacia arriba, y encima tiene al 7.
  game.person(0, { id: 0xff, graphic: 0, x: 10, y: 10, facing: 2 });
  game.set(game.version.objects + 2, [1]);
  game.person(3, { id: 7, x: 10, y: 9 });
});

test('un vencido pregunta al acabar su frase; si se dice que no, se despide sin combatir', () => {
  beat(100);
  talk(single(100));
  const rematch = open();
  expect(rematch.update(true)).toBeNull();
  frame();
  expect(turns(rematch, 40)).toEqual({ trainer: 100, leader: false });
  expect(log).toEqual([]);
  rematch.answer(false);
  turns(rematch, 3);
  expect(log).toEqual(['soltar', 'fin']);
});

test('si se dice que sí, dice su frase de antes de combatir, y tras el combate se despide', () => {
  beat(100);
  talk(single(100));
  const rematch = open();
  turns(rematch, 5);
  rematch.answer(true);
  turns(rematch, 3);
  expect(log).toEqual(['cerrar', `texto ${INTRO.toString(16)}`, 'esperar texto']);
  button = true;
  turns(rematch, 1);
  expect(log.at(-1)).toBe(`combate 3 100 0 ${DEFEAT.toString(16)}`);
  // En el combate no hay mapa: la conversación sigue, y al volver no se pregunta otra vez.
  game.word(game.version.main + 4, 0x0803_0001);
  expect(rematch.update(true)).toBeNull();
  game.word(game.version.main + 4, game.version.functions.fieldScreen | 1);
  turns(rematch, 3);
  expect(log.slice(-2)).toEqual(['soltar', 'fin']);
});

test('tras la primera victoria no pregunta: lo de estar vencido se mira al empezar a hablar', () => {
  talk(single(100));
  const rematch = open();
  turns(rematch, 2);
  beat(100);
  expect(turns(rematch, 10)).toBeNull();
  expect(log).toEqual([]);
});

test('a un líder se le reconoce por su número, y no repite su discurso', () => {
  beat(265);
  talk(single(265, 1), [0x6c, 0x02], [0x6d, 0x03]);
  const rematch = open();
  expect(turns(rematch, 5)).toEqual({ trainer: 265, leader: true });
  rematch.answer(true);
  turns(rematch, 1);
  expect(log).toEqual(['cerrar', `combate 3 265 0 ${DEFEAT.toString(16)}`]);
});

test('Norman no empieza por el combate: se busca en su guion', () => {
  game.move(GYM, 10, 10);
  const fight = SCRIPT + 0x200;
  game.set(fight, [0x0f, 0, ...word(INTRO), 0x09, 4, 0x5c, 3, ...half(NORMAN), 0, 0, ...word(DEFEAT)]);
  const when = (value: number, to: number) => [0x21, 0x00, 0x80, ...half(value), 0x06, 1, ...word(to)];
  beat(NORMAN);
  talk([0x6a, 0x5a, 0x19, 0x00, 0x80, 0x85, 0x40, ...when(2, SCRIPT + 0x100), ...when(6, fight), ...when(7, AFTER)], [0x6c, 0x02], [0x6d, 0x03]);
  const rematch = open();
  expect(turns(rematch, 5)).toEqual({ trainer: NORMAN, leader: true });
  rematch.answer(true);
  turns(rematch, 1);
  expect(log.at(-1)).toBe(`combate 3 ${NORMAN} 0 ${DEFEAT.toString(16)}`);
});

test('contra una pareja hacen falta dos Pokémon que puedan luchar', () => {
  beat(100);
  game.party([mon(), mon({ pid: 0x5678, hp: 0 }), mon({ pid: 0x99, egg: true })]);
  talk(single(100, 4));
  expect(turns(open(), 10)).toBeNull();
  game.party([mon(), mon({ pid: 0x5678 })]);
  expect(turns(open(), 5)).toEqual({ trainer: 100, leader: false });
});

test('no pregunta en mitad de lo que cuenta, ni a quien no es un entrenador, ni en la Pirámide', () => {
  beat(100);
  const quiet = (script: readonly number[], after?: readonly number[]) => {
    talk(script, after);
    expect(turns(open(), 10)).toBeNull();
    expect(mode()).toBe(NATIVE);
    expect(pointer()).toBe(COMMON + 1);
  };
  quiet(single(100), [0x29, 1, 0, 0x02]); // detrás de la frase pone una marca
  quiet([0x6a, 0x5a, 0x02]);
  quiet(single(100, 9));
  game.person(3, { id: 7, x: 11, y: 9 }); // no lo tiene delante
  quiet(single(100));
});

test('apagado, o sin la app, el juego sigue como siempre: espera al botón y se despide', () => {
  beat(100);
  talk(single(100));
  const rematch = open();
  expect(turns(rematch, 5)).not.toBeNull();
  turns(rematch, PATIENCE + 3, false);
  expect(waitingButton()).toBe(true);
  expect(log).toEqual([]);
  button = true;
  frame();
  expect(log).toEqual(['soltar', 'fin']);
});

test('un estado guardado a mitad de la pregunta la vuelve a hacer', () => {
  beat(100);
  talk(single(100));
  turns(open(), 5);
  expect(turns(open(), 2)).toEqual({ trainer: 100, leader: false });
});

test('si en su sitio hay otra cosa, no se toca nada', () => {
  beat(100);
  talk(single(100));
  game.set(BLOCK_AT + 0x20, [1]);
  expect(turns(open(), 10)).toBeNull();
  expect(pointer()).toBe(COMMON + 1);
});

test('sin nadie hablando, contestar no hace nada', () => {
  game.set(context() - 8, [STOPPED]);
  const rematch = open();
  expect(rematch.update(true)).toBeNull();
  rematch.answer(true);
  expect(game.u32(BLOCK_AT)).toBe(0);
});
