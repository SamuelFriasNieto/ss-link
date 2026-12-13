import { isUnavailable, MEMORY, PortRegistry } from '@ss-link/core';
import { encodeText4, type Story } from '@ss-link/family-pokemon';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { watchField } from '../overworld/field-watch';
import { blockAt } from '../save-block';
import { FakeGame } from '../test/fake-game';
import { SAVE_LAYOUT } from '../versions';
import { createStory } from './story';

const POINTER = 0x021118c0;
const BLOCK = 0x02270000;
const PROFILE = BLOCK + 0x74;
const VARS = BLOCK + 0xdf4;
const FLAGS = VARS + 368 * 2;
const TMS = BLOCK + 0x634 + 0x35c;
const KEY_ITEMS = BLOCK + 0x634 + 0x294;
const VIOLET = 73;
const NEW_BARK = 60;

/** Una partida de SoulSilver en la memoria del juego de mentira, con el jugador en un mapa. */
function start({ map = NEW_BARK, name = 'LIRA', version = 8 } = {}) {
  const game = new FakeGame();
  const u8 = (at: number, v: number) => (game.ram[at - 0x02000000] = v);
  const u16 = (at: number, v: number) => new DataView(game.ram.buffer).setUint16(at - 0x02000000, v, true);
  game.w(POINTER, BLOCK);
  game.w(BLOCK + SAVE_LAYOUT.party, 6);
  game.w(BLOCK + SAVE_LAYOUT.location, map);
  const text = encodeText4(name);
  [...text, 0xffff].forEach((c, i) => u16(PROFILE + i * 2, c));
  game.w(PROFILE + 16, 0x374cacc9);
  u8(PROFILE + 28, version);
  game.enterMap(map, 686, 400);

  const flag = (f: number) => (game.ram[FLAGS + (f >> 3) - 0x02000000] >> (f & 7)) & 1;
  const setFlag = (f: number) => (game.ram[FLAGS + (f >> 3) - 0x02000000] |= 1 << (f & 7));
  const variable = (v: number) => new DataView(game.ram.buffer).getUint16(VARS + 2 * (v - 0x4000) - 0x02000000, true);
  const setVar = (v: number, x: number) => u16(VARS + 2 * (v - 0x4000), x);
  const badges = () => game.ram[PROFILE + 26 - 0x02000000] | (game.ram[PROFILE + 31 - 0x02000000] << 8);
  const setBadges = (bits: number) => (u8(PROFILE + 26, bits & 0xff), u8(PROFILE + 31, bits >> 8));
  const pocket = (at: number, slots: number) =>
    Array.from({ length: slots }, (_, i) => [game.r(at + 4 * i) & 0xffff, game.r(at + 4 * i) >>> 16]).filter(([item]) => item !== 0);
  const tms = () => pocket(TMS, 101);
  const putTm = (slot: number, item: number, quantity: number) => game.w(TMS + 4 * slot, item | (quantity << 16));

  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  const story: Story = createStory({ ports, memory: () => game.memory.read('main') }, blockAt(POINTER), SAVE_LAYOUT, watchField(game.memory, 'main'));
  return { game, story, flag, setFlag, variable, setVar, badges, setBadges, tms, putTm, keyItems: () => pocket(KEY_ITEMS, 50) };
}

const FALKNER = 20;
const trainerFlag = (trainer: number) => 0x550 + trainer;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('de quién es la partida', () => {
  test('la historia de HG/SS, el nombre y el ID del entrenador', () => {
    const { story } = start({ name: 'Lira' });
    expect(story.run()).toEqual({ story: 'hgss', name: 'Lira', trainerId: 0x374cacc9 });
  });

  test('sin bloque de la partida no se sabe', () => {
    const { game, story } = start();
    game.w(POINTER, 0);
    expect(isUnavailable(story.run())).toBe(true);
  });

  test.each([
    ['un perfil de otro juego', { version: 3 }],
    ['un nombre vacío', { name: '' }],
  ])('con %s no se sabe: no es una partida de HG/SS empezada', (_what, save) => {
    const { story } = start(save);
    expect(isUnavailable(story.run())).toBe(true);
    expect(isUnavailable(story.beaten())).toBe(true);
  });
});

describe('qué jefes ha vencido', () => {
  test('al principio, ninguno', () => {
    expect(start().story.beaten()).toEqual([]);
  });

  test('un líder cuenta cuando tiene su medalla', () => {
    const s = start();
    s.setBadges(1 << 2); // la de Blanca
    expect(s.story.beaten()).toEqual([{ key: 'gym-whitney', name: 'Blanca' }]);
  });

  test('vencido pero sin medalla (Blanca llorando, Débora antes de la Guarida Dragón), aún no cuenta', () => {
    const s = start();
    s.setFlag(trainerFlag(30)); // Blanca, vencida
    expect(s.story.beaten()).toEqual([]);
  });

  test('cada jefe tiene un nombre para la interfaz; una clave de otra historia, no', () => {
    const { story } = start();
    expect(story.boss('gym-clair')).toEqual({ key: 'gym-clair', name: 'Débora' });
    expect(story.boss('gym-roark')).toBeNull();
  });
});

describe('alcanzar a la otra partida', () => {
  /** Unos fotogramas, para que el motor encuentre el mapa del juego. */
  const settle = (s: ReturnType<typeof start>) => {
    for (let i = 0; i < 3; i++) {
      s.story.catchUp([]);
      vi.advanceTimersByTime(1000);
    }
  };

  test('le da la medalla, la MT y lo que el juego hace al acabar el gimnasio, y lo cuenta', () => {
    const s = start();
    settle(s);
    expect(s.story.catchUp(['gym-falkner'])).toEqual([{ boss: { key: 'gym-falkner', name: 'Pegaso' }, got: ['la Medalla Céfiro', 'la MT51'] }]);
    expect(s.badges()).toBe(1);
    expect(s.flag(trainerFlag(FALKNER))).toBe(1);
    expect([29, 50].map((t) => s.flag(trainerFlag(t)))).toEqual([1, 1]); // los entrenadores de su gimnasio
    expect(s.flag(115)).toBe(1); // la MT51, entregada
    expect([402, 244, 403].map(s.flag)).toEqual([1, 1, 1]);
    expect(s.variable(0x4074)).toBe(1); // la escena de Ciudad Malva
    expect(s.variable(0x4108)).toBe(6); // la del laboratorio
    expect(s.tms()).toEqual([[378, 1]]);
    expect(s.story.beaten()).toEqual([{ key: 'gym-falkner', name: 'Pegaso' }]);
  });

  test('quita las marcas que el juego quita', () => {
    const s = start();
    s.setFlag(741);
    settle(s);
    s.story.catchUp(['gym-falkner']);
    expect(s.flag(741)).toBe(0);
  });

  test('nunca da dos veces lo mismo', () => {
    const s = start();
    settle(s);
    s.story.catchUp(['gym-falkner']);
    expect(s.story.catchUp(['gym-falkner'])).toEqual([]);
    expect(s.tms()).toEqual([[378, 1]]);
  });

  test('con la medalla ya en la partida no toca nada de ese jefe', () => {
    const s = start();
    s.setBadges(1);
    settle(s);
    expect(s.story.catchUp(['gym-falkner'])).toEqual([]);
    expect(s.tms()).toEqual([]);
    expect(s.variable(0x4108)).toBe(0);
  });

  test('las variables de la historia solo suben', () => {
    const s = start();
    s.setVar(0x4108, 8);
    settle(s);
    s.story.catchUp(['gym-falkner']);
    expect(s.variable(0x4108)).toBe(8);
  });

  test('la MT entra en su sitio, ordenada como lo hace el juego; si ya tenía una igual, suma', () => {
    const s = start();
    s.putTm(0, 330, 1); // MT03
    s.putTm(1, 400, 2); // MT73
    s.putTm(2, 378, 1); // MT51, comprada
    settle(s);
    s.story.catchUp(['gym-falkner']);
    expect(s.tms()).toEqual([[330, 1], [378, 2], [400, 2]]);
  });

  test('la MT se coloca en orden entre las que ya hay', () => {
    const s = start();
    s.putTm(0, 330, 1);
    s.putTm(1, 400, 2);
    settle(s);
    s.story.catchUp(['gym-falkner']);
    expect(s.tms()).toEqual([[330, 1], [378, 1], [400, 2]]);
  });

  test('con 99 de esa MT no cabe: da la medalla, y la MT queda sin entregar', () => {
    const s = start();
    s.putTm(0, 378, 99);
    settle(s);
    expect(s.story.catchUp(['gym-falkner'])).toEqual([{ boss: { key: 'gym-falkner', name: 'Pegaso' }, got: ['la Medalla Céfiro'] }]);
    expect(s.flag(115)).toBe(0);
    expect(s.tms()).toEqual([[378, 99]]);
  });

  test('si ya le dieron la MT, no se la da otra vez', () => {
    const s = start();
    s.setFlag(115);
    settle(s);
    expect(s.story.catchUp(['gym-falkner'])).toEqual([{ boss: { key: 'gym-falkner', name: 'Pegaso' }, got: ['la Medalla Céfiro'] }]);
    expect(s.tms()).toEqual([]);
  });

  test('las medallas de mitad de Johto cuentan, y con la tercera llega el Team Rocket a la Torre Radio', () => {
    const s = start();
    s.setVar(0x4134, 2);
    settle(s);
    s.story.catchUp(['gym-chuck']);
    expect(s.variable(0x4134)).toBe(3);
    expect(s.variable(0x4077)).toBe(1);
  });

  test('las de Kanto también se cuentan', () => {
    const s = start();
    settle(s);
    s.story.catchUp(['gym-brock', 'gym-misty']);
    expect(s.variable(0x4135)).toBe(2);
    expect(s.badges()).toBe((1 << 8) | (1 << 9));
  });

  test('da varios jefes a la vez, en el orden de la historia', () => {
    const s = start();
    settle(s);
    const gifts = s.story.catchUp(['gym-bugsy', 'gym-falkner']);
    expect(gifts.map((g) => g.boss.key)).toEqual(['gym-falkner', 'gym-bugsy']);
    expect(s.badges()).toBe(0b11);
  });

  test('lo que no es de esta historia se ignora', () => {
    const s = start();
    settle(s);
    expect(s.story.catchUp(['gym-roark'])).toEqual([]);
  });

  test('con un menú, un diálogo o una puerta en marcha, espera', () => {
    const s = start();
    settle(s);
    s.game.busy = true;
    expect(s.story.catchUp(['gym-falkner'])).toEqual([]);
    expect(s.badges()).toBe(0);
    s.game.busy = false;
    expect(s.story.catchUp(['gym-falkner'])).toHaveLength(1);
  });

  test('sin mapa (un combate, el título) espera', () => {
    const s = start();
    settle(s);
    s.game.leaveMap();
    expect(s.story.catchUp(['gym-falkner'])).toEqual([]);
    expect(s.badges()).toBe(0);
  });

  test('si su escena está en el mapa en el que estás, espera a que salgas', () => {
    const s = start({ map: VIOLET });
    settle(s);
    expect(s.story.catchUp(['gym-falkner'])).toEqual([]);
    s.game.w(BLOCK + SAVE_LAYOUT.location, NEW_BARK);
    expect(s.story.catchUp(['gym-falkner'])).toHaveLength(1);
  });

  test('si en esta versión no se puede escribir, no ofrece la partida: emparejarse no serviría', () => {
    const s = start();
    s.game.w(0x0203e324, 0); // su código no está donde debe
    for (let i = 0; i < 12; i++) {
      s.story.catchUp([]);
      vi.advanceTimersByTime(1000);
    }
    expect(s.story.run()).toMatchObject({ reason: 'En esta versión del juego no se puede escribir en la partida' });
    expect(isUnavailable(s.story.beaten())).toBe(true);
  });

  test('lo nota sola, aunque nadie le pida alcanzar a nadie (sin pareja, sin amigos en el mapa)', () => {
    const s = start();
    s.game.w(0x0203e324, 0);
    for (let i = 0; i < 12; i++) {
      s.story.run();
      vi.advanceTimersByTime(1000);
    }
    expect(isUnavailable(s.story.run())).toBe(true);
  });

  test('si el mapa estaba a medio cargar al mirarlo, se sigue ofreciendo cuando ya cuadra', () => {
    const s = start();
    const count = s.game.r(0x022a1004);
    s.game.w(0x022a1004, 0); // el gestor de personajes, aún sin nadie
    s.story.run();
    s.game.w(0x022a1004, count);
    for (let i = 0; i < 30; i++) {
      vi.advanceTimersByTime(1000);
      s.story.run();
    }
    expect(s.story.run()).toMatchObject({ name: 'LIRA' });
  });

  test('con una versión que no se reconoce no escribe nada', () => {
    const s = start();
    s.game.w(0x0203e324, 0); // su código no está donde debe
    for (let i = 0; i < 12; i++) {
      s.story.catchUp(['gym-falkner']);
      vi.advanceTimersByTime(1000);
    }
    expect(s.badges()).toBe(0);
  });
});
