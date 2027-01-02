import { runThumb } from '@ss-link/system-nds/testing';
import { beforeEach, describe, expect, test } from 'vitest';
import { FakeGame } from '../test/fake-game';
import type { GameFunction } from '../versions';
import { buildDuo, CODE_AT, DATA_AT, DATA_SIZE, FLAG, GAINS, IN, KIND, NAME, ORDER, OUT, RAM, SCRIPTS, VERSUS, type Word, wordAt, words } from './program';
import { callNote, type Note, readNotes } from './wire';

const TABLES = {
  partner: 0x0850_0000,
  opponent: 0x0850_1000,
  script: 0x0850_2000,
  player: 0x0850_3000,
  fainted: 0x0850_4000,
  texts: 0x0850_5000,
  rival: 0x0850_6000,
  over: 0x0850_7001,
};
const MON = { size: 100, hp: 0x56 };
const TASK = 0x28;

let game: FakeGame;
let program: ReturnType<typeof buildDuo>;
/** Lo que se le ha pedido al juego, con sus cuatro primeros datos. */
let made: [GameFunction, ...number[]][];
/** Lo que hace el juego de mentira cuando se le llama. */
let does: Partial<Record<GameFunction, (r: Uint32Array) => number | void>>;

const u32 = (at: number) => game.memory.read('main', { address: at, length: 4 })!.u32(at)!;
const bytes = (at: number, length: number) => [...game.memory.read('main', { address: at, length })!.raw];
const word = (name: Word) => u32(wordAt(name));
const set = (values: Partial<Record<Word, number>>) => Object.entries(values).forEach(([name, value]) => game.word(wordAt(name as Word), value));
const run = (label: keyof typeof program.labels, ...args: number[]) => {
  const r = new Uint32Array(16);
  r.set(args);
  r[13] = 0x0300_7f00;
  const calls = new Map(
    (Object.entries(game.version.functions) as [GameFunction, number][]).map(([name, at]) => [
      at,
      (q: Uint32Array) => {
        made.push([name, ...q.slice(0, 4)]);
        return does[name]?.(q) ?? 0;
      },
    ]),
  );
  const load16 = (a: number) => (u32(a & ~3) >>> ((a & 2) * 8)) & 0xffff;
  runThumb({ r, load16, load32: u32, store32: (a, v) => game.word(a, v), calls }, program.labels[label] | 1, 5000);
  expect(r[13]).toBe(0x0300_7f00);
  return r[0];
};

beforeEach(() => {
  game = new FakeGame().cartridge();
  program = buildDuo(game.version, TABLES);
  game.set(CODE_AT, program.bytes);
  game.set(DATA_AT, new Uint8Array(DATA_SIZE));
  [made, does] = [[], {}];
});

test('cabe delante de lo que hay que devolver al acabar', () => {
  expect(program.bytes.length).toBeLessThanOrEqual(0x1000);
});

test('ningún cambio pisa a otro, ni ocupa más de lo que se puede devolver', () => {
  for (const side of [0, 1] as const)
    for (const options of [{ single: true }, { single: false }, { single: true, wild: { room: true } }, { single: true, versus: true }]) {
      const pieces = [...program.always, ...program.during({ side, ...options, scene: { environment: 1, map: 1 } })].toSorted((a, b) => a.address - b.address);
      expect(pieces.every((p) => p.bytes.length <= 8)).toBe(true);
      pieces.slice(1).forEach((p, i) => expect(p.address).toBeGreaterThanOrEqual(pieces[i].address + pieces[i].bytes.length));
    }
});

describe('el combate de un entrenador, antes de empezar', () => {
  const TASK_OF = 2;
  const next = () => u32(RAM.tasks + TASK_OF * TASK) & ~1;
  beforeEach(() => game.word(RAM.battleFlags, FLAG.trainer));

  test('sin armar sigue como siempre', () => {
    run('hold', TASK_OF);
    expect([word('held'), next(), made[0]?.[0]]).toEqual([0, game.version.functions.battleTask, 'battleTask']);
  });
  test('armado espera, y si la app no lo renueva, sigue solo', () => {
    set({ armed: 2 });
    run('hold', TASK_OF);
    expect([word('held'), word('armed'), made]).toEqual([1, 1, []]);
    run('hold', TASK_OF);
    run('hold', TASK_OF);
    expect([word('held'), made.length]).toEqual([0, 1]);
  });
  test('sigue cuando se le dice, y no vuelve a esperar', () => {
    set({ armed: 1800, release: 1 });
    run('hold', TASK_OF);
    expect([word('held'), word('release'), word('armed'), made.length]).toEqual([0, 0, 0, 1]);
  });
  test('uno salvaje espera solo si se pide, y lo mismo que los demás', () => {
    game.word(RAM.battleFlags, 0);
    set({ armed: 1800 });
    run('hold', TASK_OF);
    expect([word('held'), made.length]).toEqual([0, 1]);
    set({ wild: 1 });
    run('hold', TASK_OF);
    expect([word('held'), word('wild'), made.length]).toEqual([3, 0, 1]);
    run('hold', TASK_OF);
    expect([word('held'), made.length]).toEqual([0, 2]);
    set({ wild: 1800, release: 1 });
    run('hold', TASK_OF);
    expect([word('held'), word('wild'), word('release'), made.length]).toEqual([0, 0, 0, 3]);
  });
  test('armado para salvajes, los de entrenador no esperan', () => {
    set({ wild: 1800 });
    run('hold', TASK_OF);
    expect([word('held'), made.length]).toEqual([0, 1]);
  });
  test('el que se pelea junto a Máximo se distingue, y sigue por lo suyo', () => {
    set({ armed: 1800 });
    run('holdPartner', TASK_OF);
    expect(word('held')).toBe(2);
    set({ release: 1 });
    run('holdPartner', TASK_OF);
    expect([next(), made[0]?.[0]]).toEqual([game.version.functions.specialTask, 'specialTask']);
  });
});

describe('con los equipos hechos', () => {
  test('espera, y mientras llama a la función que se le pida, con sus ocho datos', () => {
    const { createMon } = game.version.functions;
    let rest: number[] = [];
    does.createMon = (r) => void (rest = [0, 4, 8, 12].map((at) => u32(r[13] + at)));
    set({ stop: 2, func: createMon | 1, arg0: 10, arg1: 11, arg2: 12, arg3: 13, arg4: 14, arg5: 15, arg6: 16, arg7: 17 });
    run('gate');
    expect([made, rest]).toEqual([[['createMon', 10, 11, 12, 13]], [14, 15, 16, 17]]);
    expect([word('stopped'), word('stop'), word('func')]).toEqual([1, 1, 0]);
  });
  test('sin espera, saca a los de cada clase de combate', () => {
    game.word(RAM.battleFlags, FLAG.trainer);
    run('gate');
    game.word(RAM.battleFlags, FLAG.trainer | FLAG.multi);
    run('gate');
    const { startBattle, startMulti } = game.version.functions;
    expect(made.map(([name, at]) => [name, at & ~1])).toEqual([
      ['setScreen', startBattle],
      ['setScreen', startMulti],
    ]);
  });
});

test('al acabar espera, y después suelta lo suyo', () => {
  set({ keep: 1 });
  run('settle');
  expect([word('kept'), word('keep'), u32(RAM.routine)]).toEqual([1, 0, 0]);
  run('settle');
  expect([word('kept'), u32(RAM.routine) & ~1]).toEqual([0, game.version.functions.freeBattle]);
});

test('uno entre jugadores deja de ser por cable antes de soltarlo', () => {
  game.word(RAM.battleFlags, FLAG.trainer | FLAG.double | VERSUS);
  set({ versus: VERSUS });
  run('settle');
  expect(u32(RAM.battleFlags)).toBe(FLAG.trainer | FLAG.double);
});

describe('quién lleva a cada combatiente', () => {
  const who = () => [0, 1, 2, 3].map((i) => u32(RAM.controllers + i * 4) & ~1);
  const places = () => [0, 1, 2, 3].map((i) => bytes(RAM.slots + i * 2, 1)[0]);
  beforeEach(() => set({ places: 0, places1: 3 | (3 << 16) }));
  test('en el del retado, el juego lleva el combate', () => {
    run('init');
    const { asPlayer, asPartner, asOpponent, beginIntro } = game.version.functions;
    expect([who(), u32(RAM.routine) & ~1, places()]).toEqual([[asPlayer, asOpponent, asPartner, asOpponent], beginIntro, [0, 0, 3, 3]]);
  });
  test('en el del compañero manda sobre el tercero, y el combate lo llevan las órdenes', () => {
    set({ side: 1, places1: 3 | (1 << 16) });
    run('init');
    const { asPlayer, asPartner, asOpponent } = game.version.functions;
    expect([who(), u32(RAM.routine), places()]).toEqual([[asPartner, asOpponent, asPlayer, asOpponent], program.labels.pump | 1, [0, 0, 3, 1]]);
    expect([bytes(RAM.positions, 4), bytes(RAM.count, 1)]).toEqual([[0, 1, 2, 3], [4]]);
    expect(made).toEqual([0, 1, 2, 3].map((i) => ['partyOrder', i, i >> 1, expect.any(Number), expect.any(Number)]));
  });

  describe('entre jugadores', () => {
    const { asPlayer, asRival, beginIntro } = new FakeGame().cartridge().version.functions;
    const starts = (side: 0 | 1, flags: number) => {
      game.word(RAM.battleFlags, FLAG.trainer | flags);
      set({ side, versus: VERSUS, places: 1 | (2 << 16), places1: 4 | (5 << 16) });
      run('init');
    };
    test('cada uno lleva a los suyos y los ve abajo', () => {
      starts(0, FLAG.double);
      expect([who(), bytes(RAM.positions, 4), bytes(RAM.count, 1), places()]).toEqual([
        [asPlayer, asRival, asPlayer, asRival],
        [0, 1, 2, 3],
        [4],
        [1, 2, 4, 5],
      ]);
      starts(1, FLAG.double);
      expect([who(), bytes(RAM.positions, 4)]).toEqual([
        [asRival, asPlayer, asRival, asPlayer],
        [1, 0, 3, 2],
      ]);
      expect(made.map(([, , flank]) => flank)).toEqual(new Array(8).fill(0));
    });
    test('en uno individual solo hay dos', () => {
      starts(1, 0);
      expect([bytes(RAM.positions, 2), bytes(RAM.count, 1), made.length]).toEqual([[1, 0], [2], 2]);
    });
    test('pasa a ser por cable en el primer fotograma, y sigue cada juego por lo suyo', () => {
      starts(0, 0);
      expect([u32(RAM.battleFlags), u32(RAM.routine)]).toEqual([FLAG.trainer, program.labels.launch | 1]);
      made = [];
      run('launch');
      expect([u32(RAM.battleFlags), u32(RAM.routine) & ~1, made.map(([name]) => name)]).toEqual([FLAG.trainer | VERSUS, beginIntro, ['beginIntro']]);
      starts(1, 0);
      run('launch');
      expect(u32(RAM.routine)).toBe(program.labels.pump | 1);
    });
  });
});

describe('las órdenes', () => {
  const FROM = 0x0201_0000;
  const order = (battler: number, ...data: number[]) => {
    game.set(RAM.active, [battler]);
    game.set(FROM, data);
    run('emit', 0, FROM, data.length);
  };
  const written = (): Note[] => readNotes(Uint8Array.from(bytes(OUT.at + OUT.head, u32(OUT.at))))!;
  /** Lo mismo que hace la app: del juego del retado al del compañero. */
  const deliver = (...notes: Uint8Array[]) => {
    const all = notes.flatMap((n) => [...n]);
    game.set(IN.at + IN.head, all);
    game.word(IN.at + 4, 0);
    game.word(IN.at, all.length);
  };

  test('llegan a su combatiente, y solo se apuntan si se pide', () => {
    order(2, 5, 6, 7);
    expect([bytes(RAM.orders + 0x400, 3), u32(OUT.at)]).toEqual([[5, 6, 7], 0]);
    set({ record: 1 });
    game.set(RAM.attacker, [1, 3]);
    order(2, 5, 6, 7);
    const [note] = written();
    expect([note.kind, note.battler, [...note.data], [...note.raw.slice(2, 4)]]).toEqual([KIND.order | KIND.alone, 2, [5, 6, 7], [1, 3]]);
  });
  test('dicen si tienen que esperar a las de antes, y si cambian la de antes', () => {
    set({ record: 1 });
    game.word(RAM.busy, 0b0010);
    order(0, 1);
    order(1, 1);
    expect(written().map(({ kind }) => kind)).toEqual([KIND.order, KIND.order | KIND.again]);
  });
  test('la primera tras ganar va detrás del aviso', () => {
    set({ record: 1 });
    game.set(RAM.outcome, [1]);
    order(0, 1);
    order(0, 2);
    expect(written().map(({ kind }) => kind & ~KIND.alone)).toEqual([KIND.won, KIND.order, KIND.order]);
  });
  test('si no cabe una, se dice', () => {
    set({ record: 1 });
    game.word(OUT.at, OUT.size - OUT.head - 8);
    order(0, 1);
    expect([word('lost'), u32(OUT.at)]).toEqual([1, OUT.size - OUT.head - 8]);
  });
  test('un texto ve la clase de combate que le toca', () => {
    set({ shownIntro: 10, shownOurs: 20, shownRest: 30 });
    const sees = (battler: number, text: number) => (order(battler, 16, 0, text, 0), word('shown'));
    expect([sees(0, 0), sees(0, 1), sees(1, 1), sees(0, 2)]).toEqual([10, 20, 10, 30]);
  });

  test('el compañero las repite en orden, y cada una espera a las de su combatiente', () => {
    set({ record: 1 });
    order(0, 1, 9);
    game.word(RAM.busy, 1);
    order(1, 2);
    game.word(RAM.busy, 0b10); // el primero ya ha acabado la suya
    order(0, 3);
    const notes = written().map(({ raw }) => raw);
    set({ record: 0 });
    game.word(RAM.busy, 0);
    deliver(...notes);
    run('pump');
    expect([u32(RAM.busy), bytes(RAM.orders, 2), bytes(RAM.orders + 0x200, 1)]).toEqual([0b11, [1, 9], [2]]);
    game.word(RAM.busy, 0b10);
    run('pump');
    expect([bytes(RAM.orders, 1), u32(IN.at)]).toEqual([[3], 0]);
  });
  test('una llamada espera a que no quede nada a medias', () => {
    deliver(callNote(game.version.functions.markSeen, 7, 2, 99));
    game.word(RAM.busy, 0b100);
    run('pump');
    expect(made).toEqual([]);
    game.word(RAM.busy, 0);
    run('pump');
    expect([made[0]?.slice(0, 4), u32(IN.at)]).toEqual([['markSeen', 7, 2, 99], 0]);
  });
  test('lo que elige el compañero sale una vez, cuando ha acabado de elegir', () => {
    const ask = new Uint8Array(12);
    ask.set([KIND.order, 2, 0, 0, 0, 0, 1, 0, 18]);
    deliver(ask);
    set({ mine: 0b100 });
    run('pump');
    expect([word('asking'), word('answer')]).toEqual([0b100, 0]);
    game.set(RAM.answers + 0x400, [33, 1, 2, 3, 4, 5, 6, 7]);
    run('pump');
    expect(word('answer')).toBe(0); // aún la tiene delante
    game.word(RAM.busy, 0);
    run('pump');
    expect([word('asking'), word('answer'), bytes(wordAt('answer1'), 8)]).toEqual([0, 3, [33, 1, 2, 3, 4, 5, 6, 7]]);
  });
  test('si lleva a dos, sale la de cada uno, y las de los demás no son suyas', () => {
    const ask = (battler: number) => Uint8Array.of(KIND.order, battler, 0, 0, 0, 0, 1, 0, 18, 0, 0, 0);
    set({ mine: 0b1010 });
    deliver(ask(0), ask(1), ask(3));
    run('pump');
    expect(word('asking')).toBe(0b1010);
    game.set(RAM.answers + 0x200, [1]);
    game.set(RAM.answers + 0x600, [3]);
    game.word(RAM.busy, 0b0010);
    run('pump');
    expect([word('answer'), bytes(wordAt('answer1'), 1), word('asking')]).toEqual([4, [3], 0b0010]);
    game.word(RAM.busy, 0);
    run('pump');
    expect([word('answer'), word('asking')]).toEqual([4, 0b0010]); // la app aún no se ha llevado la otra
    set({ answer: 0 });
    run('pump');
    expect([word('answer'), bytes(wordAt('answer1'), 1), word('asking')]).toEqual([2, [1], 0]);
  });
  test('en el del retado, esa pregunta espera a la respuesta', () => {
    game.set(RAM.active, [2]);
    set({ done: game.version.functions.partnerDone | 1, reply: 2 });
    run('wait');
    expect(made).toEqual([]); // esa es de otro
    set({ reply: 3, reply1: 0x0403_0201, reply2: 5 });
    run('wait');
    expect([made[0]?.[0], word('reply'), bytes(RAM.answers + 0x400, 5)]).toEqual(['partnerDone', 0, [1, 2, 3, 4, 5]]);
  });
});

test('en vez de repartir la experiencia, apunta quién ha caído, contra quiénes y quién sigue en pie', () => {
  const SCRIPT = 0x0201_0000;
  const foe = 3;
  game.word(RAM.script, SCRIPT);
  game.set(SCRIPT, [0x23, 1]);
  game.set(RAM.battlers + foe * 0x58, [0x0c, 0x01]);
  game.set(RAM.battlers + foe * 0x58 + 0x2a, [42]);
  game.set(RAM.sent, [0b001, 0b1001]);
  [5, 0, 5, 5, 0, 0].forEach((hp, i) => game.set(RAM.party + i * MON.size + MON.hp, [hp]));
  does.scriptBattler = () => foe;
  run('gains');
  const [note] = readNotes(Uint8Array.from(bytes(OUT.at + OUT.head, u32(OUT.at))))!;
  expect([note.kind, [...note.data]]).toEqual([KIND.gains, [0x0c, 0x01, 42, 0b1001, 0b1101, 1, foe, 0]]);
  expect([GAINS.sent, GAINS.alive, u32(RAM.script)]).toEqual([3, 4, SCRIPT + 2]);
  does.scriptBattler = () => 2; // uno de los nuestros
  run('gains');
  expect([u32(OUT.at), u32(RAM.script)]).toEqual([16, SCRIPT + 4]);
});

test('entre jugadores se apuntan los de los dos lados', () => {
  game.word(RAM.script, 0x0201_0000);
  game.set(0x0201_0000, [0x23, 1]);
  set({ versus: VERSUS });
  [5, 0, 5].forEach((hp, i) => game.set(RAM.foes + i * MON.size + MON.hp, [hp]));
  does.scriptBattler = () => 2;
  run('gains');
  const [note] = readNotes(Uint8Array.from(bytes(OUT.at + OUT.head, u32(OUT.at))))!;
  expect([note.data[GAINS.alive], note.data[GAINS.battler]]).toEqual([0b101, 2]);
});

test('entre jugadores, el guion del final no cierra el cable', () => {
  for (const side of [0, 1] as const)
    expect(program.during({ side, single: true, versus: true })).toContainEqual({
      address: TABLES.over + SCRIPTS.over.close,
      bytes: Uint8Array.of(SCRIPTS.over.ends),
    });
});

test('entre jugadores, al volver del menú del equipo el fondo sigue siendo el del sitio', () => {
  expect(program.during({ side: 1, single: true, versus: true })).toContainEqual({
    address: game.version.functions.drawScene + 0x24,
    bytes: words(wordAt('zero')),
  });
});

describe('a quién sacar, con un solo entrenador enfrente', () => {
  const hps = (party: number, ...list: number[]) => list.forEach((hp, i) => game.set(party + i * MON.size + MON.hp, [hp]));
  const none = (battler: number) => run('none', battler) === 1;
  beforeEach(() => {
    set({ nobody: 0xffff_ffff, nobody1: 0xffff_ffff });
    game.set(RAM.slots, [0, 0, 0, 0, 3, 0, 1, 0]);
  });
  test('cada uno de los nuestros, de su mitad', () => {
    hps(RAM.party, 0, 0, 0, 9, 0, 0);
    expect([none(0), none(2)]).toEqual([true, false]);
  });
  test('los del rival, de todo su equipo, menos los que ya están fuera', () => {
    hps(RAM.foes, 0, 5, 0, 0);
    expect([none(1), none(3)]).toEqual([true, true]);
    hps(RAM.foes, 0, 5, 7, 0);
    expect(none(1)).toBe(false);
  });
  test('si caen los dos a la vez y queda uno, le toca al primero', () => {
    hps(RAM.foes, 0, 0, 7, 0);
    expect([none(1), none(3)]).toEqual([false, true]);
    game.set(RAM.absent, [0b0010]); // el primer puesto ya se ha quedado sin nadie
    expect(none(3)).toBe(false);
  });
});

describe('con unos salvajes', () => {
  const hp = (battler: number, value: number) => game.set(RAM.battlers + battler * 0x58 + 0x28, [value, 0]);

  test('en el cuarto puesto no se dibuja a ningún entrenador', () => {
    const FROM = 0x0201_0000;
    set({ record: 1 });
    game.set(FROM, [ORDER.drawTrainer]);
    const drawn = (battler: number, flags: number) => {
      game.word(OUT.at, 0);
      game.set(RAM.active, [battler]);
      game.word(RAM.battleFlags, flags);
      run('emit', 0, FROM, 1);
      return u32(OUT.at) > 0;
    };
    expect([drawn(3, FLAG.double), drawn(2, FLAG.double), drawn(3, FLAG.double | FLAG.trainer)]).toEqual([false, true, true]);
  });

  test('una Ball va al de enfrente, o al otro si ese ya ha caído', () => {
    const aims: number[] = [];
    does.throwBall = () => void aims.push(bytes(RAM.attacker, 1)[0] + 1);
    const thrown = (by: number) => {
      game.set(RAM.attacker, [by]);
      run('pitch');
      return bytes(RAM.attacker, 1)[0];
    };
    hp(1, 9);
    hp(3, 9);
    expect([thrown(0), thrown(2)]).toEqual([0, 2]);
    hp(1, 0);
    expect(thrown(0)).toBe(0);
    hp(1, 9);
    hp(3, 0);
    expect(thrown(2)).toBe(2);
    expect(aims).toEqual([1, 3, 3, 1]);
  });

  test('la animación va a quien le toca, y acaba en quien la lleva', () => {
    const { launchAnim, playerDone, partnerDone } = game.version.functions;
    const DRAWN = 0x0201_0000;
    game.word(RAM.drawn, DRAWN);
    game.word(DRAWN + 4, DRAWN + 0x100);
    game.word(DRAWN + 8, DRAWN + 0x200);
    game.set(RAM.active, [2]);
    game.set(RAM.target, [3]);
    game.set(RAM.orders + 0x400, [ORDER.throwBall, 4]);
    run('toss');
    expect([made, bytes(DRAWN + 0x208, 1), bytes(RAM.animating, 1)]).toEqual([[['launchAnim', 2, 2, 3, 3]], [4], [1]]);
    expect(launchAnim).toBeGreaterThan(0);
    expect(u32(RAM.controllers + 8)).toBe(program.labels.tossWait | 1);
    game.set(DRAWN + 0x100 + 2 * 12, [0x40]);
    run('tossWait');
    expect(made).toHaveLength(1);
    game.set(RAM.animating, [0]);
    run('tossWait');
    set({ side: 1 });
    run('tossWait');
    expect(made.slice(1).map(([name]) => game.version.functions[name])).toEqual([partnerDone, playerDone]);
  });

  test('sus textos dicen quién la lanza y a quién', () => {
    const [THROWER, PREY] = [0x0201_0100, 0x0201_0101];
    const FROM = 0x0201_0000;
    set({ thrower: THROWER, prey: PREY });
    game.set(FROM, [ORDER.print, 0, 1, 1]);
    const said = (attacker: number, target: number) => {
      game.set(RAM.attacker, [attacker, target]);
      run('emit', 0, FROM, 4);
      return bytes(THROWER, 2);
    };
    expect([said(0, 1), said(2, 3)]).toEqual([
      [NAME.player, NAME.left],
      [NAME.partner, NAME.right],
    ]);
    set({ side: 1 });
    expect(said(2, 1)).toEqual([NAME.player, NAME.left]);
  });

  test('de la bolsa, solo las Balls', () => {
    expect([0, 1, 12, 13, 0x0001_0004].map((item) => run('usable', item) > 0)).toEqual([false, true, true, false, true]);
  });

  test('al caer el último suena la música, y se apunta', () => {
    const SCRIPT = 0x0201_0000;
    game.word(RAM.script, SCRIPT);
    game.set(SCRIPT, [0x23, 1]);
    does.scriptBattler = () => 1;
    set({ song: 353 });
    game.set(RAM.foes + MON.size + MON.hp, [7]);
    run('gains');
    expect(made.some(([name]) => name === 'playSong')).toBe(false);
    game.set(RAM.foes + MON.size + MON.hp, [0]);
    run('gains');
    expect(made.at(-1)?.slice(0, 2)).toEqual(['playSong', 353]);
    expect(readNotes(Uint8Array.from(bytes(OUT.at + OUT.head, u32(OUT.at))))!.map(({ data }) => data[GAINS.last])).toEqual([0, 1]);
  });

  test('con uno capturado espera, y sigue por el guion del juego o por donde se diga', () => {
    game.word(RAM.script, 0x0801_0000);
    set({ catch: 1 });
    game.word(RAM.busy, 1);
    run('grab');
    expect(word('caught')).toBe(0); // el texto de antes sigue en la pantalla
    game.word(RAM.busy, 0);
    run('grab');
    expect([word('caught'), word('catch'), made]).toEqual([1, 0, []]);
    run('grab');
    expect([word('caught'), made.map(([name]) => name)]).toEqual([0, ['markCaught']]);
    set({ after: 0x0802_0000 });
    run('grab');
    expect([u32(RAM.script), word('after'), made.length]).toEqual([0x0802_0000, 0, 1]);
  });
});
