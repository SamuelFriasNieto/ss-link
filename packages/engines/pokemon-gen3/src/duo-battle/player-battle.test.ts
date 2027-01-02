import { type BattleOptions, type DuoPacket, PK3, PK3_PARTY_SIZE, toWire, type WirePokemon } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { battleReader } from '../battle';
import { INTERNAL, mon, Side } from '../test/fake-duo';
import { FLAG, KIND, OUT, RAM, VERSUS, wordAt } from './program';
import { endPacket, PACKET } from './wire';

let a: Side;
let b: Side;
let flying: DuoPacket[];
const PLAIN: BattleOptions = { wager: 300, exp: false, double: false };
const player = (side: Side) => side.duel.player;

/** Los dos avanzan a la vez; lo que manda cada uno llega a los dos en el siguiente fotograma. */
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    const now = flying;
    flying = [...a.versus(now), ...b.versus(now)];
  }
};
const ready = (side: Side) => {
  player(side).status();
  for (let i = 0; i < 3; i++) side.versus();
  side.time += 1000;
};
const prepare = (options: Partial<BattleOptions> = {}) => {
  const teams = [a, b].map((side) => player(side).reserve()!);
  run(5);
  [a, b].forEach((side, i) => expect(player(side).prepare(i as 0 | 1, { ...PLAIN, ...options }, teams[1 - i])).toBe(true));
};
/** Los dos aceptan y empiezan el combate. */
const fight = (options: Partial<BattleOptions> = {}) => {
  prepare(options);
  for (const side of [a, b]) player(side).start();
  run(10);
};
/** El combate acaba en el juego del lado 0; el otro acaba el suyo cuando se lo dicen. */
const endBattle = (outcome: number) => {
  a.game.set(RAM.outcome, [outcome]);
  a.over = true;
};
const team = (side: Side) => side.raw(side.game.version.party, 600);
const levels = (side: Side) => [0, 1].map((i) => side.slot(i)[PK3.level]);
const outcomes = () => [a, b].map((side) => player(side).outcome());
const money = () => [a.money, b.money];
const fighting = (side: Side) => side.game.memory.read('main', { address: side.game.version.main + 0x439, length: 1 })!.raw[0] & 2;
/** Ha caído uno de nivel 35 de ese combatiente, con los dos del otro lado en pie. */
const falls = (battler: number) => {
  a.game.set(OUT.at + OUT.head, [KIND.gains, battler, 0, 0, 0, 0, 8, 0, INTERNAL & 0xff, INTERNAL >> 8, 35, 0, 0b11, 0, battler, 0]);
  a.game.word(OUT.at, 16);
  run(2);
};

beforeEach(() => {
  flying = [];
  a = new Side(mon(1), mon(2, { level: 5 }));
  b = new Side(mon(3), mon(4, { level: 9 }));
  for (const side of [a, b]) {
    side.money = 1000;
    ready(side);
  }
});

describe('antes de empezar', () => {
  test('dice con quién puede combatir, cuánto dinero tiene y cuántos pueden luchar', () => {
    expect(player(a).status()).toEqual({ rules: 'emerald', format: 'pk3', money: 1000, fighters: 2, busy: null });
    a.game.party([mon(1, { hp: 0 }), mon(2, { egg: true })]);
    a.time += 1000;
    expect(player(a).status()).toMatchObject({ fighters: 0, busy: 'No se puede combatir ahora' });
  });

  test('hasta que nadie pregunta no se pone nada en el juego', () => {
    const other = new Side(mon(5));
    other.versus();
    expect(other.game.codeWrites).toBe(0);
    ready(other);
    expect(other.game.codeWrites).toBeGreaterThan(0);
  });

  test('si el juego no es el que se conoce, se dice', () => {
    const other = new Side(mon(5));
    other.game.set(other.game.version.functions.rivalRun, new Uint8Array(0x40));
    ready(other);
    expect(player(other).status().busy).toBe('Esta versión del juego no permite combatir entre jugadores');
  });

  test('con el mapa ocupado no se puede', () => {
    a.game.inBattle(true);
    expect([player(a).status().busy, player(a).reserve()]).toEqual(['No se puede combatir ahora', null]);
  });

  test('la reserva deja quieto el mapa y da el equipo entero; cancelarla lo devuelve todo', () => {
    const mine = player(a).reserve()!;
    expect(mine.map((m) => m.format)).toEqual(['pk3', 'pk3']);
    expect(player(a).reserve()).toBeNull();
    run(200);
    expect([a.holding > 0, player(a).status().busy]).toEqual([true, 'No se puede combatir ahora']);
    // Lo de los combates en pareja no lo suelta.
    a.duel.partnerGone();
    a.duel.cancel();
    run(1);
    expect(a.holding).toBeGreaterThan(0);
    player(a).cancel();
    expect([a.holding, a.duel.phase(), player(a).status().busy, a.money, player(a).outcome(), a.duel.outcome(), a.back]).toEqual([
      0,
      'idle',
      null,
      1000,
      null,
      null,
      0,
    ]);
    expect(player(a).reserve()).toEqual(mine);
  });

  test('si el equipo ya no se puede leer, no se reserva', () => {
    expect(player(a).status().busy).toBeNull();
    a.game.set(a.game.version.partyCount, [200]);
    expect([player(a).reserve(), a.duel.phase()]).toEqual([null, 'idle']);
  });

  test('sin punto de retorno no se reserva', () => {
    a.game.memory.checkpoint = () => null;
    expect([player(a).reserve(), a.duel.phase(), a.duel.outcome()]).toEqual([null, 'idle', null]);
  });

  test('no se prepara con una apuesta o un equipo que no valen', () => {
    const theirs = player(b).reserve()!;
    const tryIt = (options: Partial<BattleOptions>, rival: readonly WirePokemon[] = theirs) => player(a).prepare(0, { ...PLAIN, ...options }, rival);
    expect(tryIt({})).toBe(false); // sin reservar
    player(a).reserve();
    for (const wager of [-1, 0.5, 1001, NaN]) expect(tryIt({ wager }), `${wager}`).toBe(false);
    const fallen = toWire(mon(9, { hp: 0 }), 'pk3');
    for (const rival of [
      [],
      [fallen],
      [...theirs, { ...theirs[0], format: 'pk4' as const }],
      [...theirs, toWire(new Uint8Array(PK3_PARTY_SIZE), 'pk3')],
      [{ ...theirs[0], data: 'mal' }],
    ])
      expect(tryIt({}, rival)).toBe(false);
    expect(tryIt({ double: true }, [theirs[0], fallen])).toBe(false);
    expect(tryIt({ double: true })).toBe(true);
    expect(tryIt({})).toBe(false); // ya está
  });

  test('si al empezar el equipo ya no es el de la reserva, el reto acaba en empate', () => {
    prepare();
    a.game.party([mon(7)]);
    for (const side of [a, b]) player(side).start();
    run(3);
    expect([player(a).outcome(), a.money, a.duel.phase(), a.started]).toEqual(['draw', 1000, 'idle', []]);
  });

  test('si el otro no contesta, empate', () => {
    prepare();
    player(a).start();
    for (let i = 0; i < 40; i++) {
      a.time += 1000;
      a.versus();
    }
    expect([player(a).outcome(), a.money]).toEqual(['draw', 1000]);
  });
});

describe('el combate', () => {
  test.each([
    [false, [0, 0, 0, 0]],
    [true, [0, 0, 1, 1]],
  ])('cada juego tiene su equipo y el del otro, y lo ve desde su lado (doble: %s)', (double, places) => {
    const teams = [team(a), team(b)];
    fight({ double });
    [a, b].forEach((side, i) => {
      expect([side.word('side'), side.word('versus'), side.word('mine')]).toEqual([i, VERSUS, [0, 0b1010][i]]);
      expect([...new Uint16Array(side.raw(wordAt('places'), 8).buffer)]).toEqual(places);
      expect(team(side)).toEqual(teams[i]);
      expect(side.raw(RAM.foes, 200)).toEqual(teams[1 - i].slice(0, 200));
      expect(side.game.u32(side.game.version.battleFlags)).toBe(VERSUS | FLAG.trainer | (double ? FLAG.double : 0));
      expect([side.word('stop'), fighting(side), side.holding, side.duel.challenge(), side.duel.sharing()]).toEqual([0, 2, 0, null, null]);
    });
  });

  test.each([
    [1, ['won', 'lost'], [1300, 700]],
    [2, ['lost', 'won'], [700, 1300]],
    [3, ['draw', 'draw'], [1000, 1000]],
    [0x81, ['won', 'lost'], [1300, 700]], // alguien ha huido: se rinde
  ] as const)('con resultado %i, la apuesta cambia de manos una vez y los equipos vuelven como estaban', (outcome, results, after) => {
    const before = [team(a), team(b)];
    const code = [a, b].map((side) => side.raw(side.game.version.functions.playerDone, 0x80));
    fight();
    for (const side of [a, b]) side.game.party([mon(1, { hp: 0 }), mon(2, { hp: 0 })]);
    endBattle(outcome);
    run(40);
    expect([outcomes(), money(), [team(a), team(b)]]).toEqual([results, after, before]);
    [a, b].forEach((side, i) => {
      expect([side.duel.phase(), fighting(side), side.holding, side.back, side.duel.outcome()]).toEqual(['idle', 0, 0, 0, null]);
      expect(side.word('versus')).toBe(0); // los combates de después ya no son de estos
      expect(side.raw(side.game.version.functions.playerDone, 0x80)).toEqual(code[i]); // sin nada prestado
      player(side).opponentLeft();
      player(side).surrender();
    });
    run(5);
    expect(money()).toEqual(after);
    // Y se puede volver a retar.
    expect(player(a).reserve()).toHaveLength(2);
    expect(player(a).outcome()).toBeNull();
  });

  test('el dinero no pasa del tope del juego', () => {
    b.money = 999_900;
    fight();
    endBattle(2);
    run(40);
    expect(money()).toEqual([700, 999_999]);
  });

  test('lo que no es de un reto acaba en empate, donde estaban', () => {
    fight();
    player(a).exchange([endPacket(1, 0), { from: 1, type: PACKET.caught, data: mon(1) }]);
    expect([player(a).outcome(), a.money, a.duel.phase(), a.back]).toEqual(['draw', 1000, 'idle', 1]);
  });

  test('un estado de antes acaba en empate', () => {
    fight();
    for (const side of [a, b]) side.game.inBattle(false);
    run(3);
    expect([outcomes(), money()]).toEqual([
      ['draw', 'draw'],
      [1000, 1000],
    ]);
  });

  test('desde que empieza a prepararse, no se enseña el equipo del otro', () => {
    const shown = () => battleReader(a.reading(), null, () => null, a.duel.facing).read();
    a.game.battle({ foes: [mon(9)] });
    expect(shown()).toMatchObject({ foes: expect.anything() });
    a.game.inBattle(false);
    fight();
    a.game.word(a.game.version.battleFlags, FLAG.trainer); // aún no es por cable
    expect(shown()).toMatchObject({ unavailable: true });
  });
});

describe('con experiencia', () => {
  test('cada uno gana por los del otro, sobre el equipo de antes', () => {
    fight({ exp: true });
    falls(1); // uno del lado 1: gana el lado 0
    falls(0);
    endBattle(1);
    run(60);
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
    const gained = [a, b].map((side) => side.experience(side.game.version.party));
    // 60 × 35 / 7 = 300, y la mitad más por ser de un entrenador.
    expect(gained).toEqual([20 ** 3 + 450, 20 ** 3 + 450]);
    expect([a, b].map((side) => side.slot(0)[PK3.hp])).toEqual([40, 40]);
  });

  test('en un empate también se reparte, y nadie paga', () => {
    fight({ exp: true });
    falls(1);
    endBattle(3);
    run(60);
    expect([outcomes(), money()]).toEqual([
      ['draw', 'draw'],
      [1000, 1000],
    ]);
    expect(a.experience(a.game.version.party)).toBe(20 ** 3 + 450);
  });

  test('si nadie ha ganado nada, los equipos se quedan como estaban', () => {
    const before = [team(a), team(b)];
    fight({ exp: true });
    endBattle(1);
    run(40);
    expect([outcomes(), team(a), team(b)]).toEqual([['won', 'lost'], ...before]);
  });

  test.each([
    ['se rinde el lado 1', 1],
    ['se rinde el lado 0', 0],
  ] as const)('si %s, los dos conservan una vez lo ganado', (_, gone) => {
    fight({ exp: true });
    falls(1);
    falls(0);
    const [first, other] = gone ? [b, a] : [a, b];
    player(first).surrender();
    player(other).opponentLeft();
    player(other).opponentLeft();
    flying = [];
    expect(outcomes()).toEqual([null, null]);
    run(20);
    expect([outcomes(), money()]).toEqual(
      gone
        ? [
            ['won', 'lost'],
            [1300, 700],
          ]
        : [
            ['lost', 'won'],
            [700, 1300],
          ],
    );
    for (const side of [a, b]) expect([side.experience(side.game.version.party), side.back, side.holding]).toEqual([20 ** 3 + 450, 1, 0]);
    expect(levels(a)).toEqual([20, 5]);
  });

  test('si mientras se reparte se carga otra partida, lo ganado no va a otro y la apuesta se paga una vez', () => {
    fight({ exp: true });
    falls(1);
    player(a).opponentLeft();
    flying = [];
    a.game.party([mon(9), mon(8)]);
    const other = team(a);
    for (let i = 0; i < 20; i++) a.versus();
    expect([player(a).outcome(), a.money, team(a)]).toEqual(['won', 1300, other]);
  });

  test('si se cierra la sesión mientras se reparte, se paga una vez', () => {
    fight({ exp: true });
    falls(1);
    player(a).opponentLeft();
    a.duel.dispose();
    a.duel.dispose();
    expect([player(a).outcome(), a.money, a.duel.phase()]).toEqual(['won', 1300, 'idle']);
  });
});

describe('si alguien se va', () => {
  test('sin experiencia, se vuelve a antes del combate y se paga', () => {
    fight();
    player(b).surrender();
    player(a).opponentLeft();
    expect([outcomes(), money(), a.back, b.back]).toEqual([['won', 'lost'], [1300, 700], 1, 1]);
    flying = [];
    run(3);
    for (const side of [a, b]) expect(player(side).status().busy).toBeNull();
  });

  test('con el combate ya decidido, cuenta lo que ha pasado', () => {
    fight();
    a.game.set(RAM.outcome, [2]); // decidido, con los últimos textos en pantalla
    run(4);
    player(a).opponentLeft();
    player(b).opponentLeft();
    expect(outcomes()).toEqual([null, null]);
    a.over = true;
    run(40);
    expect([outcomes(), money()]).toEqual([
      ['lost', 'won'],
      [700, 1300],
    ]);
  });

  test('si el final ya no llega, el lado 1 acaba con lo que le habían dicho', () => {
    fight();
    a.game.set(RAM.outcome, [1]);
    run(4);
    player(b).opponentLeft();
    const alone = () => b.versus();
    for (let i = 0; i < 20; i++) alone();
    expect(player(b).outcome()).toBeNull();
    b.time += 4000;
    for (let i = 0; i < 20; i++) alone();
    expect([player(b).outcome(), b.money, fighting(b), b.back]).toEqual(['lost', 700, 0, 0]);
  });

  test('si la vuelta falla, se repite en el siguiente fotograma sin cambiar el resultado', () => {
    let tries = 0;
    a.game.memory.checkpoint = () => ({ back: () => ++tries > 1, release: () => {} }) as never;
    fight();
    player(a).surrender();
    expect(player(a).outcome()).toBeNull();
    player(a).opponentLeft();
    a.versus();
    expect([tries, player(a).outcome(), a.money]).toEqual([2, 'lost', 700]);
  });

  test('si el juego se reinicia, no se queda esperando', () => {
    fight();
    a.game.title().inBattle(false);
    for (let i = 0; i < 800 && !player(a).outcome(); i++) a.versus();
    expect([player(a).outcome(), a.duel.phase()]).toEqual(['draw', 'idle']);
  });
});
