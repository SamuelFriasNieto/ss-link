import { beforeEach, describe, expect, test } from 'vitest';
import type { DuoSettings } from '@ss-link/family-pokemon';
import { FAKE_POINTERS } from '../test/fake-code';
import { ADDR, ENCOUNTER_TABLE, FakeDuelGame, mon, INTRO, ROAMERS, ROQUE } from '../test/fake-duel';
import { CATCH } from './program';
import { CALLER_SIZE } from '@ss-link/system-nds';
import { Duel } from './duel';
import { dataFor, type DuoProgram, game, hasDuo, type WildDuoProgram } from '../game';
import { findBattleCode } from './functions';
import { BLOCK_SIZE, BOX, BOX_AT, buildProgram, CATCH_DATA, COMPANION_TYPE, DUO_TYPE, FOUND, OV, PARTY, PHASE, TRAINER_SIZE, TYPE } from './program';
import { fakeBagOverlay, fakeBattleOverlay, ROOM_AT } from '../test/fake-code';
import { findCatchSites } from './catch';
import { ENCOUNTERS } from '../wild/encounters';
import { SINNOH } from '../wild/sinnoh-table';
import { PACKET } from './wire';

const SETUP = game.setup;
const BAG = game.bag;
const BALL_SLOTS = game.ballSlots;
const BLOCK_ADDR = (0x023e0000 - CALLER_SIZE - BLOCK_SIZE) & ~0xf;
const BOX_ADDR = BLOCK_ADDR + BOX_AT;
let now = 0;
let g: FakeDuelGame;
let duel: Duel;
let share = 0;
let room: number | undefined;
let foes: Uint8Array[];
const box = (field: keyof typeof BOX) => g.r(BOX_ADDR + BOX[field] * 4);
const frames = (n: number) => {
  for (let i = 0; i < n; i++) {
    duel.exchange([]);
    g.frame();
    now += 16;
  }
};
const FOES = [mon(90, { species: 19, level: 12 }), mon(91, { species: 16, level: 13 })];

beforeEach(async () => {
  now = 1000;
  g = new FakeDuelGame();
  share = 0;
  room = undefined;
  foes = FOES;
  duel = new Duel({ ...g.deps(() => now), percent: () => share, expRoom: () => room });
  duel.expect(true);
  await new Promise((r) => setTimeout(r, 0)); // lo que da cada especie, de la ROM
  frames(3);
});

/** Roque reta al jugador y el combate espera. */
const challenged = () => {
  g.challenge(foes);
  frames(1);
  expect(duel.phase()).toBe('challenged');
};

describe('el retado', () => {
  test('el combate de un entrenador espera, y a solas sigue como si nada', () => {
    challenged();
    expect(duel.challenge()).toEqual({ trainers: [ROQUE], names: ['Roque'], scene: 7 | (2 << 8), intro: INTRO });
    duel.fightAlone();
    g.runTask(0);
    expect([duel.phase(), box('phase'), g.log.at(-1)]).toEqual(['idle', PHASE.idle, 'encounterTask']);
  });

  test.each([
    ['sin la memoria de la conexión', 'createHeap' as const],
    ['sin la partida, ya conectados', 'syncInit' as const],
  ])('si algo falla antes de empezar (%s), su combate queda como estaba y se suelta lo de la conexión', (_what, failing) => {
    if (failing === 'createHeap') g.returns.set('createHeap', 0);
    else g.hooks.set('syncInit', () => (g.saveGone = true));
    challenged();
    duel.fightTogether();
    frames(30);
    expect(duel.outcome()?.result).toBe('void');
    expect(box('phase')).toBe(PHASE.alone);
    // El juego copia a la partida el equipo del primer sitio: tienen que seguir siendo los seis.
    expect(g.pids(ADDR.parties[0])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.pids(ADDR.parties[1])).toEqual([90, 91]);
    expect([g.r(ADDR.setup + SETUP.type), g.r(ADDR.setup + SETUP.trainerIds + 12)]).toEqual([1, 0]);
    if (failing === 'syncInit') expect(g.log).toEqual(expect.arrayContaining(['syncFree', 'destroyHeap']));
    else expect(g.log).not.toContain('destroyHeap');
    g.runTask(0);
    expect(g.log.at(-1)).toBe('encounterTask');
  });

  const fight = () => {
    challenged();
    duel.fightTogether();
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
    // Lucharon los tres primeros; el rival, partido en dos.
    expect([g.pids(ADDR.parties[0]), g.pids(ADDR.parties[1]), g.pids(ADDR.parties[3])]).toEqual([[1, 2, 3], [90], [91]]);
  };
  /** El combate acaba: el primero ha perdido PS. */
  const end = (result: number) => {
    g.put(ADDR.parties[0] + 8, mon(1, { hp: 5 }));
    g.w(ADDR.setup + SETUP.result, result);
    frames(1);
    g.runTask(3);
    frames(10);
  };

  test('ganar: la partida sigue con sus seis, con el que luchó al día, y cobra el premio', () => {
    fight();
    end(1);
    expect(duel.outcome()).toEqual({ result: 'won', trainers: [ROQUE], names: ['Roque'], prize: 13 * 4 * 4, levels: [] });
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.bytes(ADDR.party + 8, 236)).toEqual(mon(1, { hp: 5 }));
    expect(g.r(ADDR.profile + 20)).toBe(1000 + 13 * 4 * 4);
    expect(g.log).toEqual(expect.arrayContaining(['syncFree', 'destroyHeap']));
  });

  test('un movimiento nuevo empieza sin los PP extra del que olvida, también donde el juego no los quita', () => {
    fight();
    g.w(BLOCK_ADDR + 0x6b80, 1, 45); // el primero no tenía hueco para Gruñido
    end(1);
    expect(duel.outcome()?.result).toBe('won');
    expect(duel.moves()).toMatchObject([{ pid: 1, move: 45 }]);
    frames(10);
    g.field = { ...g.field, busy: false };
    const done: number[][] = [];
    g.hooks.set('setMon', (a) => done.push([a[0], a[1], g.r(a[2])]));
    g.hooks.set('setMove', (a) => done.push([a[0], a[1], a[2]]));
    duel.learn(1, 45, 2);
    frames(10);
    expect(done).toEqual([
      [ADDR.party + 8, 62 + 2, 0],
      [ADDR.party + 8, 45, 2],
    ]);
  });

  /** El juego deja el primer Pokémon de la partida a medio descifrar: el PID sigue, lo demás no cuadra. Devuelve cómo dejarlo entero. */
  const scramble = () => {
    const whole = g.bytes(ADDR.party + PARTY.mons, PARTY.mon).slice();
    g.put(ADDR.party + PARTY.mons + 8, new Uint8Array(32));
    return () => g.put(ADDR.party + PARTY.mons, whole);
  };
  /** Como `end`, con el combate ganado, un movimiento sin hueco y el primero a medio descifrar al volver al mapa. */
  const endScrambled = () => {
    fight();
    g.w(BLOCK_ADDR + 0x6b80, 1, 45);
    g.w(ADDR.setup + SETUP.result, 1);
    frames(1);
    g.runTask(3);
    return scramble();
  };

  // Comprobado con HeartGold EU: en el mapa, uno del equipo está a medio descifrar en uno de cada dos fotogramas.
  test('un movimiento nuevo se aprende aunque el juego tenga a ese Pokémon a medio descifrar', () => {
    fight();
    g.w(BLOCK_ADDR + 0x6b80, 1, 45);
    end(1);
    frames(10);
    g.field = { ...g.field, busy: false };
    const done: number[][] = [];
    g.hooks.set('setMove', (a) => done.push([a[0], a[1], a[2]]));
    scramble();
    duel.learn(1, 45, 2);
    frames(10);
    expect(done).toEqual([[ADDR.party + PARTY.mons, 45, 2]]);
  });

  test('con uno a medio descifrar al volver, espera a leerlo para preguntar por su movimiento', () => {
    const mend = endScrambled();
    frames(5);
    expect(duel.outcome()).toBeNull();
    mend();
    frames(2);
    expect(duel.outcome()?.result).toBe('won');
    expect(duel.moves()).toMatchObject([{ pid: 1, move: 45 }]);
  });

  test('si no se llega a leer, el combate acaba igual', () => {
    endScrambled();
    frames(80);
    expect(duel.outcome()?.result).toBe('won');
  });

  test('si al volver la ficha no es la suya, vuelve a como estaba y no cobra', () => {
    fight();
    g.hooks.set('copyParty', () => g.put(ADDR.profile, [0x2b, 0x01, 0x2c, 0x01])); // otro nombre
    end(1);
    expect(duel.outcome()).toMatchObject({ result: 'won', prize: 0 });
    expect(g.bytes(ADDR.profile, 4)).not.toEqual(Uint8Array.of(0x2b, 0x01, 0x2c, 0x01));
    expect(g.r(ADDR.profile + 20)).toBe(1000);
  });

  test('perder no cobra, y su guion lo lleva al Centro Pokémon', () => {
    fight();
    end(2);
    expect(duel.outcome()).toMatchObject({ result: 'lost', prize: 0 });
    expect(g.log).not.toContain('jumpTask');
  });

  test('si al volver no son sus Pokémon, vuelve a como estaba', () => {
    fight();
    g.hooks.set('copyParty', () => g.put(ADDR.party + 8, mon(77)));
    end(1);
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(duel.outcome()).toMatchObject({ prize: 0 });
  });

  test('dado por ido el compañero, lo suyo ya no llega al juego', () => {
    fight();
    duel.exchange([{ from: 1, type: 62, data: Uint8Array.of(1) }]);
    g.log.length = 0;
    duel.exchange([{ from: 1, type: 16, data: Uint8Array.of(0x33) }]);
    frames(2);
    expect(g.log).not.toContain('dispatch');
  });

  test('en el combate, la pantalla táctil es la de siempre y no la de la Frontera Batalla, cada vez que se carga', () => {
    // El código del combate se carga con él, en otro sitio cada vez.
    const check = [0xb508, 0xf7cf, 0xfd0b, 0x2180, 0x1c02, 0x420a, 0xd004, 0x0189, 0x4208, 0xd101, 0x2001, 0xbd08, 0x2000, 0xbd08];
    const at = 0x0226ae04;
    check.forEach((h, i) => g.dv.setUint16(at - 0x02000000 + i * 2, h, true));
    fight();
    frames(2);
    expect(g.dv.getUint16(at - 0x02000000, true)).toBe(0xb508); // aún no ha empezado el combate
    const before = g.codeWrites;
    g.w(FAKE_POINTERS.commands, 0x022e0000);
    frames(2);
    expect(g.dv.getUint32(at - 0x02000000, true)).toBe(0x47702000); // movs r0, #0; bx lr
    expect(g.codeWrites).toBe(before + 1);
    frames(5);
    expect(g.codeWrites).toBe(before + 1);
  });

  test('si se carga un estado mientras espera, el reto se olvida y un sí que llegue tarde no toca nada', () => {
    challenged();
    // El estado cargado no tiene el combate retenido: el buzón dice otra cosa y el combate de antes ya no existe.
    g.w(BOX_ADDR + BOX.phase * 4, PHASE.idle);
    g.w(BOX_ADDR + BOX.setup * 4, 0x02300000);
    frames(1);
    expect([duel.phase(), duel.challenge()]).toEqual(['idle', null]);
    duel.fightTogether();
    frames(30);
    expect(duel.phase()).toBe('idle');
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.log).not.toContain('createHeap');
  });

  test('si el juego da por ido al compañero, lo dice', () => {
    fight();
    expect(duel.alone()).toBe(false);
    duel.exchange([{ from: 1, type: 62, data: Uint8Array.of(1) }]);
    expect(duel.alone()).toBe(true);
  });

  test('si se carga un estado de antes del combate, ya no cuenta', () => {
    fight();
    g.w(BOX_ADDR + BOX.phase * 4, PHASE.idle);
    frames(2);
    expect(duel.outcome()?.result).toBe('void');
  });
});

describe('un entrenador solo que agota un lado (#317)', () => {
  const order = (battler: number, what: number, slot = 0) => {
    const data = new Uint8Array(28);
    [data[0], data[1], data[2], data[4], data[16]] = [1, battler, 24, what, slot];
    return { from: 0, type: PACKET.action, data };
  };
  const FOUR = [90, 91, 92, 93].map((pid) => mon(pid, { species: 19 }));
  const teams = () => [g.pids(ADDR.parties[1]), g.pids(ADDR.parties[3])];
  /** El combate está cargado, con los equipos que ha repartido el retado. */
  const loaded = () => {
    g.w(FAKE_POINTERS.commands, 0x022e0000);
    g.w(0x022e0000 + 8, 0x022e1000);
    g.w(0x022e1000 + 0x68, ...ADDR.parties);
    const team = (type: number, at: number) => ({ from: 0, type, data: g.bytes(at, PARTY.mons + PARTY.max * PARTY.mon) });
    duel.exchange([team(31, ADDR.parties[1]), team(32, ADDR.parties[3]), order(1, 4), order(3, 4)]);
  };
  const second = () => duel.exchange([order(3, 26), order(3, 4, 1), order(3, 26)]);
  const start = () => {
    foes = FOUR;
    challenged();
    duel.fightTogether();
    frames(30);
    loaded();
    expect(teams()).toEqual([
      [90, 91],
      [92, 93],
    ]);
  };

  test('el que espera en el otro lado ocupa el sitio de un debilitado del suyo', () => {
    start();
    second();
    expect(teams()).toEqual([
      [90, 92],
      [91, 93],
    ]);
  });

  test('el juego del compañero hace lo mismo con las mismas órdenes', () => {
    duel.join({ trainers: [20], names: ['Pegaso'] });
    frames(30);
    expect(duel.phase()).toBe('fighting');
    g.setParty(ADDR.parties[1], FOUR.slice(0, 2));
    g.setParty(ADDR.parties[3], FOUR.slice(2));
    loaded();
    second();
    expect(teams()).toEqual([
      [90, 92],
      [91, 93],
    ]);
  });

  test('un lado de uno crece, y el otro se queda sin él', () => {
    foes = FOUR.slice(0, 3);
    challenged();
    duel.fightTogether();
    frames(30);
    loaded();
    duel.exchange([order(3, 26)]);
    expect(teams()).toEqual([[90], [92, 91]]);
  });

  test('con un Pokémon a medio descifrar, espera a que se lea', () => {
    start();
    const at = ADDR.parties[1] + PARTY.mons + PARTY.mon;
    const whole = g.bytes(at, PARTY.mon);
    g.put(at + 8, new Uint8Array(32));
    second();
    expect(teams()).toEqual([
      [90, 91],
      [92, 93],
    ]);
    g.put(at, whole);
    frames(1);
    expect(teams()).toEqual([
      [90, 92],
      [91, 93],
    ]);
  });

  test('contra dos entrenadores, cada uno saca solo a los suyos', () => {
    g.challenge(FOUR.slice(0, 2), 2, (s) => {
      g.w(s + SETUP.trainerIds + 12, 20);
      g.setParty(ADDR.parties[3], FOUR.slice(2));
    });
    frames(1);
    duel.fightTogether();
    frames(30);
    loaded();
    second();
    expect(teams()).toEqual([
      [90, 91],
      [92, 93],
    ]);
  });
});

describe('con un acompañante de la historia', () => {
  /** Lance, a tu lado, contra Atenea y un recluta. */
  const LANCE = 675;
  const GRUNT = 499;
  const DRAGONITE = mon(80, { species: 149, level: 40 });
  /** Lo que pone el juego con `MultiBattle`: el acompañante en el hueco 2, con su Dragonite ya fuera de la Ball. */
  const companion = () => {
    g.challenge([FOES[0]], 2, (s) => {
      g.w(s + SETUP.type, COMPANION_TYPE);
      g.w(s + SETUP.trainerIds + 8, LANCE, GRUNT);
      g.setParty(ADDR.parties[2], [DRAGONITE]);
      g.setParty(ADDR.parties[3], [FOES[1]]);
      g.put(s + SETUP.outOfBall!, [0xff, 0xff, 0, 0xff]);
    });
    frames(1);
    expect(duel.phase()).toBe('challenged');
  };
  const companionThere = () => {
    expect(g.r(ADDR.setup + SETUP.type)).toBe(COMPANION_TYPE);
    expect(g.r(ADDR.setup + SETUP.trainerIds + 8)).toBe(LANCE);
    expect(g.bytes(ADDR.setup + SETUP.outOfBall!, 4)).toEqual(Uint8Array.of(0xff, 0xff, 0, 0xff));
    expect(g.pids(ADDR.parties[2])).toEqual([80]);
  };

  test('espera con los dos rivales, sin el acompañante', () => {
    companion();
    expect(duel.challenge()?.trainers).toEqual([ROQUE, GRUNT]);
  });

  test('juntos, el compañero ocupa su sitio: el hueco del acompañante queda vacío', () => {
    companion();
    duel.fightTogether();
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
    expect(g.r(ADDR.setup + SETUP.trainerIds + 8)).toBe(0);
    expect(g.bytes(ADDR.setup + SETUP.outOfBall!, 4)).toEqual(Uint8Array.of(0xff, 0xff, 0xff, 0xff));
    // Un rival a cada lado, sin partir a nadie.
    expect([g.pids(ADDR.parties[0]), g.pids(ADDR.parties[1]), g.pids(ADDR.parties[3])]).toEqual([[1, 2, 3], [90], [91]]);
  });

  test('a solas, el acompañante sigue a tu lado', () => {
    companion();
    duel.fightAlone();
    g.runTask(0);
    expect(g.log.at(-1)).toBe('encounterTask');
    companionThere();
  });

  test('si algo falla antes de empezar, el acompañante vuelve a su sitio', () => {
    g.returns.set('createHeap', 0);
    companion();
    duel.fightTogether();
    frames(30);
    expect(duel.outcome()?.result).toBe('void');
    companionThere();
  });
});

describe('con una parte de la experiencia para el resto del equipo (ADR 0044)', () => {
  const order = (battler: number, what: number, slot = 0) => {
    const data = new Uint8Array(28);
    [data[0], data[1], data[2], data[4], data[16]] = [1, battler, 24, what, slot];
    return { from: 0, type: PACKET.action, data };
  };
  /** Lo que gana cada uno, en el orden en que lo lee el código del juego, y quién se pone detrás de los que luchan. */
  const gains = (percent: number, newRoom?: number) => {
    share = percent;
    challenged();
    duel.fightTogether();
    frames(30);
    g.w(FAKE_POINTERS.commands, 0x022e0000);
    g.w(0x022e0000 + 8, 0x022e1000);
    g.w(0x022e1000 + 0x68, ...ADDR.parties);
    room = newRoom;
    duel.exchange([order(1, 4), order(0, 4), order(1, 26)]);
    const { gains, joins } = buildProgram(unpack(), BLOCK_ADDR, game);
    return { exp: [0, 1, 2, 3, 4, 5].map((i) => g.r(gains + i * 12)), joins: [...g.bytes(joins, 4)] };
  };
  const unpack = () => {
    const found = findBattleCode(new FakeDuelGame().memory.read('main')!);
    if ('missing' in found) throw new Error(found.missing.join());
    return found;
  };
  // El rival es un Rattata de mentira, del nivel 12: lo que da sale de la especie 152 en los datos del test.
  const FOE = [mon(90, { species: 152, level: 14 }), mon(91, { species: 152, level: 14 })];
  beforeEach(() => void (foes = FOE));

  test('un cambio de tope con el combate empezado afecta a todos los huecos', () => {
    expect(gains(50, 48).exp).toEqual([48, 48, 48, 48, 48, 48]);
  });

  test('cobra todo el equipo: los otros dos que luchan y los tres que se quedan fuera', () => {
    expect(gains(50)).toEqual({ exp: [192, 96, 96, 96, 96, 96], joins: [4, 5, 6, 0] });
  });

  test('ni los huevos ni los debilitados', () => {
    g.setParty(ADDR.party, [mon(1), mon(2, { egg: true }), mon(3), mon(4), mon(5, { hp: 0 }), mon(6)]);
    expect(gains(100)).toEqual({ exp: [192, 192, 192, 192, 0, 0], joins: [6, 0, 0, 0] });
  });

  /** El combate acaba ganado, y lo que cuenta el aviso. */
  const told = () => {
    g.w(ADDR.setup + SETUP.result, 1);
    frames(1);
    g.runTask(3);
    frames(10);
    return duel.outcome();
  };

  test('al acabar cuenta lo que ha ganado cada uno de esta partida, también los que cobran desde fuera', () => {
    gains(50);
    expect(told()?.exp).toEqual([192, 96, 96, 96, 96, 96].map((exp, i) => ({ name: `M${i + 1}`, exp })));
  });

  test('al acabar, con un huevo y un debilitado, cada uno con su nombre, y quien sube de nivel lo dice', () => {
    g.setParty(ADDR.party, [mon(1), mon(2, { egg: true }), mon(3), mon(4), mon(5, { hp: 0 }), mon(6)]);
    gains(100);
    // El juego, al repartir, sube de nivel a M3 y a M6: una vez cada uno, y luego ya no les llega para otro.
    const ups = [0, 1, 0, 0, 1, 0];
    g.hooks.set('tryLevelUp', () => g.returns.set('tryLevelUp', ups.shift() ?? 0));
    expect(told()?.exp).toEqual([
      { name: 'M1', exp: 192 },
      { name: 'M3', exp: 192, level: 13 },
      { name: 'M4', exp: 192 },
      { name: 'M6', exp: 192, level: 13 },
    ]);
  });

  test('al acabar no cuenta a quien no ha ganado nada', () => {
    gains(0);
    expect(told()?.exp).toEqual([{ name: 'M1', exp: 192 }]);
  });

  test('apagado, solo el que luchó, y nadie se pone detrás', () => {
    expect(gains(0)).toEqual({ exp: [192, 0, 0, 0, 0, 0], joins: [0, 0, 0, 0] });
  });
});

describe('el compañero', () => {
  const join = () => {
    duel.join({ trainers: [ROQUE], names: ['Roque'] });
    frames(40);
  };

  test.each([
    ['un fondo', 23],
    ['un suelo', 23 << 8],
  ])('con %s que el juego no tiene, se une igual, con el escenario de siempre', (_, scene) => {
    duel.join({ trainers: [ROQUE], names: ['Roque'], scene });
    frames(40);
    expect(duel.phase()).toBe('fighting');
    const setup = box('setup');
    expect([g.r(setup + 0x14c), g.r(setup + 0x150)]).not.toContain(23); // lo deja el juego, y no lo que llegó
  });

  test('se prepara en su mapa y el combate empieza, en el mismo escenario que el del retado', () => {
    duel.join({ trainers: [ROQUE], names: ['Roque'], scene: 7 | (2 << 8) });
    frames(40);
    const setup = box('setup');
    expect([g.r(setup + 0x14c), g.r(setup + 0x150)]).toEqual([7, 2]);
    expect([duel.phase(), box('phase'), g.checkpoints]).toEqual(['fighting', PHASE.fight, 1]);
  });

  test('si el retado se va, vuelve a como estaba antes de unirse', () => {
    join();
    g.w(ADDR.profile + 20, 5);
    duel.partnerGone();
    expect(duel.outcome()?.result).toBe('void');
    expect([duel.phase(), g.r(ADDR.profile + 20)]).toEqual(['idle', 1000]);
  });

  test('tras volver a su punto de retorno no queda nada de la conexión por soltar', () => {
    join();
    duel.partnerGone();
    duel.outcome();
    g.log.length = 0;
    g.field = { ...g.field, busy: false };
    g.w(ADDR.field + 0x10, 0);
    frames(5);
    g.returns.set('createHeap', 0);
    g.challenge(FOES);
    frames(1);
    duel.fightTogether();
    frames(30);
    expect(duel.outcome()?.result).toBe('void');
    expect(g.log).not.toContain('syncFree');
    expect(g.log).not.toContain('destroyHeap');
  });

  test('si algo falla antes de empezar, sigue en su mapa', () => {
    g.returns.set('createHeap', 0);
    join();
    expect([duel.outcome()?.result, duel.phase(), box('phase')]).toEqual(['void', 'idle', PHASE.idle]);
  });

  test('con la entrada y la música del combate del retado: el modo por conexión le pondría las de la Frontera', () => {
    duel.join({ trainers: [ROQUE], names: ['Roque'], intro: { transition: 9, music: 0x45c } });
    frames(40);
    expect(duel.phase()).toBe('fighting');
    expect(g.log).toContain(`newEncounter 9 ${0x45c}`);
    expect(g.log).not.toContain('transition');
    expect(g.log).not.toContain('music');
  });

  test('sin ellas (una app anterior), las pide a su juego', () => {
    join();
    expect(duel.phase()).toBe('fighting');
    expect(g.log).toEqual(expect.arrayContaining(['transition', 'music']));
  });

  test('con una música fuera de rango no se une', () => {
    duel.join({ trainers: [ROQUE], names: ['Roque'], intro: { transition: 9, music: 0x10000 } });
    expect(duel.phase()).toBe('idle');
  });

  test('a un combate con un entrenador que no existe no se une', () => {
    duel.join({ trainers: [5000], names: [] });
    expect(duel.phase()).toBe('idle');
  });
});

describe('el compañero retenido ante el mismo miembro de la Liga (ADR 0057)', () => {
  const MENTO = 245;
  const KOGA = 247;
  /** La marca de «ha ganado la Liga» (`FLAG_GAME_CLEAR`), en las marcas del bloque de la partida. */
  const GAME_CLEAR_AT = ADDR.save + 0xdf4 + 368 * 2 + (2404 >> 3);
  const mento = (trainer = MENTO) => {
    g.challenge(foes, 2, (s) => g.w(s + SETUP.trainerIds + 4, trainer));
    frames(1);
    expect(duel.phase()).toBe('challenged');
  };
  const LEAD = { trainers: [702], names: ['Mento'], seat: 'league-will' };
  const beside = () => {
    mento();
    duel.fightBeside!(LEAD);
    frames(30);
  };
  const end = (result: number) => {
    g.put(ADDR.parties[0] + 8, mon(1, { hp: 5 }));
    g.w(ADDR.setup + SETUP.result, result);
    frames(1);
    g.runTask(3);
    frames(10);
  };

  test('su combate dice ante qué miembro espera, y si la partida ya ha ganado la Liga', () => {
    mento();
    expect(duel.challenge()).toEqual({ trainers: [MENTO], names: ['Roque'], scene: 7 | (2 << 8), seat: 'league-will', intro: INTRO });
    duel.fightAlone();
    g.runTask(0);
    g.put(GAME_CLEAR_AT, [1 << (2404 & 7)]);
    mento(702);
    expect(duel.challenge()).toMatchObject({ trainers: [702], seat: 'league-will', cleared: true });
  });

  test('lo que le queda por delante en la Liga sale del mapa y de las marcas de este intento', () => {
    let map = 302;
    const inLeague = new Duel({ ...g.deps(() => now), mapId: () => map });
    g.put(ADDR.save + 0xdf4 + 368 * 2 + (0xe4 >> 3), [1 << (0xe4 & 7)]); // `FLAG_DEFEATED_WILL`
    expect(inLeague.ahead()).toEqual(['league-koga', 'league-bruno', 'league-karen', 'league-lance']);
    map = 50;
    expect(inLeague.ahead()).toEqual([]);
  });

  test('sin saber en qué mapa está, no le queda nada por delante', () => {
    expect(duel.ahead()).toEqual([]);
  });

  test('su propio combate retenido pasa a ser el lado 1, sin crear otro', () => {
    beside();
    expect([duel.phase(), box('phase'), box('side'), box('scripted'), box('task'), box('setup')]).toEqual([
      'fighting',
      PHASE.fight,
      1,
      1,
      ADDR.task,
      ADDR.setup,
    ]);
    expect([g.pids(ADDR.parties[0]), g.pids(ADDR.parties[1]), g.pids(ADDR.parties[3])]).toEqual([[1, 2, 3], [90], [91]]);
    expect([g.r(ADDR.setup + SETUP.type), g.bytes(ADDR.setup + game.setupLink!.side, 1)[0]]).toEqual([DUO_TYPE, 1]);
    expect(g.log).toEqual(expect.arrayContaining(['allySide', 'createHeap', 'syncInit']));
    expect(g.log).not.toContain('newSetup');
    expect(g.log).not.toContain('newEncounter');
    expect(g.checkpoints).toBe(1);
    // El juego sigue con su tarea, desde el principio: al acabar, el resultado llega a su guion.
    g.log.length = 0;
    g.runTask(0);
    expect(g.log.at(-1)).toBe('encounterTask');
  });

  test('ganar: su partida sigue con sus seis y cobra el premio de su entrenador; el resto lo hace su guion', () => {
    beside();
    end(1);
    expect(duel.outcome()).toEqual({ result: 'won', trainers: [MENTO], names: ['Roque'], prize: 13 * 4 * 4, levels: [] });
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.r(ADDR.profile + 20)).toBe(1000 + 13 * 4 * 4);
    expect(g.log).not.toContain('jumpTask');
  });

  test('perder: no lo llevamos al Centro Pokémon, lo hace su guion', () => {
    beside();
    end(2);
    expect(duel.outcome()).toMatchObject({ result: 'lost', prize: 0 });
    expect(g.log).not.toContain('jumpTask');
  });

  test('ante otro miembro no entra: pelea el suyo a solas', () => {
    mento(KOGA);
    duel.fightBeside!(LEAD);
    frames(5);
    expect([duel.phase(), box('phase'), g.checkpoints]).toEqual(['idle', PHASE.alone, 0]);
  });

  test('si algo falla antes de empezar, pelea a solas su combate como estaba', () => {
    g.returns.set('createHeap', 0);
    beside();
    expect([duel.outcome()?.result, duel.phase(), box('phase')]).toEqual(['void', 'idle', PHASE.alone]);
    expect([g.pids(ADDR.parties[0]), g.pids(ADDR.parties[1]), g.pids(ADDR.parties[3])]).toEqual([[1, 2, 3, 4, 5, 6], [90, 91], []]);
    expect(g.r(ADDR.setup + SETUP.type)).toBe(TYPE.trainer);
  });

  test('si el que decide se va mientras se prepara, pelea a solas su combate como estaba', () => {
    mento();
    duel.fightBeside!(LEAD);
    frames(3);
    duel.cancel();
    frames(10);
    expect([duel.phase(), box('phase'), box('active')]).toEqual(['idle', PHASE.alone, 0]);
    expect([g.pids(ADDR.parties[0]), g.pids(ADDR.parties[1])]).toEqual([
      [1, 2, 3, 4, 5, 6],
      [90, 91],
    ]);
  });

  test('si el que decide se va a mitad del combate, vuelve a estar retenido ante el miembro y pelea a solas', () => {
    beside();
    g.w(ADDR.profile + 20, 5);
    duel.partnerGone();
    expect(duel.outcome()?.result).toBe('void');
    expect([duel.phase(), box('phase'), g.r(ADDR.profile + 20)]).toEqual(['idle', PHASE.alone, 1000]);
    expect(g.pids(ADDR.parties[0])).toEqual([1, 2, 3, 4, 5, 6]);
    g.log.length = 0;
    g.runTask(0);
    expect(g.log.at(-1)).toBe('encounterTask');
  });

  test('el siguiente compañero que se une desde el mapa no tiene guion', () => {
    beside();
    end(1);
    duel.outcome();
    g.field = { ...g.field, busy: false };
    g.w(ADDR.field + 0x10, 0);
    frames(5);
    duel.join({ trainers: [ROQUE], names: ['Roque'] });
    frames(40);
    expect([duel.phase(), box('scripted')]).toEqual(['fighting', 0]);
  });
});

test('recupera un estado con salvajes anterior a las tres huellas de dificultad', async () => {
  const old = g.bytes(BLOCK_ADDR, BOX_AT);
  old.copyWithin(FOUND.wild - 24, FOUND.wild - 12);
  g.put(BLOCK_ADDR, old);
  duel = new Duel(g.deps(() => now));
  duel.expect(true, true);
  await new Promise((r) => setTimeout(r, 0));
  frames(5);
  expect(duel.available()).toBe(true);
  expect(box('armedWild')).toBe(1);
});

test('si se carga un estado con el código de otra versión de la app, se cambia por el de esta', () => {
  // El código de antes también tiene la marca y sigue vivo: sus latidos avanzan. Solo se nota en lo que hace.
  const mine = g.bytes(BLOCK_ADDR, BOX_AT);
  const old = mine.slice();
  old.fill(0, 4, 0x10); // la versión publicada no dejaba nada detrás de la marca
  old[0x400] ^= 0xff; // en `settle`, que aquí no se ejecuta
  g.put(BLOCK_ADDR, old);
  const writes = g.codeWrites;
  frames(5);
  expect(g.bytes(BLOCK_ADDR, BOX_AT)).toEqual(mine);
  expect(g.codeWrites).toBe(writes + 1);
  challenged();
});

test('en otro combate está ocupado: no se le pregunta, pero puede, en cuanto acaba', () => {
  g.w(ADDR.field + 0x10, ADDR.task);
  g.w(ADDR.task + 4, g.fn.battleTask | 1);
  expect([duel.phase(), duel.available()]).toEqual(['busy', true]);
  g.w(ADDR.field + 0x10, 0);
  expect(duel.phase()).toBe('idle');
});

test('iguala solo al que queda por debajo del menor de los dos máximos', () => {
  challenged();
  duel.fightTogether({ difficulty: 'Normal', bosses: null, trainers: 1 }, 12);
  frames(50);
  expect(g.log.filter((x) => x === 'calcStats')).toHaveLength(1);
  expect(g.log.filter((x) => x === 'initMoves')).toHaveLength(1);
  expect(box('phase')).toBe(PHASE.fight);
});

test('si falla la conexión tras igualar, recupera los dos equipos', () => {
  challenged();
  g.returns.set('createHeap', 0);
  duel.fightTogether({ difficulty: 'Normal', bosses: null, trainers: 50 }, 100);
  frames(60);
  expect(g.log.filter((x) => x === 'calcStats')).toHaveLength(2);
  expect(g.pids(ADDR.parties[1])).toEqual([90, 91]);
  expect(g.pids(ADDR.parties[3])).toEqual([]);
});

test('contra dos entrenadores solo crece el jefe y se conservan sus movimientos propios', () => {
  g.challenge(FOES);
  g.w(ADDR.setup + SETUP.trainerIds + 4, 20);
  g.w(ADDR.setup + SETUP.trainerIds + 12, ROQUE);
  g.put(ADDR.setup + SETUP.trainers + TRAINER_SIZE, [1]);
  g.setParty(ADDR.parties[3], [mon(95, { level: 2 })]);
  frames(1);
  duel.fightTogether({ difficulty: 'Harder', bosses: 2, trainers: null }, 30);
  frames(100);
  expect(box('phase')).toBe(PHASE.fight);
  expect(g.pids(ADDR.parties[1])).toHaveLength(3);
  expect(g.pids(ADDR.parties[3])).toEqual([95]);
  expect(g.log.filter((x) => x === 'calcStats')).toHaveLength(3);
  expect(g.log.filter((x) => x === 'initMoves')).toHaveLength(1);
});

test('si faltan evoluciones en la ROM se detecta antes de retener el combate', async () => {
  const game = new FakeDuelGame();
  const unsupported = new Duel({ ...game.deps(() => now), previous: async () => null });
  unsupported.expect(true);
  await new Promise((r) => setTimeout(r, 0));
  expect(unsupported.available()).not.toBe(true);
});

describe('dos salvajes (ADR 0050)', () => {
  const RATTATA = 19;
  const PIDGEY = 16;
  /** La tabla del mapa: de día, Rattata en los dos primeros huecos y Pidgey en el resto, todos del nivel 3. */
  const table = () => {
    g.put(ENCOUNTER_TABLE + ENCOUNTERS.levels, new Array(12).fill(3));
    for (let i = 0; i < 12; i++) g.dv.setUint16(ENCOUNTER_TABLE + ENCOUNTERS.day + i * 2 - 0x02000000, i < 2 ? RATTATA : PIDGEY, true);
  };
  const near = () => {
    duel = new Duel({ ...g.deps(() => now), random: () => 0.5 });
    duel.expect(true, true);
    table();
  };
  const met = (first = mon(80, { species: RATTATA, level: 3 })) => {
    g.wildEncounter(first);
    frames(1);
  };
  const together = () => {
    met();
    duel.fightTogether();
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
  };

  beforeEach(async () => {
    near();
    await new Promise((r) => setTimeout(r, 0));
    frames(3);
  });

  test('la marca de acompañante desarma ambos encuentros solo mientras esté puesta', async () => {
    const partnerFlag = 19;
    duel = new Duel({ ...g.deps(() => now), program: { ...game, partnerFlag } });
    duel.expect(true, true);
    await new Promise((r) => setTimeout(r, 0));
    const at = ADDR.save + 0xdf4 + 368 * 2 + (partnerFlag >> 3);
    const armed = (byte: number) => {
      g.put(at, [byte]);
      frames(3);
      return [box('armed'), box('armedWild')];
    };
    expect(armed(0)).toEqual([1, 1]);
    expect(armed(1 << (partnerFlag & 7))).toEqual([0, 0]);
    expect(armed(0)).toEqual([1, 1]);
  });

  test('con la pareja cerca, un encuentro de andar espera, con el segundo salvaje ya elegido de la tabla del mapa', () => {
    expect(box('armedWild')).toBe(1);
    met();
    expect(duel.phase()).toBe('challenged');
    expect(duel.challenge()).toEqual({ trainers: [], names: [], scene: 3 | (1 << 8), wild: { species: [RATTATA, PIDGEY], transition: 5, music: 6 } });
  });

  test('anulado (la pareja ya tiene el suyo): se suelta entero, sin combate', () => {
    met();
    duel.drop!();
    expect(duel.phase()).toBe('idle');
    g.log.length = 0;
    expect(g.runWild(0)).toBe(1);
    expect(g.log).toEqual(['freeEncounter']);
  });

  test('sin la pareja cerca, los encuentros de andar no esperan', () => {
    duel.expect(true, false);
    frames(1);
    expect(box('armedWild')).toBe(0);
    met();
    expect(duel.phase()).not.toBe('challenged');
  });

  test('si el primero no está en la tabla, sigue a solas sin preguntar', () => {
    met(mon(80, { species: 150, level: 70 }));
    expect([duel.phase(), duel.challenge(), box('phase')]).toEqual(['idle', null, PHASE.alone]);
  });

  test('juntos: el juego crea el segundo salvaje en el otro lado, y son dos conectados contra dos salvajes', () => {
    together();
    expect(g.log).toContain(`createMon ${PIDGEY} 3`);
    expect([g.pids(ADDR.parties[0]), g.pids(ADDR.parties[1]), g.pids(ADDR.parties[3])]).toEqual([[1, 2, 3], [80], [200]]);
    expect(g.r(ADDR.setup + SETUP.type)).toBe(DUO_TYPE & ~TYPE.trainer);
    expect(g.log).not.toContain('loadTrainers');
  });

  test.each([
    ['capturar', 4],
    ['huir', 5],
  ])('acabar al %s cuenta como ganar, sin premio', (_what, result) => {
    together();
    g.put(ADDR.parties[0] + PARTY.mons, mon(1, { hp: 5 }));
    g.w(ADDR.setup + SETUP.result, result);
    frames(1);
    g.runWild(3);
    frames(10);
    expect(duel.outcome()).toEqual({ result: 'won', trainers: [], names: [], prize: 0, levels: [] });
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.r(ADDR.profile + 20)).toBe(1000);
  });

  test('el compañero se une sin cargar entrenadores, con la entrada y la música del otro juego', () => {
    duel.join({ trainers: [], names: [], wild: { species: [RATTATA, PIDGEY], transition: 5, music: 6 } });
    frames(40);
    expect(duel.phase()).toBe('fighting');
    expect(g.log).not.toContain('loadTrainers');
    expect(g.log).not.toContain('transition');
    expect(g.r(box('setup') + SETUP.type)).toBe(DUO_TYPE & ~TYPE.trainer);
  });

  test('puede unirse ya a unos salvajes solo con el mapa libre, sin combate y con el código puesto', () => {
    g.field = { ...g.field, busy: false };
    expect(duel.wildReady()).toBe(true);
    g.field = { ...g.field, busy: true };
    expect(duel.wildReady()).toBe(false);
    g.field = { ...g.field, busy: false };
    g.saveGone = true;
    expect(duel.wildReady()).toBe(false);
  });

  describe('capturar', () => {
    const SITES = findCatchSites(fakeBattleOverlay())!;
    /** El juego carga el código de combate en su sitio, y el combate empieza. */
    const loaded = () => {
      const overlay = fakeBattleOverlay();
      g.put(overlay.base, overlay.code);
      g.w(FAKE_POINTERS.commands, 0x022e0000);
      frames(2);
    };
    const half = (address: number) => g.dv.getUint16(address - 0x02000000, true);

    test('el retado, en cuanto se carga el combate, deja abrir la mochila y capturar', () => {
      together();
      loaded();
      expect(half(SITES.bagBlock)).toBe(0xe01d);
      expect(half(SITES.caught) >> 11).toBe(0b11110);
      const ov = BLOCK_ADDR + CATCH_DATA.ov;
      expect([OV.targetMenu, OV.randomTarget, OV.freeTail, OV.exit, OV.deleteBall, OV.memoInBattle].map((i) => g.r(ov + i * 4))).toEqual([
        SITES.targetMenu | 1,
        SITES.randomTarget | 1,
        SITES.freeTail | 1,
        SITES.exit | 1,
        SITES.deleteBall | 1,
        SITES.memoInBattle | 1,
      ]);
      expect([OV.act, OV.pickTarget].map((i) => g.r(ov + i * 4))).toEqual([13, 6]);
      expect(g.r(BLOCK_ADDR + CATCH_DATA.throws)).toBe(0);
    });

    /** El combate en marcha, con sus cuatro equipos. */
    const running = () => {
      g.w(0x022e0000 + 8, 0x022e1000);
      g.w(0x022e1000 + 0x34, 0x022e2000, 0x022e2100);
      g.w(0x022e1000 + 0x68, ...ADDR.parties);
    };
    /** El código del retado apunta un capturado: quién lo lanzó (0, él; 2, el compañero) y el Pokémon. */
    const listed = (thrower: number, caught: Uint8Array) => {
      const at = BLOCK_ADDR + CATCH_DATA.catches;
      const n = g.r(at);
      g.w(at, n + 1);
      g.put(at + 4 + n * CATCH.size, [thrower, 4, 0, 0]);
      g.put(at + 4 + n * CATCH.size + CATCH.mon, caught);
    };
    /** Acaba el combate, y vuelven al mapa. */
    const back = () => {
      g.field = { ...g.field, busy: false };
      g.w(ADDR.field + 0x10, 0);
      frames(80);
    };
    const PIDGEY_MON = mon(301, { species: PIDGEY, level: 3 });

    test('lo que captura el compañero le llega en cuanto lo captura, en orden con el combate', () => {
      together();
      loaded();
      running();
      listed(2, PIDGEY_MON);
      expect(duel.exchange([])).toContainEqual({ from: 0, type: PACKET.caught, data: PIDGEY_MON });
      expect(duel.exchange([])).not.toContainEqual(expect.objectContaining({ type: PACKET.caught }));
    });

    test('al acabar, el retado mete lo suyo en su partida, y apunta en la Pokédex los dos vistos y lo capturado', () => {
      together();
      loaded();
      running();
      frames(1);
      listed(0, mon(300, { species: RATTATA, level: 3 }));
      g.w(ADDR.setup + SETUP.result, 4);
      frames(1);
      g.runWild(3);
      back();
      // Con el equipo lleno (seis), a la caja con sitio.
      expect(g.log.filter((l) => l.startsWith('placeInBox'))).toEqual(['placeInBox 300']);
      expect(g.log.filter((l) => /^(seen|caught)Flag/.test(l)).sort()).toEqual(['caughtFlag 300', 'seenFlag 300', 'seenFlag 80', 'seenFlag 200'].sort());
      expect(g.log.some((l) => l.startsWith('memo'))).toBe(false);
      expect(duel.outcome()?.caught).toEqual(['M300']);
    });

    test('el compañero mete lo suyo en su equipo, con sus datos de entrenador', () => {
      g.setParty(
        ADDR.party,
        [1, 2, 3, 4].map((pid) => mon(pid)),
      );
      duel.join({ trainers: [], names: [], wild: { species: [RATTATA, PIDGEY], transition: 5, music: 6 } });
      frames(40);
      g.w(FAKE_POINTERS.commands, 0x022e0000);
      running();
      frames(1);
      duel.exchange([{ from: 0, type: PACKET.caught, data: PIDGEY_MON }]);
      g.w(BOX_ADDR + BOX.result * 4, 4);
      g.w(BOX_ADDR + BOX.phase * 4, PHASE.done);
      back();
      expect(g.log).toContain('memo 301');
      expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 301]);
      expect(g.log).toContain('caughtFlag 301');
    });

    describe('el resultado, que el juego solo le dice al compañero si pierde', () => {
      const CLOSE = { from: 0, type: PACKET.close, data: new Uint8Array() };
      const RESULT = 0x022e1000 + 0x2420;
      const start = (side: 0 | 1) => {
        if (side === 0) together();
        else {
          duel.join({ trainers: [], names: [], wild: { species: [RATTATA, PIDGEY], transition: 5, music: 6 } });
          frames(40);
        }
        g.w(FAKE_POINTERS.commands, 0x022e0000);
        running();
        g.w(RESULT, 0x100); // es un byte: el siguiente es de otra cosa, y en el juego vale 1
      };

      test('al acabar sin perder, ha ganado: sin resultado, su juego no reparte la experiencia ni mira si evolucionan', () => {
        start(1);
        frames(1);
        expect(g.r(RESULT)).toBe(0x100);
        duel.exchange([CLOSE]);
        expect(g.r(RESULT)).toBe(0x101);
      });

      test('si ha perdido, se queda como está', () => {
        start(1);
        g.w(RESULT, 0x102);
        duel.exchange([CLOSE]);
        expect(g.r(RESULT)).toBe(0x102);
      });

      test('el retado tiene el suyo: no se toca', () => {
        start(0);
        duel.exchange([CLOSE]);
        expect(g.r(RESULT)).toBe(0x100);
      });
    });

    /** El código del retado apunta una Ball lanzada: el objeto, quién (0 o 2) y si se ha devuelto. */
    const thrown = (item: number, thrower: number, back = false) => {
      const at = BLOCK_ADDR + CATCH_DATA.throws;
      const n = g.r(at);
      g.w(at, n + 1);
      g.w(at + 4 + n * 4, item | (thrower << CATCH.sideShift) | ((back ? 1 : 0) << CATCH.returnedShift));
    };
    const pocket = (address: number) => {
      const dv = new DataView(g.bytes(address, BALL_SLOTS * 4).buffer);
      return Array.from({ length: BALL_SLOTS }, (_, i) => [dv.getUint16(i * 4, true), dv.getUint16(i * 4 + 2, true)]).filter(([item]) => item);
    };
    const POKE_BALL = 4;
    const GREAT_BALL = 3;

    test('al compañero le llegan las Balls que lanza, y las que se le devuelven', () => {
      together();
      loaded();
      running();
      thrown(POKE_BALL, 2);
      thrown(POKE_BALL, 0);
      const first = duel.exchange([]).filter((p) => p.type >= 0xf0);
      expect(first).toEqual([{ from: 0, type: PACKET.ball, data: Uint8Array.of(POKE_BALL, 0) }]);
      g.w(BLOCK_ADDR + CATCH_DATA.throws + 4, POKE_BALL | (2 << CATCH.sideShift) | (1 << CATCH.returnedShift));
      expect(duel.exchange([]).filter((p) => p.type >= 0xf0)).toEqual([{ from: 0, type: PACKET.ballBack, data: Uint8Array.of(POKE_BALL, 0) }]);
      expect(duel.exchange([]).filter((p) => p.type >= 0xf0)).toEqual([]);
    });

    test('al acabar, el retado recupera las Balls del compañero y las suyas devueltas', () => {
      g.put(ADDR.save + BAG.balls, [POKE_BALL, 0, 5, 0, GREAT_BALL, 0, 2, 0]);
      together();
      loaded();
      running();
      thrown(POKE_BALL, 2);
      thrown(GREAT_BALL, 0, true);
      thrown(POKE_BALL, 0);
      g.w(ADDR.setup + SETUP.result, 5);
      frames(1);
      g.runWild(3);
      back();
      // El juego de mentira no quita nada: queda lo de antes más lo devuelto.
      expect(pocket(ADDR.save + BAG.balls)).toEqual([
        [POKE_BALL, 6],
        [GREAT_BALL, 3],
      ]);
    });

    test('una Ball del compañero que el retado no tiene no se le devuelve: su juego no se la quitó', () => {
      g.put(ADDR.save + BAG.balls, [POKE_BALL, 0, 5, 0]);
      together();
      loaded();
      running();
      thrown(GREAT_BALL, 2);
      g.w(ADDR.setup + SETUP.result, 5);
      frames(1);
      g.runWild(3);
      back();
      expect(pocket(ADDR.save + BAG.balls)).toEqual([[POKE_BALL, 5]]);
    });

    test('el compañero se queda con su mochila del combate, menos las Balls que lanzó y no se le devolvieron', () => {
      const copy = 0x022bc000;
      const used = new Uint8Array(BAG.size);
      used.set([17, 0, 2, 0]); // una Poción menos: le quedan dos
      used.set([POKE_BALL, 0, 5, 0], BAG.balls - BAG.at);
      g.put(copy, used);
      duel.join({ trainers: [], names: [], wild: { species: [RATTATA, PIDGEY], transition: 5, music: 6 } });
      frames(40);
      g.w(box('setup') + 0x108, copy);
      duel.exchange([
        { from: 0, type: PACKET.ball, data: Uint8Array.of(POKE_BALL, 0) },
        { from: 0, type: PACKET.ball, data: Uint8Array.of(POKE_BALL, 0) },
        { from: 0, type: PACKET.ballBack, data: Uint8Array.of(POKE_BALL, 0) },
      ]);
      g.w(BOX_ADDR + BOX.result * 4, 5);
      g.w(BOX_ADDR + BOX.phase * 4, PHASE.done);
      back();
      expect(g.bytes(ADDR.save + BAG.at, 4)).toEqual(Uint8Array.of(17, 0, 2, 0));
      expect(pocket(ADDR.save + BAG.balls)).toEqual([[POKE_BALL, 4]]);
    });

    test.each(['retado', 'compañero'])('siendo el %s, al abrir la mochila mira si hay sitio en el equipo de la partida', (who) => {
      if (who === 'retado') together();
      else {
        duel.join({ trainers: [], names: [], wild: { species: [RATTATA, PIDGEY], transition: 5, music: 6 } });
        frames(40);
      }
      const bag = fakeBagOverlay();
      g.put(bag.base, bag.code); // la mochila se carga al abrirla
      frames(2);
      const [high, low] = [half(ROOM_AT), half(ROOM_AT + 2)];
      const offset = ((high & 0x7ff) << 12) | ((low & 0x7ff) << 1);
      expect(ROOM_AT + 4 + (offset & 0x400000 ? offset - 0x800000 : offset)).toBe(
        buildProgram(findBattleCode(new FakeDuelGame().memory.read('main')!) as never, BLOCK_ADDR, game).catchCount & ~1,
      );
    });

    test('contra entrenadores no se toca', () => {
      g.challenge(FOES);
      frames(1);
      duel.fightTogether();
      frames(30);
      loaded();
      expect(half(SITES.bagBlock)).toBe(0xd01d);
    });
  });

  test.each([
    ['el código de combate', 'battleCode'],
    ['el de la mochila', 'bagCode'],
  ] as const)('sin %s no puede capturar, y no se une a unos salvajes', async (_what, missing) => {
    duel = new Duel({ ...g.deps(() => now), [missing]: async () => null });
    duel.expect(true, true);
    await new Promise((r) => setTimeout(r, 0));
    g.field = { ...g.field, busy: false };
    frames(5);
    expect(duel.wildReady()).toBe(false);
    // Ni retiene los suyos: en su combate nadie podría capturar.
    expect(box('armedWild')).toBe(0);
  });

  test('con un Repelente activo no puede unirse a unos salvajes', () => {
    g.field = { ...g.field, busy: false };
    frames(5);
    expect(duel.wildReady()).toBe(true);
    g.put(ROAMERS + 0x65, [100]);
    expect(duel.wildReady()).toBe(false);
  });

  test('con el repelente constante para todos no puede unirse a unos salvajes', async () => {
    let none = false;
    duel = new Duel({ ...g.deps(() => now), noWild: () => none });
    duel.expect(true, true);
    await new Promise((r) => setTimeout(r, 0));
    g.field = { ...g.field, busy: false };
    frames(20);
    expect(duel.wildReady()).toBe(true);
    none = true;
    expect(duel.wildReady()).toBe(false);
  });

  test('a unos salvajes que no existen no se une', () => {
    duel.join({ trainers: [], names: [], wild: { species: [0, 5000], transition: 5, music: 6 } });
    expect(duel.phase()).toBe('idle');
  });
});

describe('a solas, con la dificultad (#119)', () => {
  const FALKNER = 20;
  const boss = () => {
    g.challenge(FOES, 2, (s) => g.w(s + SETUP.trainerIds + 4, FALKNER));
    frames(1);
    expect(duel.phase()).toBe('challenged');
  };
  const solo = async (settings: DuoSettings | null) => {
    duel.expect(false);
    duel.soloSettings(settings);
    await new Promise((r) => setTimeout(r, 0));
    frames(2);
  };

  test('sin pareja ni ajustes a solas, los combates no esperan', async () => {
    await solo(null);
    expect(box('armed')).toBe(0);
  });

  test('con Normal y los niveles del juego tampoco', async () => {
    await solo({ difficulty: 'Normal', bosses: null, trainers: null });
    expect(box('armed')).toBe(0);
  });

  test('sin pareja y en Hard, el jefe espera y a solas trae sus Pokémon de más', async () => {
    await solo({ difficulty: 'Hard', bosses: null, trainers: null });
    expect(box('armed')).toBe(1);
    boss();
    duel.fightAlone();
    frames(30);
    expect(g.pids(ADDR.parties[1])).toEqual([90, 91, 99, 99]);
    expect(box('phase')).toBe(PHASE.alone);
    g.runTask(0);
    expect([duel.phase(), g.log.at(-1), duel.outcome()]).toEqual(['idle', 'encounterTask', null]);
  });

  test('iguala al más alto del equipo más el desfase', async () => {
    await solo({ difficulty: 'Normal', bosses: null, trainers: 1 });
    challenged();
    duel.fightAlone();
    frames(30);
    // Los dos del rival (12 y 13) suben a 14: el equipo es de nivel 13.
    expect(g.log.filter((x) => x === 'calcStats')).toHaveLength(2);
    expect(box('phase')).toBe(PHASE.alone);
  });

  test('con pareja, si el combate acaba a solas también se aplican', () => {
    duel.soloSettings({ difficulty: 'Harder', bosses: null, trainers: null });
    boss();
    duel.fightAlone();
    frames(30);
    expect(g.pids(ADDR.parties[1])).toEqual([90, 91, 99, 99]);
  });

  test('si algo falla, su combate queda como estaba y sigue como en el juego', async () => {
    g.returns.set('createTrainerMon', 0);
    await solo({ difficulty: 'Hard', bosses: null, trainers: null });
    boss();
    duel.fightAlone();
    frames(30);
    expect(g.pids(ADDR.parties[1])).toEqual([90, 91]);
    expect([box('phase'), duel.phase(), duel.outcome()]).toEqual([PHASE.alone, 'idle', null]);
  });

  test('si el combate desaparece a medias (se carga un estado), no vuelve a llamar al juego ni toca los equipos', async () => {
    await solo({ difficulty: 'Harder', bosses: 5, trainers: 5 });
    boss();
    duel.fightAlone();
    frames(2);
    const calls = g.log.length;
    g.w(BOX_ADDR + BOX.phase * 4, PHASE.idle);
    const foes = g.bytes(ADDR.parties[1], PARTY.mons + PARTY.max * PARTY.mon);
    frames(30);
    expect(g.log.slice(calls).filter((x) => ['createTrainerMon', 'setMon', 'calcStats', 'setMove', 'initMoves'].includes(x))).toEqual([]);
    expect(g.bytes(ADDR.parties[1], PARTY.mons + PARTY.max * PARTY.mon)).toEqual(foes);
    expect(duel.phase()).toBe('idle');
  });

  test('con un acompañante de la historia, el combate del juego', async () => {
    await solo({ difficulty: 'Harder', bosses: 5, trainers: 5 });
    g.challenge([FOES[0]], 2, (s) => {
      g.w(s + SETUP.type, COMPANION_TYPE);
      g.w(s + SETUP.trainerIds + 4, FALKNER);
      g.w(s + SETUP.trainerIds + 8, 675, 499);
      g.setParty(ADDR.parties[3], [FOES[1]]);
    });
    frames(1);
    duel.fightAlone();
    frames(30);
    expect([g.pids(ADDR.parties[1]), g.log.filter((x) => x === 'calcStats')]).toEqual([[90], []]);
    expect(box('phase')).toBe(PHASE.alone);
  });
});

describe('en Diamante, con sus números (#274)', () => {
  const dp = dataFor('diamond');
  if (!hasDuo(dp)) throw new Error('faltan datos');
  const program: DuoProgram = dp;
  const TAIL = Array.from({ length: 64 }, () => 0xa5);
  beforeEach(async () => {
    g = new FakeDuelGame(program);
    duel = new Duel(g.deps(() => now));
    duel.expect(true);
    await new Promise((r) => setTimeout(r, 0));
    frames(3);
  });

  test('encuentra sus funciones y retiene el combate', () => {
    expect(duel.available()).toBe(true);
    g.challenge(FOES);
    frames(1);
    expect(duel.challenge()).toMatchObject({ trainers: [ROQUE], names: ['Roque'], scene: 7 | (2 << 8) });
  });

  test('el combate es más corto que en Platino: no se escribe en qué hueco va cada uno, que caería fuera', () => {
    // La clase 31 vale 30, como en Platino.
    g.challenge(FOES, 31);
    g.put(ADDR.setup + program.setupSize, TAIL);
    frames(1);
    duel.fightTogether();
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
    expect(g.r(ADDR.setup + program.setup.type)).toBe(DUO_TYPE);
    expect([...g.bytes(ADDR.setup + program.setupSize, TAIL.length)]).toEqual(TAIL);
    g.w(ADDR.setup + program.setup.result, 1);
    frames(1);
    g.runTask(3);
    frames(10);
    expect(duel.outcome()).toMatchObject({ result: 'won', prize: 13 * 4 * 30 });
  });

  test('el combate del compañero lleva su Pokérreloj, como en Platino', () => {
    duel.join({ trainers: [20], names: ['Roque'] });
    frames(30);
    // El sitio, en el bloque 5 de su partida: 4960.
    expect(g.r(box('setup') + 296)).toBe(ADDR.profile - program.profile.at + 4960);
  });

  test('el compañero entra en el suyo, con el escenario del retado', () => {
    duel.join({ trainers: [20], names: ['Roque'], scene: 7 | (2 << 8) });
    frames(30);
    expect([box('phase'), box('side')]).toEqual([PHASE.fight, 1]);
    expect([g.r(box('setup') + program.setup.scene), g.r(box('setup') + program.setup.scene + 4)]).toEqual([7, 2]);
  });

  test.each([
    [0, 1],
    [2, 2],
  ])('su guion de victoria no le dice nada al compañero: con un %i al cerrar, el resultado es %i', (told, expected) => {
    duel.join({ trainers: [20], names: ['Roque'], scene: 7 | (2 << 8) });
    frames(30);
    g.w(FAKE_POINTERS.commands, 0x022e0000);
    g.w(0x022e0000 + 8, 0x022e1000);
    const result = 0x022e1000 + 0x241c;
    g.w(result, 0x100 | told); // es un byte: el siguiente es de otra cosa
    duel.exchange([{ from: 0, type: PACKET.close, data: new Uint8Array() }]);
    expect(g.r(result)).toBe(0x100 | expected);
  });
});

describe('en Platino, con sus números (#223)', () => {
  const pt = dataFor('platinum');
  if (!hasDuo(pt)) throw new Error('faltan datos');
  const program: DuoProgram = pt;
  const PARTNER = 2401;
  /** La marca, en el bloque de la partida de Platino. */
  const flag = (id: number, on: boolean) => {
    const at = ADDR.profile - program.profile.at + program.varsFlags.at + program.varsFlags.vars * 2 + (id >> 3);
    g.put(at, [on ? 1 << (id & 7) : 0]);
  };
  beforeEach(async () => {
    g = new FakeDuelGame(program);
    duel = new Duel(g.deps(() => now));
    duel.expect(true, true);
    await new Promise((r) => setTimeout(r, 0));
    frames(3);
  });
  const againstTrainer = (trainer: number, trainerClass = 2) => {
    g.challenge(FOES, trainerClass, (s) => g.w(s + program.setup.trainerIds + 4, trainer));
    frames(1);
  };

  test('el retado: escenario, tipo y premio de Platino, y nada escrito fuera del combate', () => {
    // La clase 31 vale 30 en Platino y 8 en HG/SS.
    againstTrainer(20, 31);
    expect(duel.challenge()).toMatchObject({ trainers: [20], names: ['Roque'], scene: 7 | (2 << 8) });
    const after = ADDR.setup + program.setupSize;
    g.put(
      after,
      Array.from({ length: 16 }, () => 0xa5),
    );
    duel.fightTogether();
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
    expect(g.r(ADDR.setup + program.setup.type)).toBe(DUO_TYPE);
    expect([...g.bytes(after, 16)]).toEqual(Array.from({ length: 16 }, () => 0xa5));
    g.w(ADDR.setup + program.setup.result, 1);
    frames(1);
    g.runTask(3);
    frames(10);
    expect(duel.outcome()).toMatchObject({ result: 'won', prize: 13 * 4 * 30 });
    expect(g.r(ADDR.profile + program.profile.money)).toBe(1000 + 13 * 4 * 30);
  });

  test('el combate del compañero lleva su Pokérreloj: sin él, el juego se cuelga al apuntar una evolución', () => {
    duel.join({ trainers: [20], names: ['Roque'] });
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
    expect(g.r(box('setup') + program.poketch!.setup)).toBe(ADDR.profile - program.profile.at + program.poketch!.save);
  });

  describe('los salvajes en pareja (#226)', () => {
    const [STARLY, SHINX] = [396, 403];
    const CHAIN = 0x022bb000;
    const wildProgram = pt as WildDuoProgram;
    beforeEach(async () => {
      g.put(ENCOUNTER_TABLE, new Uint8Array(SINNOH.size));
      g.w(ENCOUNTER_TABLE, 30);
      for (let i = 0; i < 12; i++) g.w(ENCOUNTER_TABLE + 4 + i * 8, 4, i ? SHINX : STARLY);
      // Lo que cambia a otras horas, igual que la lista.
      for (const [at, species] of [
        [SINNOH.day, SHINX],
        [SINNOH.night, SHINX],
      ])
        g.w(ENCOUNTER_TABLE + at, species, species);
      g.w(ADDR.field + 0x94, CHAIN);
      g.field = { ...g.field, busy: false };
      duel = new Duel({ ...g.deps(() => now), random: () => 0.5 });
      duel.expect(true, true);
      await new Promise((r) => setTimeout(r, 0));
      frames(5);
    });
    const met = (type = 0) => {
      g.wildEncounter(mon(80, { species: STARLY, level: 4 }), type);
      frames(1);
    };

    test('el encuentro de andar espera, con el segundo de la tabla de Sinnoh, y son dos contra dos', () => {
      expect(duel.wildReady()).toBe(true);
      met();
      expect(duel.challenge()?.wild?.species).toEqual([STARLY, SHINX]);
      duel.fightTogether();
      frames(30);
      expect(box('phase')).toBe(PHASE.fight);
      expect(g.log).toContain(`createMon ${SHINX} 4`);
    });

    test('con el Pokéradar en marcha no se retiene ninguno ni se une a los de la pareja', () => {
      g.w(CHAIN + 0x10, 1);
      frames(1);
      expect([box('armedWild'), duel.wildReady()]).toEqual([0, false]);
      met();
      expect(duel.phase()).not.toBe('challenged');
      g.w(CHAIN + 0x10, 0);
    });

    test('un salvaje fuera de las matas tampoco: el juego borra la cadena un fotograma antes de empezar el combate', () => {
      g.w(CHAIN + 0x10, 1);
      frames(1);
      g.w(CHAIN + 0x10, 0);
      // Crear el salvaje puede cruzar un fotograma: ya no hay cadena y aún no hay combate.
      frames(1);
      expect(box('armedWild')).toBe(0);
      g.field = { ...g.field, busy: true };
      frames(60);
      expect(box('armedWild')).toBe(0);
      g.field = { ...g.field, busy: false };
      frames(30);
      expect(box('armedWild')).toBe(1);
    });

    test('al acabar la cadena, vuelven a esperar', () => {
      g.w(CHAIN + 0x10, 1);
      frames(1);
      g.w(CHAIN + 0x10, 0);
      frames(30);
      expect([box('armedWild'), duel.wildReady()]).toEqual([1, true]);
    });

    test.each([
      ['un errante', 0x100],
      ['el Gran Pantano', 0x20],
      ['con acompañante', 0x4a],
    ])('%s sigue a solas', (_what, type) => {
      met(type);
      expect(duel.phase()).not.toBe('challenged');
    });

    test('con un Repelente activo no se une: sus pasos van en otro sitio que en HG/SS', () => {
      g.put(ROAMERS + 0x65, [100]);
      expect(duel.wildReady()).toBe(true);
      g.put(ROAMERS + 0x14f, [100]);
      expect(duel.wildReady()).toBe(false);
    });

    test('las Balls del compañero vuelven al bolsillo de Platino, sin tocar el siguiente', () => {
      const balls = ADDR.profile - program.profile.at + wildProgram.bag.balls;
      const next = balls + wildProgram.ballSlots * 4;
      g.put(balls, [4, 0, 5, 0]);
      g.put(next, [57, 0, 3, 0]);
      met();
      duel.fightTogether();
      frames(30);
      g.w(BLOCK_ADDR + CATCH_DATA.throws, 1, 4 | (2 << CATCH.sideShift));
      g.w(ADDR.setup + program.setup.result, 5);
      frames(1);
      g.runWild(3);
      g.field = { ...g.field, busy: false };
      g.w(ADDR.field + 0x10, 0);
      frames(80);
      expect([...g.bytes(balls, 4)]).toEqual([4, 0, 6, 0]);
      expect([...g.bytes(next, 4)]).toEqual([57, 0, 3, 0]);
    });
  });

  test('la pantalla táctil es la de siempre: en Platino, cada sitio que mira la Frontera Batalla salta como si no lo fuera', () => {
    // Los siete, como están en el juego: la comprobación, y dónde está su salto.
    const checks: [number[], number][] = [
      [[0x2180, 0x4208, 0xd005, 0x0060, 0x5a38, 0x2831, 0xd101, 0x21aa, 0xe001], 2],
      [[0x2480, 0x4220, 0xd001, 0x34d4, 0xe000, 0x24f2, 0x2102, 0x2005, 0x0209], 2],
      [[0x2280, 0x4210, 0xd002, 0x1c11, 0x31d5, 0xe009, 0x9805, 0x0081], 2],
      [[0x2180, 0x4208, 0x6e71, 0xd005, 0x9807, 0x2240, 0x68c0], 3],
      [[0x2180, 0x4208, 0xd001, 0x21a9, 0xe000, 0x211c, 0x2000], 2],
      [[0x2180, 0x4208, 0x6e68, 0xd00b, 0x1c21, 0x2220], 3],
      [[0x2180, 0x4208, 0x6e28, 0xd00b, 0x1c21, 0x2220], 3],
    ];
    const at = 0x0226ae04 - 0x02000000;
    const read = (n: number) => checks[n][0].map((_, i) => g.dv.getUint16(at + n * 64 + i * 2, true));
    checks.forEach(([code], n) => code.forEach((h, i) => g.dv.setUint16(at + n * 64 + i * 2, h, true)));
    againstTrainer(20);
    duel.fightTogether();
    frames(30);
    g.w(FAKE_POINTERS.commands, 0x022e0000);
    frames(2);
    // Solo cambia el salto: el mismo destino, sin condición.
    checks.forEach(([code, jump], n) => expect(read(n), String(n)).toEqual(code.map((h, i) => (i === jump ? 0xe000 | (h & 0xff) : h))));
  });

  test('un acompañante de un solo combate deja su sitio al compañero, sin escribir lo que Platino no tiene', () => {
    g.challenge([FOES[0]], 2, (s) => {
      g.w(s + program.setup.type, COMPANION_TYPE);
      g.w(s + program.setup.trainerIds + 8, 608, 21);
      g.setParty(ADDR.parties[2], [mon(80)]);
      g.setParty(ADDR.parties[3], [FOES[1]]);
    });
    frames(1);
    const after = ADDR.setup + program.setupSize;
    duel.fightTogether();
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
    expect(g.r(ADDR.setup + program.setup.trainerIds + 8)).toBe(0);
    expect([...g.bytes(after, 16)]).toEqual(Array.from({ length: 16 }, () => 0));
  });

  test('con alguien que camina contigo no se retiene nada ni te unes al de tu pareja, y se dice por qué', () => {
    flag(PARTNER, true);
    now += 1000;
    frames(2);
    expect(box('armed')).toBe(0);
    expect(duel.available()).toEqual({ unavailable: true, reason: 'No se puede combatir en pareja mientras alguien te acompaña' });
    duel.join({ trainers: [20], names: ['Roque'] });
    expect(duel.phase()).toBe('idle');
    flag(PARTNER, false);
    now += 1000;
    frames(2);
    expect([duel.available(), box('armed')]).toEqual([true, 1]);
  });

  test('el rival de la Ruta 201 se juega a solas', () => {
    for (const trainer of [850, 851, 852]) {
      againstTrainer(trainer);
      expect([duel.phase(), box('phase')], String(trainer)).toEqual(['idle', PHASE.alone]);
      g.runTask(0);
      expect(g.log.at(-1)).toBe('encounterTask');
      g.field = { ...g.field, busy: false };
      frames(1);
    }
  });

  test('la Liga: Alecrán espera a la pareja, y dice si la partida ya la ha ganado', () => {
    againstTrainer(261);
    expect(duel.challenge()).toMatchObject({ trainers: [261], seat: 'league-aaron' });
    expect(duel.challenge()).not.toHaveProperty('cleared');
    duel.fightAlone();
    g.runTask(0);
    flag(2404, true);
    againstTrainer(866);
    expect(duel.challenge()).toMatchObject({ trainers: [866], seat: 'league-aaron', cleared: true });
  });

  test('los dos ante Cintia: el compañero lucha desde su propio combate retenido', () => {
    againstTrainer(267);
    duel.fightBeside!({ trainers: [870], names: ['Cintia'], seat: 'league-cynthia' });
    frames(30);
    expect([duel.phase(), box('phase'), box('side'), box('scripted'), box('setup')]).toEqual(['fighting', PHASE.fight, 1, 1, ADDR.setup]);
    expect(g.log).not.toContain('newSetup');
  });

  test('los miembros que le quedan salen de los mapas y las marcas de Platino', () => {
    const inLeague = new Duel({ ...g.deps(() => now), mapId: () => 178 });
    flag(176, true);
    expect(inLeague.ahead()).toEqual(['league-bertha', 'league-flint', 'league-lucian', 'league-cynthia']);
  });

  test('sin la Liga de HeartGold y SoulSilver', () => {
    expect(duel.ahead()).toEqual([]);
    // El 245 es Mento en HG/SS, y un entrenador cualquiera en Platino.
    againstTrainer(245);
    expect(duel.challenge()).not.toHaveProperty('seat');
  });
});
