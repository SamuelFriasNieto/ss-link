// La historia de Platino: el mismo código que la de HeartGold/SoulSilver, con los datos y las tablas de su programa.
import { type Emulator, EMULATOR, isUnavailable, MEMORY, PortRegistry } from '@ss-link/core';
import { encodeText4, type Story } from '@ss-link/family-pokemon';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { dataFor, game as hgss, hasMap, hasStory } from '../game';
import { watchField } from '../overworld/field-watch';
import { blockAt } from '../save-block';
import { FakeGame } from '../test/fake-game';
import { createStory } from './story';
import { storyTables } from './tables';

const program = dataFor('platinum');
if (!hasMap(program) || !hasStory(program)) throw new Error('A Platino le faltan los datos de la historia');
const tables = storyTables(program)!;

const POINTER = 0x021c0994;
const BLOCK = 0x02270000;
// Las posiciones, escritas aparte de los datos para no repetir sus errores.
const PROFILE = BLOCK + 0x7c;
const VARS = BLOCK + 0xdc0;
const FLAGS = VARS + 288 * 2;
const KEY_ITEMS = BLOCK + 0x8d8;
const TMS = BLOCK + 0x9a0;
const LOCATION = BLOCK + 0x1294;
/** Un mapa en el que no espera ningún jefe: la Ruta 203. */
const ROUTE = 344;
const [VEILSTONE_GYM, PASTORIA_GYM, CANALAVE_GYM] = [133, 122, 35];
const [MAYLENE, WAKE, BYRON] = [317, 316, 250];

function start({ map = ROUTE, version = 12 } = {}) {
  const game = new FakeGame(12, { program });
  const u8 = (at: number, v: number) => (game.ram[at - 0x02000000] = v);
  const dv = new DataView(game.ram.buffer);
  const u16 = (at: number, v: number) => dv.setUint16(at - 0x02000000, v, true);
  game.w(POINTER, BLOCK);
  game.w(BLOCK + 0xac, 6);
  [...encodeText4('MAYA'), 0xffff].forEach((c, i) => u16(PROFILE + i * 2, c));
  game.w(PROFILE + 16, 0x374cacc9);
  u8(PROFILE + 28, version);
  game.enterMap(map, 201, 750);
  const goTo = (to: number) => game.w(LOCATION, to);
  goTo(map);
  const at = (f: number) => FLAGS + (f >> 3) - 0x02000000;
  const flag = (f: number) => (game.ram[at(f)] >> (f & 7)) & 1;
  const setFlag = (f: number) => (game.ram[at(f)] |= 1 << (f & 7));
  const variable = (v: number) => dv.getUint16(VARS + 2 * (v - 0x4000) - 0x02000000, true);
  const setVar = (v: number, x: number) => u16(VARS + 2 * (v - 0x4000), x);
  const badges = () => game.ram[PROFILE + 26 - 0x02000000];
  const setBadges = (bits: number) => u8(PROFILE + 26, bits);
  const tms = () => Array.from({ length: 100 }, (_, i) => game.r(TMS + 4 * i) & 0xffff).filter((x) => x);
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  ports.set(EMULATOR, { saveRam: () => new Uint8Array(0x80000) } as Partial<Emulator> as Emulator);
  if (!hasMap(program) || !hasStory(program)) throw new Error('datos');
  const story: Story = createStory({ ports, memory: () => game.memory.read('main') }, blockAt(POINTER), program, tables, watchField(game.memory, 'main', program));
  // Unos fotogramas, para que el motor encuentre el mapa del juego.
  for (let i = 0; i < 3; i++) {
    story.run();
    vi.advanceTimersByTime(1000);
  }
  /** Pone la partida en el punto en que el juego ya enfrentaría a ese jefe. */
  const readyFor = (key: string) => {
    for (const r of tables.bosses.find((b) => b.key === key)!.ready ?? []) if ('var' in r) setVar(r.var, Math.max(r.min, variable(r.var)));
  };
  const beaten = () => {
    const list = story.beaten();
    if (isUnavailable(list)) throw new Error(list.reason);
    return list.map((b) => b.key);
  };
  return { game, story, goTo, flag, setFlag, variable, setVar, badges, setBadges, tms, readyFor, beaten, putKeyItem: (item: number) => game.w(KEY_ITEMS, item | (1 << 16)) };
}
const trainerFlag = (n: number) => 1360 + n;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('su historia no es la de HeartGold/SoulSilver: no se pueden emparejar', () => {
  expect(start().story.run()).toEqual({ story: 'pt', name: 'MAYA', trainerId: 0x374cacc9 });
  expect(storyTables(hgss)).not.toBe(tables);
  expect(isUnavailable(start({ version: 8 }).story.run())).toBe(true);
});

describe('los líderes', () => {
  test('los ocho, en el orden de la historia, y cada uno cuenta por su medalla', () => {
    const s = start();
    s.setBadges(0xff);
    expect(s.beaten()).toEqual(['gym-roark', 'gym-gardenia', 'gym-fantina', 'gym-maylene', 'gym-wake', 'gym-byron', 'gym-candice', 'gym-volkner']);
    s.setBadges(1 << 4);
    expect(s.beaten()).toEqual(['gym-fantina']);
  });

  test('Roco da su medalla, su MT y lo que el juego hace al vencerlo, y lo cuenta', () => {
    const s = start();
    s.readyFor('gym-roark');
    [378, 412, 413].forEach(s.setFlag);
    s.putKeyItem(428);
    expect(s.story.catchUp(['gym-roark'])).toEqual([{ boss: { key: 'gym-roark', name: 'Roco' }, got: ['la Medalla Lignito', 'la MT76'] }]);
    expect(s.badges()).toBe(1);
    expect(s.tms()).toEqual([403]);
    expect([117, 575, 408, trainerFlag(244), trainerFlag(245)].map(s.flag)).toEqual([1, 1, 1, 1, 1]);
    expect([378, 412, 413].map(s.flag)).toEqual([0, 0, 0]);
    expect([0x40f0, 0x4076, 0x4079, 0x4077].map(s.variable)).toEqual([1, 1, 2, 3]);
    // Y lo que el juego hace antes: Roco ya no está en la mina, ni el rival ante el gimnasio.
    expect([122, 394, 380].map(s.flag)).toEqual([1, 1, 1]);
    expect(s.story.catchUp(['gym-roark'])).toEqual([]);
  });

  test('con Roco ya de vuelta en su gimnasio, no se repite lo de antes', () => {
    const s = start();
    s.readyFor('gym-roark');
    s.setFlag(122);
    s.story.catchUp(['gym-roark']);
    expect(s.flag(380)).toBe(0);
  });

  test.each([
    ['gym-roark', 0x4077, 2],
    ['gym-wake', 0x407c, 1],
    ['gym-byron', 0x4078, 1],
    ['gym-candice', 0x411f, 1],
    ['gym-volkner', 0x407e, 1],
  ])('%s espera al punto de la historia en que el juego te enfrentaría a él', (key, id, value) => {
    const s = start();
    s.setVar(id, value - 1);
    expect(s.story.catchUp([key])).toEqual([]);
    s.setVar(id, value);
    expect(s.story.catchUp([key]).map((g) => g.boss.key)).toEqual([key]);
  });

  test('cada uno, al darse, queda vencido y no se da dos veces', () => {
    for (const b of tables.bosses) {
      const s = start();
      s.readyFor(b.key);
      expect(s.story.catchUp([b.key]).map((g) => g.got.length), b.key).toEqual([2]);
      expect(s.beaten()).toEqual([b.key]);
      expect(s.tms()).toEqual([b.tm!.item]);
      expect(s.story.catchUp([b.key]), b.key).toEqual([]);
    }
  });
});

describe('la escena de la puerta del gimnasio', () => {
  const EXITS = [
    ['gym-maylene', VEILSTONE_GYM, MAYLENE, 0x411a, 1, 'el gimnasio de Ciudad Rocavelo'],
    ['gym-wake', PASTORIA_GYM, WAKE, 0x407c, 3, 'el gimnasio de Ciudad Pradera'],
    ['gym-byron', CANALAVE_GYM, BYRON, 0x4078, 2, 'el gimnasio de Ciudad Canal'],
  ] as const;

  test.each(EXITS)('%s: espera a que entres en su gimnasio, y se dice', (key, gym, leader, id, value, place) => {
    const s = start();
    s.readyFor(key);
    const before = s.variable(id);
    expect(s.story.pending!()).toEqual([]);
    const [gift] = s.story.catchUp([key]);
    expect(s.variable(id)).toBe(before);
    expect(s.story.pending!()).toEqual([{ boss: gift.boss, place }]);
    expect(s.flag(trainerFlag(leader))).toBe(1);

    // En cualquier otro mapa sigue esperando, también en la ciudad.
    s.goTo(gym === VEILSTONE_GYM ? 132 : gym === PASTORIA_GYM ? 120 : 33);
    s.story.catchUp([key]);
    expect(s.variable(id)).toBe(before);

    s.goTo(gym);
    expect(s.story.catchUp([key])).toEqual([]);
    expect(s.variable(id)).toBe(value);
    expect(s.story.pending!()).toEqual([]);
    expect(s.flag(trainerFlag(leader))).toBe(0);
  });

  test.each(EXITS)('%s: si ya estás en el gimnasio, queda lista a la vez', (key, gym, leader, id, value) => {
    const s = start();
    s.readyFor(key);
    s.goTo(gym);
    expect(s.story.catchUp([key])).toHaveLength(1);
    expect(s.variable(id)).toBe(value);
    expect(s.story.pending!()).toEqual([]);
    expect(s.flag(trainerFlag(leader))).toBe(0);
  });

  test('también se pone sin pareja: si se deshace, la historia no se queda parada', () => {
    const s = start();
    s.readyFor('gym-byron');
    [434, 716, 438, 439, 440].forEach(s.setFlag);
    s.story.catchUp(['gym-byron']);
    expect([434, 716, 438, 439, 440].map(s.flag)).toEqual([1, 1, 1, 1, 1]);
    s.goTo(CANALAVE_GYM);
    s.story.catchUp([]);
    expect(s.variable(0x4078)).toBe(2);
    expect([434, 716, 438, 439, 440].map(s.flag)).toEqual([0, 0, 0, 0, 0]);
  });

  test('con el juego ocupado, espera', () => {
    const s = start();
    s.readyFor('gym-byron');
    s.story.catchUp(['gym-byron']);
    s.goTo(CANALAVE_GYM);
    s.game.busy = true;
    s.story.catchUp([]);
    expect(s.variable(0x4078)).toBe(1);
  });

  test('a quien ha vencido él mismo al líder no se le toca nada, aunque el juego haya bajado después la variable', () => {
    const s = start();
    s.setBadges(1 << 3);
    s.setVar(0x407c, 1); // el almacén de Rocavelo, hecho después que Mananti
    s.goTo(PASTORIA_GYM);
    const write = vi.spyOn(s.game.memory, 'write');
    s.story.catchUp([]);
    expect(s.story.pending!()).toEqual([]);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('los entrenadores corrientes', () => {
  test('son 401, y ningún líder', () => {
    expect(tables.trainers.size).toBe(401);
    for (const leader of [246, 315, 317, 316, 318, 250, 319, 320]) expect(tables.trainers.has(leader), String(leader)).toBe(false);
  });

  test('se comparten, y los que no lo son no tocan nada', () => {
    const s = start();
    s.story.catchUp([], [4, 846]);
    expect(s.story.trainers()).toEqual([4, 846]);
    const write = vi.spyOn(s.game.memory, 'write');
    s.story.catchUp([], [246, 259, 847, -1]);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('los datos', () => {
  test('ninguno se sale de la partida, ni se pone y se quita a la vez', () => {
    for (const b of tables.bosses)
      for (const c of [b, ...(b.steps ?? []), ...(b.exit ? [b.exit] : [])]) {
        for (const f of [...(c.set ?? []), ...(c.clear ?? [])]) expect(f > 0 && f < 2912, `${b.key}: ${f}`).toBe(true);
        for (const [id] of c.vars ?? []) expect(id >= 0x4000 && id < 0x4000 + 288, `${b.key}: ${id}`).toBe(true);
        expect((c.set ?? []).filter((f) => c.clear?.includes(f))).toEqual([]);
      }
  });

  test('ningún jefe se da en un mapa cuya escena deja lista', () => {
    // Las escenas que saltan por casilla o al entrar, de los datos de los mapas de pret: [mapa, variable, valor]. Solo las
    // de variables que toca algún jefe. Lo de `exit` no cuenta: solo se pone dentro del gimnasio.
    const SCENES: [number, number, number][] = [
      [3, 0x40f0, 0], // JUBILIFE_CITY
      [3, 0x4076, 1], // JUBILIFE_CITY
      [3, 0x4077, 0], // JUBILIFE_CITY
      [3, 0x4077, 1], // JUBILIFE_CITY
      [3, 0x4077, 3], // JUBILIFE_CITY
      [45, 0x4079, 0], // OREBURGH_CITY
      [45, 0x4079, 2], // OREBURGH_CITY
      [110, 0x407b, 1], // ROUTE_209_GATE_TO_HEARTHOME_CITY
      [132, 0x407d, 0], // VEILSTONE_CITY
      [132, 0x411a, 1], // VEILSTONE_CITY
      [120, 0x407c, 3], // PASTORIA_CITY
      [33, 0x4078, 2], // CANALAVE_CITY
      [150, 0x407e, 0], // SUNYSHORE_CITY
      [150, 0x407e, 2], // SUNYSHORE_CITY
    ];
    for (const b of tables.bosses) {
      for (const c of [...(b.steps ?? []), b])
        for (const [id, value] of c.vars ?? [])
          for (const [map] of SCENES.filter(([, v, x]) => v === id && x === value)) expect(b.awayFrom, `${b.key} en el mapa ${map}`).toContain(map);
      // Y lo de la puerta no salta en el propio gimnasio.
      for (const [id, value] of b.exit?.vars ?? []) expect(SCENES.filter(([m, v, x]) => m === b.exit!.map && v === id && x === value)).toEqual([]);
    }
  });
});
