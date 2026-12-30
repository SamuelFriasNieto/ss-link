import { EMULATOR, type Emulator, isUnavailable, MEMORY, PortRegistry } from '@ss-link/core';
import { encodeText4, type Story } from '@ss-link/family-pokemon';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { game as hgss } from '../game';
import { watchField } from '../overworld/field-watch';
import { blockAt } from '../save-block';
import { FakeGame } from '../test/fake-game';
import { SAVE_LAYOUT } from '../versions';
import type { Changes } from './bosses';
import { createStory } from './story';
import { storyTables } from './tables';
import { texts } from '../texts';

const tables = storyTables(hgss, texts.es)!;
const { bosses: BOSSES, trainers: ORDINARY_TRAINERS } = tables;

const POINTER = 0x021118c0;
const BLOCK = 0x02270000;
const PROFILE = BLOCK + 0x74;
const VARS = BLOCK + 0xdf4;
const FLAGS = VARS + 368 * 2;
// Los bolsillos, donde los tiene una partida de verdad de SoulSilver España: la Caja Bonguri en el primer hueco de los
// objetos clave (+0x8E8), la Poción en el primero de las medicinas (+0xB74) y la Poké Ball en el de las Balls (+0xD14).
// Coincide con las posiciones de PKHeX para HG/SS.
const ITEMS = BLOCK + 0x654;
const KEY_ITEMS = BLOCK + 0x8e8;
const TMS = BLOCK + 0x9b0;
const ELMS_LAB = 0x4108;
const VIOLET = 73;
const NEW_BARK = 60;
/** Lo que ocupa en el cartucho la parte de la partida con el perfil, la mochila y las marcas, con su pie de 16 bytes. */
const SAVED_SIZE = 0xf628;
/** CRC-16/CCITT, bit a bit: el del juego, escrito de otra forma que en el motor. */
const crc16 = (bytes: Uint8Array) =>
  bytes.reduce((crc, byte) => {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    return crc;
  }, 0xffff);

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
  setVar(ELMS_LAB, 4); // el Huevo Misterioso, entregado: ya se puede ir a Ciudad Malva
  const badges = () => game.ram[PROFILE + 26 - 0x02000000] | (game.ram[PROFILE + 31 - 0x02000000] << 8);
  const setBadges = (bits: number) => (u8(PROFILE + 26, bits & 0xff), u8(PROFILE + 31, bits >> 8));
  const pocket = (at: number, slots: number) =>
    Array.from({ length: slots }, (_, i) => [game.r(at + 4 * i) & 0xffff, game.r(at + 4 * i) >>> 16]).filter(([item]) => item !== 0);
  const tms = () => pocket(TMS, 101);
  const putTm = (slot: number, item: number, quantity: number) => game.w(TMS + 4 * slot, item | (quantity << 16));

  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  // La memoria de guardado del cartucho: dos mitades, y el juego guarda cada vez en la que no es la última.
  const sram = new Uint8Array(0x80000).fill(0xff);
  ports.set(EMULATOR, { saveRam: () => sram.slice() } as Partial<Emulator> as Emulator);
  let count = 0;
  /** Guarda dentro del juego, en la mitad `half`. */
  const saveGame = (half = count % 2) => {
    const at = half * 0x40000;
    const from = BLOCK + 0x10 - 0x02000000;
    sram.set(game.ram.subarray(from, from + SAVED_SIZE), at);
    const footer = new DataView(sram.buffer, at + SAVED_SIZE - 16, 16);
    [++count, SAVED_SIZE, 0x20060623, 0].forEach((v, i) => footer.setUint32(i * 4, v, true));
    footer.setUint16(14, crc16(sram.subarray(at, at + SAVED_SIZE - 16)), true);
  };
  const story: Story = createStory(
    { locale: 'es', ports, memory: () => game.memory.read('main') },
    blockAt(POINTER, texts.es),
    hgss,
    tables,
    watchField(game.memory, 'main', hgss),
  );
  const putKeyItem = (slot: number, item: number) => game.w(KEY_ITEMS + 4 * slot, item | (1 << 16));
  const goTo = (to: number) => game.w(BLOCK + SAVE_LAYOUT.location, to);
  const items = () => pocket(ITEMS, 165).map(([item]) => item);
  /** Un objeto en una posición cualquiera de la mochila, como las dejaban las versiones 0.3.14 a 0.3.17. */
  const putAt = (offset: number, item: number, quantity = 1) => game.w(BLOCK + offset, item | (quantity << 16));
  return {
    sram,
    saveGame,
    ports,
    items,
    putAt,
    game,
    story,
    flag,
    setFlag,
    variable,
    setVar,
    badges,
    setBadges,
    tms,
    putTm,
    putKeyItem,
    goTo,
    keyItems: () => pocket(KEY_ITEMS, 50).map(([item]) => item),
  };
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
    expect(isUnavailable(story.trainers())).toBe(true);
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
    expect(s.flag(trainerFlag(FALKNER))).toBe(0); // al líder, el juego no lo marca: solo a los de su gimnasio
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
    expect(s.variable(ELMS_LAB)).toBe(4);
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
    expect(s.tms()).toEqual([
      [330, 1],
      [378, 2],
      [400, 2],
    ]);
  });

  test('la MT se coloca en orden entre las que ya hay', () => {
    const s = start();
    s.putTm(0, 330, 1);
    s.putTm(1, 400, 2);
    settle(s);
    s.story.catchUp(['gym-falkner']);
    expect(s.tms()).toEqual([
      [330, 1],
      [378, 1],
      [400, 2],
    ]);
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
    s.setFlag(0x964); // con la Liga ganada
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

  test('Pegaso espera a que Elm tenga el Huevo Misterioso: si no, su escena no saltaría y el camino al norte seguiría cerrado', () => {
    const s = start();
    settle(s);
    for (const before of [0, 1, 2, 3]) {
      s.setVar(ELMS_LAB, before);
      expect(s.story.catchUp(['gym-falkner'])).toEqual([]);
      expect(s.variable(ELMS_LAB)).toBe(before);
    }
    s.setVar(ELMS_LAB, 4);
    expect(s.story.catchUp(['gym-falkner'])).toHaveLength(1);
  });

  test('Débora espera a tener Surf y la Torre Radio libre: lo que viene después lleva directo a las chicas kimono', () => {
    const s = start({ map: 200 });
    settle(s);
    expect(s.story.catchUp(['gym-clair'])).toEqual([]);
    s.setFlag(198); // la Torre Radio, libre
    s.setVar(0x410c, 2); // en el teatro, aún sin la MO03
    expect(s.story.catchUp(['gym-clair'])).toEqual([]);
    expect(s.badges()).toBe(0);
    s.setVar(0x410c, 3);
    expect(s.story.catchUp(['gym-clair'])).toHaveLength(1);
  });

  test('los líderes de Kanto esperan a que ganes la Liga: con sus medallas, el Alto Mando saca los equipos de revancha', () => {
    const kanto = BOSSES.filter((b) => b.badge && b.badge.bit >= 8).map((b) => b.key);
    expect(kanto).toHaveLength(8);
    const s = start();
    settle(s);
    expect(s.story.catchUp(kanto)).toEqual([]);
    expect(s.variable(0x4135)).toBe(0);
    s.setFlag(0x964);
    expect(s.story.catchUp(kanto)).toHaveLength(8);
    expect(s.variable(0x4135)).toBe(8);
  });

  test('Misty, con la pista de Suicune ya empezada, la continúa en la Ruta 25: si no, no volvería a aparecer', () => {
    const SUICUNE = 673; // escondido en la Ruta 25
    for (const seen of [true, false]) {
      const s = start();
      s.setFlag(0x964);
      s.setFlag(SUICUNE);
      if (seen) s.setFlag(333); // ya lo vio en la Ruta 14
      settle(s);
      expect(s.story.catchUp(['gym-misty'])).toHaveLength(1);
      expect(s.variable(0x4089)).toBe(seen ? 1 : 0);
      expect(s.flag(SUICUNE)).toBe(seen ? 0 : 1);
    }
  });

  test('y si ya lo encontró allí, no se lo vuelve a poner', () => {
    const s = start();
    for (const f of [0x964, 333, 673]) s.setFlag(f);
    s.setVar(0x4089, 3);
    settle(s);
    s.story.catchUp(['gym-misty']);
    expect(s.variable(0x4089)).toBe(3);
    expect(s.flag(673)).toBe(1);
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

describe('los jefes con escena: el rival, el Team Rocket, las chicas kimono y Rojo', () => {
  const AZALEA = 74;
  const KURT = 164;
  const THEATER = 86;
  const RADIO_5F = 189;
  const GAME_CLEAR = 0x964;

  /** Una partida con el mapa ya encontrado. */
  const ready = (save?: Parameters<typeof start>[0]) => {
    const s = start(save);
    for (let i = 0; i < 3; i++) {
      s.story.catchUp([]);
      vi.advanceTimersByTime(1000);
    }
    return s;
  };
  const keys = (s: ReturnType<typeof start>) => {
    const list = s.story.beaten();
    return isUnavailable(list) ? [] : list.map((b) => b.key);
  };

  test('el juego no los marca como vencidos: se sabe por lo que deja su escena', () => {
    const s = ready();
    s.setFlag(trainerFlag(486)); // como si fuera un entrenador corriente
    expect(keys(s)).toEqual([]);
    s.setFlag(123); // el Pozo Slowpoke, libre
    s.setVar(0x4075, 2); // el rival de Pueblo Azalea
    s.setVar(0x40a6, 1); // el de la Torre Quemada
    s.setVar(0x40ac, 10); // la guarida, terminada
    s.setVar(0x40a0, 1);
    s.setVar(0x4077, 5); // la Torre Radio, libre
    s.setVar(0x410c, 6);
    s.setVar(0x40c5, 1);
    s.setVar(0x40f5, 1);
    s.setVar(0x40fd, 1);
    expect(keys(s)).toEqual([
      'rocket-well',
      'rival-azalea',
      'rival-burned-tower',
      'rocket-hideout',
      'rival-goldenrod-tunnel',
      'rocket-radio-tower',
      'kimono-girls',
      'rival-victory-road',
      'rival-mt-moon',
      'red',
    ]);
  });

  test('una batalla que no depende de nada se da enseguida, y no vuelve a saltar', () => {
    const s = ready();
    expect(s.story.catchUp(['rival-burned-tower'])).toEqual([{ boss: { key: 'rival-burned-tower', name: 'vuestro rival en la Torre Quemada' }, got: [] }]);
    expect(s.variable(0x40a6)).toBe(1);
    expect(s.story.catchUp(['rival-burned-tower'])).toEqual([]);
  });

  test('las chicas kimono esperan: antes, en su teatro, dan Surf', () => {
    const s = ready();
    for (const before of [0, 1, 2, 3]) {
      s.setVar(0x410c, before);
      expect(s.story.catchUp(['kimono-girls'])).toEqual([]);
      expect(s.variable(0x410c)).toBe(before);
    }
    s.setVar(0x410c, 4); // el juego ya te manda al teatro
    s.goTo(THEATER); // dentro, las tiene delante
    expect(s.story.catchUp(['kimono-girls'])).toEqual([]);
    s.goTo(NEW_BARK);
    expect(s.story.catchUp(['kimono-girls'])).toEqual([{ boss: { key: 'kimono-girls', name: 'las chicas kimono' }, got: ['la Campana Oleaje'] }]);
    expect(s.variable(0x410c)).toBe(6);
    expect(s.variable(0x40fa)).toBe(1);
  });

  test('cada juego recibe lo suyo: en SoulSilver la Campana Oleaje, en HeartGold la Campana Clara', () => {
    const [silver, gold] = [ready({ version: 8 }), ready({ version: 7 })];
    for (const s of [silver, gold]) {
      s.setVar(0x410c, 4);
      s.story.catchUp(['kimono-girls']);
    }
    expect(silver.keyItems()).toEqual([503]);
    expect(gold.keyItems()).toEqual([474]);
  });

  test('Protón espera a que el juego abra el pozo, y no se da en el pueblo ni en casa de César', () => {
    const s = ready({ map: AZALEA });
    expect(s.story.catchUp(['rocket-well'])).toEqual([]);
    s.setVar(0x4080, 1);
    for (const map of [AZALEA, KURT]) {
      s.goTo(map); // la escena de después salta al entrar en su casa: dentro, él aún no está
      expect(s.story.catchUp(['rocket-well'])).toEqual([]);
    }
    s.goTo(166); // el Centro Pokémon, sin haber hablado aún con César
    s.setFlag(415); // quien corta el paso al pozo, escondido…
    s.game.ram[FLAGS + (415 >> 3) - 0x02000000] &= ~(1 << (415 & 7)); // …hasta que el juego lo saca al llegar al pueblo
    expect(s.story.catchUp(['rocket-well'])).toHaveLength(1);
    expect(s.flag(415)).toBe(1); // si no se fuera ahora, no se iría nunca: solo lo quita César antes del pozo
    expect(s.flag(119)).toBe(1);
    expect(s.variable(0x4080)).toBe(2);
    expect(s.flag(123)).toBe(1);
  });

  test('tras Protón el rival espera a la salida del pueblo: si los dos están vencidos, llegan juntos', () => {
    const s = ready();
    expect(s.story.catchUp(['rival-azalea'])).toEqual([]); // sin Protón, su escena aún no existe y el juego la volvería a poner
    s.setVar(0x4080, 1);
    expect(s.story.catchUp(['rival-azalea', 'rocket-well']).map((g) => g.boss.key)).toEqual(['rocket-well', 'rival-azalea']);
    expect(s.variable(0x4075)).toBe(2);
  });

  test('la guarida Rocket: desde que Lance te cita en la tienda, queda como recién vencida Atenea', () => {
    const s = ready();
    expect(s.story.catchUp(['rocket-hideout'])).toEqual([]);
    s.setVar(0x40a8, 1);
    s.setFlag(485); // Lance, escondido
    expect(s.story.catchUp(['rocket-hideout'])).toHaveLength(1);
    expect([0x40a8, 0x40ac, 0x40a9].map(s.variable)).toEqual([2, 9, 4]);
    expect(s.flag(485)).toBe(0); // Lance espera junto a los Electrode: es quien da la MO05
  });

  test('con la guarida a medias, también; terminada, no se toca', () => {
    const half = ready();
    half.setVar(0x40a8, 2);
    half.setVar(0x40ac, 4); // ya ha vencido a Petrel
    expect(half.story.catchUp(['rocket-hideout'])).toHaveLength(1);
    const done = ready();
    done.setVar(0x40a8, 2);
    done.setVar(0x40ac, 10);
    expect(done.story.catchUp(['rocket-hideout'])).toEqual([]);
    expect(done.variable(0x40ac)).toBe(10);
  });

  test('la Torre Radio espera a que el rival te quite el disfraz, y trae la llave y el ala de tu juego', () => {
    const s = ready();
    for (const before of [0, 1, 2, 3]) {
      s.setVar(0x4077, before);
      expect(s.story.catchUp(['rocket-radio-tower'])).toEqual([]);
    }
    s.setVar(0x4077, 4);
    s.setVar(0x40f8, 2); // la escena del túnel, aparcada mientras dura la toma
    s.goTo(RADIO_5F);
    expect(s.story.catchUp(['rocket-radio-tower'])).toEqual([]);
    s.goTo(76); // Ciudad Trigal
    expect(s.story.catchUp(['rocket-radio-tower'])[0].got).toEqual(['la Llave Sótano', 'la Llave Magnética', 'el Ala Plateada']);
    expect(s.variable(0x4077)).toBe(5);
    expect(s.variable(0x40f8)).toBe(0); // el juego la recupera al acabar
    expect(s.variable(0x40e7)).toBe(2);
    expect(s.flag(449)).toBe(1); // el director ya no está en el almacén: su llave, la de la persiana, llega ahora
    expect(s.keyItems().sort()).toEqual([475, 476, 482]);
  });

  test('si ya tenía la Llave Sótano y conoció a la chica del túnel, eso no se repite', () => {
    const s = ready({ version: 7 });
    s.setVar(0x4077, 4);
    s.setVar(0x40e7, 3);
    s.setFlag(567); // la chica kimono del túnel ya se fue
    s.putKeyItem(0, 476);
    s.putKeyItem(1, 475);
    s.setFlag(449); // y rescató al director
    s.setVar(0x40f8, 1);
    expect(s.story.catchUp(['rocket-radio-tower'])[0].got).toEqual(['el Ala Arcoíris']);
    expect(s.variable(0x40e7)).toBe(3);
    expect(s.flag(567)).toBe(1);
    expect(s.variable(0x40f8)).toBe(1);
    expect(s.keyItems()).toEqual([476, 475, 483]);
  });

  test('si los objetos clave no caben, espera entero: sin ellos la historia se atascaría', () => {
    const s = ready();
    s.setVar(0x410c, 4);
    for (let i = 0; i < 50; i++) s.putKeyItem(i, 430 + i);
    expect(s.story.catchUp(['kimono-girls'])).toEqual([]);
    expect(s.variable(0x410c)).toBe(4);
  });

  test('el rival del Mt. Moon y Rojo, solo con la Liga ganada', () => {
    const s = ready();
    expect(s.story.catchUp(['rival-mt-moon', 'red'])).toEqual([]);
    expect(s.variable(0x40fc)).toBe(0); // antes, traería a Lance y Débora a la Guarida Dragón
    s.setFlag(GAME_CLEAR);
    expect(s.story.catchUp(['rival-mt-moon', 'red']).map((g) => g.boss.key)).toEqual(['rival-mt-moon', 'red']);
    expect(s.variable(0x4131)).toBe(1); // Oak te deja elegir inicial
  });

  test('a quien ya eligió inicial con Oak no se lo vuelve a ofrecer', () => {
    const s = ready();
    s.setFlag(GAME_CLEAR);
    s.setVar(0x4131, 6);
    const balls = BOSSES.find((b) => b.key === 'red')!.steps![0].clear!;
    balls.forEach(s.setFlag); // las tres Poké Ball, ya fuera de la mesa
    expect(s.story.catchUp(['red'])).toHaveLength(1);
    expect(s.variable(0x4131)).toBe(6);
    expect(balls.map(s.flag)).toEqual([1, 1, 1]);
  });

  test('ningún dato se sale de la partida ni se repite', () => {
    const all = BOSSES.flatMap((b) => [b, ...(b.steps ?? []), ...Object.values(b.editions ?? {})]);
    for (const c of all) {
      for (const f of [...(c.set ?? []), ...(c.clear ?? [])]) expect(f > 0 && f < 2912).toBe(true);
      for (const [id] of c.vars ?? []) expect(id >= 0x4000 && id < 0x4170).toBe(true);
      expect((c.set ?? []).filter((f) => c.clear?.includes(f))).toEqual([]);
    }
    expect(new Set(BOSSES.map((b) => b.key)).size).toBe(BOSSES.length);
  });

  test('tampoco las condiciones', () => {
    const conditions = BOSSES.flatMap((b) => [
      ...(b.ready ?? []),
      ...(b.done ? [b.done] : []),
      ...(b.steps ?? []).flatMap((x) => [x.unless, ...(x.when ? [x.when] : [])]),
    ]);
    for (const c of conditions) {
      if ('flag' in c) expect(c.flag > 0 && c.flag < 2912).toBe(true);
      else if ('var' in c) expect(c.var >= 0x4000 && c.var < 0x4170 && c.min > 0).toBe(true);
    }
  });

  test('ningún jefe se da en un mapa cuya escena deja lista: saltaría con los personajes sin cargar, y el juego se cuelga', () => {
    // Las escenas que saltan por casilla o al entrar, de los datos de los mapas de pret: [mapa, variable, valor].
    // Solo las de variables que toca algún jefe. Si un jefe nuevo toca otra, hay que añadir las suyas.
    // Faltan a propósito las de los contadores de medallas (`add`): con la cuarta de mitad de Johto solo llama Elm.
    const SCENES: [number, number, number][] = [
      [7, 0x40a6, 0], // BURNED_TOWER_1F
      [29, 0x4089, 1], // ROUTE_25
      [60, 0x4081, 1], // NEW_BARK
      [60, 0x4081, 2], // NEW_BARK
      [61, 0x4108, 1], // NEW_BARK_ELMS_LAB_1F
      [61, 0x4108, 0], // NEW_BARK_ELMS_LAB_1F
      [73, 0x4074, 0], // VIOLET
      [74, 0x4075, 1], // AZALEA
      [74, 0x4080, 0], // AZALEA
      [76, 0x4077, 3], // GOLDENROD
      [86, 0x410c, 2], // ECRUTEAK_DANCE_THEATER
      [87, 0x407a, 0], // MAHOGANY
      [102, 0x40da, 0], // ROUTE_35_NATIONAL_PARK_POKEATHALON_GATEHOUSE
      [112, 0x4077, 3], // GOLDENROD_RADIO_TOWER_1F
      [117, 0x4099, 1], // ILEX_FOREST
      [117, 0x409b, 1], // ILEX_FOREST
      [117, 0x409e, 1], // ILEX_FOREST
      [117, 0x40f4, 1], // ILEX_FOREST
      [137, 0x410a, 1], // GOLDENROD_GYM
      [179, 0x40c5, 0], // VICTORY_ROAD_3F
      [199, 0x4077, 2], // GOLDENROD_TUNNEL_B1F
      [199, 0x40e7, 2], // GOLDENROD_TUNNEL_B1F
      [201, 0x40a0, 0], // GOLDENROD_TUNNEL_B2F
      [244, 0x40fa, 1], // WHIRL_ISLANDS_B3F_LUGIA_CAVE
      [248, 0x40ac, 8], // TEAM_ROCKET_HEADQUARTERS_B2F
      [248, 0x40ac, 9], // TEAM_ROCKET_HEADQUARTERS_B2F
      [248, 0x40ac, 7], // TEAM_ROCKET_HEADQUARTERS_B2F
      [248, 0x40a9, 2], // TEAM_ROCKET_HEADQUARTERS_B2F
      [248, 0x40ac, 4], // TEAM_ROCKET_HEADQUARTERS_B2F
      [248, 0x40ac, 6], // TEAM_ROCKET_HEADQUARTERS_B2F
      [249, 0x40ac, 2], // TEAM_ROCKET_HEADQUARTERS_B3F
      [249, 0x40ac, 3], // TEAM_ROCKET_HEADQUARTERS_B3F
      [249, 0x40ac, 5], // TEAM_ROCKET_HEADQUARTERS_B3F
      [253, 0x40c4, 1], // DRAGONS_DEN
      [253, 0x40fc, 1], // DRAGONS_DEN
      [340, 0x40fa, 1], // BELL_TOWER_ROOF
      [107, 0x40f5, 0], // MOUNT_MOON
      [116, 0x40a8, 1], // MAHOGANY_SOUVENIR_SHOP
      [248, 0x40a9, 0], // TEAM_ROCKET_HEADQUARTERS_B2F
      [249, 0x40ac, 0], // TEAM_ROCKET_HEADQUARTERS_B3F
      [118, 0x40f8, 0], // GOLDENROD_TUNNEL_1F
      [288, 0x40c3, 0], // DRAGONS_DEN_SHRINE
      [505, 0x4131, 1], // PALLET_TOWN_OAKS_LAB
      [50, 0x4096, 1], // VIRIDIAN
      [61, 0x40fc, 2], // NEW_BARK_ELMS_LAB_1F
      [61, 0x4108, 3], // NEW_BARK_ELMS_LAB_1F
      [61, 0x4108, 8], // NEW_BARK_ELMS_LAB_1F
      [73, 0x4074, 1], // VIOLET
      [73, 0x4074, 3], // VIOLET
      [164, 0x4080, 2], // AZALEA_KURT_HOUSE
      [75, 0x4116, 1], // CIANWOOD
      [86, 0x410c, 0], // ECRUTEAK_DANCE_THEATER
      [86, 0x410c, 4], // ECRUTEAK_DANCE_THEATER
      [89, 0x407b, 1], // BLACKTHORN
    ];
    for (const b of BOSSES)
      for (const c of [...(b.steps ?? []), b, ...Object.values(b.editions ?? {})] as Changes[])
        for (const [id, value] of [...(c.vars ?? []), ...(c.then ? [c.then.set] : [])])
          for (const [map] of SCENES.filter(([, v, x]) => v === id && x === value)) expect(b.awayFrom, `${b.key} en el mapa ${map}`).toContain(map);
  });

  test('Débora no vuelve a dar la MT59 en la Guarida Dragón', () => {
    const s = ready({ map: 200 });
    s.setFlag(198);
    s.setVar(0x410c, 3);
    for (const map of [253, 288, 89]) {
      s.goTo(map);
      expect(s.story.catchUp(['gym-clair'])).toEqual([]);
    }
    s.goTo(200);
    expect(s.story.catchUp(['gym-clair'])[0].got).toEqual(['la Medalla Dragón', 'la MT59']);
    expect(s.variable(0x40c4)).toBe(2); // 1: Débora espera en la guarida para darla; 2: ya la dio
    expect(s.flag(521)).toBe(1); // y ya no está allí
  });

  // Uno por juego y jefe: montar todas las partidas en un solo test se pasaba de tiempo en la CI.
  describe.each([7, 8])('cada jefe, al darse, queda vencido: si no, se daría sin parar (juego %i)', (version) => {
    test.each(BOSSES.map((b) => [b.key, b] as const))('%s', (key, b) => {
      const s = ready({ version, map: 200 });
      for (const r of b.ready ?? []) {
        if ('flag' in r) s.setFlag(r.flag);
        else if ('var' in r) s.setVar(r.var, r.min);
      }
      expect(s.story.catchUp([key]).map((g) => g.boss.key)).toEqual([key]);
      expect(keys(s)).toContain(key);
      expect(s.story.catchUp([key])).toEqual([]);
    });
  });
});

describe('lo que las versiones 0.3.14 a 0.3.17 dejaron fuera de su bolsillo', () => {
  // Escribían 32 bytes antes: las MT, desde los últimos huecos de los objetos clave; y los objetos clave, en los últimos
  // de los objetos corrientes.
  const ready = () => {
    const s = start();
    for (let i = 0; i < 3; i++) {
      s.story.run();
      vi.advanceTimersByTime(1000);
    }
    return s;
  };

  test('una MT recibida vuelve a su bolsillo, aunque ya no haya pareja ni nada que dar', () => {
    const s = ready();
    s.putKeyItem(0, 468); // la Caja Bonguri
    s.putAt(0x990, 378); // la MT51, donde apareció en una partida de verdad
    s.story.catchUp([]);
    expect(s.tms()).toEqual([[378, 1]]);
    expect(s.keyItems()).toEqual([468]);
  });

  test('a quien ya tenía MT y MO, le vuelven las ocho que se quedaron fuera', () => {
    const s = ready();
    const had = [328, 330, 335, 340, 350, 360, 378, 400, 410, 420, 421];
    had.forEach((item, i) => s.putAt(0x990 + 4 * i, item, i === 2 ? 3 : 1));
    s.putTm(3, 419, 1); // otra que le dieron después, en el primer hueco que vio el juego
    s.story.catchUp([]);
    expect(s.tms()).toEqual([
      [328, 1],
      [330, 1],
      [335, 3],
      [340, 1],
      [350, 1],
      [360, 1],
      [378, 1],
      [400, 1],
      [410, 1],
      [419, 1],
      [420, 1],
      [421, 1],
    ]);
    expect(s.keyItems()).toEqual([]);
  });

  test('si la misma MT está dentro y fuera, se juntan', () => {
    const s = ready();
    s.putAt(0x990, 378);
    s.putTm(0, 378, 1);
    s.story.catchUp([]);
    expect(s.tms()).toEqual([[378, 2]]);
  });

  test('los objetos clave recibidos vuelven al suyo, sin repetirse', () => {
    const s = ready();
    s.putKeyItem(0, 468);
    s.putKeyItem(1, 476); // la Llave Sótano, ya en su sitio
    [17, 476, 475, 482].forEach((item, i) => s.putAt(0x8c8 + 4 * i, item)); // y tres más entre los objetos corrientes
    s.story.catchUp([]);
    expect(s.keyItems()).toEqual([468, 476, 475, 482]);
    expect(s.items()).toEqual([17]); // lo que sí era suyo no se toca
  });

  test('un objeto clave que quedó entre las MT vuelve a los objetos clave', () => {
    const s = ready();
    s.putTm(0, 328, 1);
    s.putTm(1, 465, 1);
    s.story.catchUp([]);
    expect(s.tms()).toEqual([[328, 1]]);
    expect(s.keyItems()).toEqual([465]);
  });

  test('con todo en su sitio no escribe nada', () => {
    const s = ready();
    s.putKeyItem(0, 468);
    s.putTm(0, 328, 1);
    const write = vi.spyOn(s.game.memory, 'write');
    s.story.catchUp([]);
    expect(write).not.toHaveBeenCalled();
  });

  test('si ve algo que no reconoce, no recoloca nada: esto corre solo, en la partida de cualquiera', () => {
    const s = ready();
    s.putAt(0x990, 378);
    s.putTm(0, 17, 5); // Pociones entre las MT
    const write = vi.spyOn(s.game.memory, 'write');
    s.story.catchUp([]);
    expect(write).not.toHaveBeenCalled();
  });

  test('con un menú abierto, espera', () => {
    const s = ready();
    s.putAt(0x990, 378);
    s.game.busy = true;
    s.story.catchUp([]);
    expect(s.tms()).toEqual([]);
  });

  test('si la mochila no tiene la forma que debe, no se toca: el jefe espera', () => {
    const s = ready();
    s.putTm(0, 17, 5); // Pociones entre las MT: estos no son los bolsillos
    expect(s.story.catchUp(['gym-falkner'])).toEqual([]);
    expect(s.badges()).toBe(0);
    expect(s.tms()).toEqual([[17, 5]]);
  });
});

describe('los entrenadores corrientes (ADR 0033)', () => {
  const JOEY = 8;
  const EDMOND = 52;
  const ready = () => {
    const s = start();
    for (let i = 0; i < 3; i++) {
      s.story.run();
      vi.advanceTimersByTime(1000);
    }
    return s;
  };

  test('no se sabe en los mismos casos que los jefes', () => {
    const s = ready();
    s.game.w(POINTER, 0);
    expect(isUnavailable(s.story.trainers())).toBe(true);
    expect(isUnavailable(s.story.beaten())).toBe(true);
  });

  test('dice a cuáles ha vencido esta partida', () => {
    const s = ready();
    expect(s.story.trainers()).toEqual([]);
    s.setFlag(trainerFlag(EDMOND));
    s.setFlag(trainerFlag(JOEY));
    expect(s.story.trainers()).toEqual([JOEY, EDMOND]);
  });

  test('los que ha vencido la pareja dejan de retarte, sin contarlo como un jefe', () => {
    const s = ready();
    expect(s.story.catchUp([], [JOEY, EDMOND])).toEqual([]);
    expect(s.story.trainers()).toEqual([JOEY, EDMOND]);
  });

  test('nunca quita a los que ya habías vencido', () => {
    const s = ready();
    s.setFlag(trainerFlag(JOEY));
    s.story.catchUp([], [EDMOND]);
    expect(s.story.trainers()).toEqual([JOEY, EDMOND]);
  });

  test('en medio de algo (un menú, él mismo retándote), espera', () => {
    const s = ready();
    s.game.busy = true;
    s.story.catchUp([], [JOEY]);
    s.game.busy = false;
    expect(s.story.trainers()).toEqual([]);
  });

  test('un número que no es de un entrenador corriente no toca nada: ni jefes, ni revanchas, ni marcas del juego', () => {
    const s = ready();
    const write = vi.spyOn(s.game.memory, 'write');
    s.story.catchUp([], [20, 486, 737, 1040, 5000, -3]);
    expect(write).not.toHaveBeenCalled();
  });

  test('los dos reclutas de la contraseña no se comparten: con los dos vencidos, la guarida se salta la escena de Lance', () => {
    const s = ready();
    for (const t of [404, 222]) {
      expect(ORDINARY_TRAINERS.has(t)).toBe(false);
      s.setFlag(trainerFlag(t));
    }
    expect(s.story.trainers()).toEqual([]);
  });

  test('los de cada gimnasio están entre ellos, y ningún jefe', () => {
    for (const b of BOSSES) for (const t of b.gym ?? []) expect(ORDINARY_TRAINERS.has(t), `${b.key}: ${t}`).toBe(true);
    for (const leader of [20, 21, 30, 31, 34, 33, 32, 35, 253, 254, 255, 256, 257, 258, 259, 261, 260, 486]) expect(ORDINARY_TRAINERS.has(leader)).toBe(false);
    expect(Math.max(...ORDINARY_TRAINERS)).toBeLessThanOrEqual(737);
  });
});

describe('lo que hay guardado en la partida (ADR 0043)', () => {
  const NOTHING = { beaten: [], trainers: [] };
  const JOEY_ONLY = { beaten: [], trainers: [8] };

  test('lo vencido después de guardar no cuenta hasta guardar otra vez', () => {
    const s = start();
    s.saveGame();
    s.setFlag(trainerFlag(8));
    s.setBadges(1 << 2);
    expect(s.story.saved()).toEqual(NOTHING);
    s.saveGame();
    expect(s.story.saved()).toEqual({ beaten: [{ key: 'gym-whitney', name: 'Blanca' }], trainers: [8] });
  });

  test('vale el último guardado, esté en la mitad que esté', () => {
    const s = start();
    s.saveGame(1);
    s.setFlag(trainerFlag(8));
    s.saveGame(0);
    expect(s.story.saved()).toEqual(JOEY_ONLY);
    s.setFlag(trainerFlag(52));
    s.saveGame(1);
    expect(s.story.saved()).toEqual({ beaten: [], trainers: [8, 52] });
  });

  test('un guardado a medias no cuenta: vale el anterior, y el nuevo en cuanto acaba', () => {
    const s = start();
    s.setFlag(trainerFlag(8));
    s.saveGame(0);
    s.setFlag(trainerFlag(52));
    s.saveGame(1);
    const end = s.sram[0x40000 + 0x2000];
    s.sram[0x40000 + 0x2000] = end ^ 1;
    expect(s.story.saved()).toEqual(JOEY_ONLY);
    s.sram[0x40000 + 0x2000] = end;
    expect(s.story.saved()).toEqual({ beaten: [], trainers: [8, 52] });
  });

  test('sin nada guardado, o con la partida de otro en el cartucho, no hay nada', () => {
    const s = start();
    s.setFlag(trainerFlag(8));
    expect(s.story.saved()).toEqual(NOTHING);
    s.saveGame();
    expect(s.story.saved()).toEqual(JOEY_ONLY);
    s.game.w(PROFILE + 16, 1234); // una partida nueva, sin guardar
    expect(s.story.saved()).toEqual(NOTHING);
  });

  test('sin partida empezada, o si no se puede leer el cartucho, no se sabe', () => {
    const s = start();
    s.ports.set(EMULATOR, { saveRam: () => null } as Partial<Emulator> as Emulator);
    expect(isUnavailable(s.story.saved())).toBe(true);
    const t = start();
    t.saveGame();
    t.game.w(POINTER, 0);
    expect(isUnavailable(t.story.saved())).toBe(true);
  });
});
