import { isUnavailable } from '@ss-link/core';
import { BATTLE, DUO_BATTLE, type DuoPacket, editPk3, encodePartyPk3, type PartyMon, PARTY, PK3, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { beforeEach, describe, expect, test } from 'vitest';
import { battleReader } from '../battle';
import { partyReader } from '../readers';
import { BLOCK1, BLOCK2, sessionOf } from '../test/fake-game';
import { FakeMap } from '../test/fake-map';
import { texts } from '../texts';
import { Duel } from './duel';
import { CODE_AT, FLAG, IN, OUT, RAM, type Word, wordAt } from './program';
import { endPacket, helloPacket, PACKET, readEnd, readTeams, speechPacket, TEAM, teamsPacket } from './wire';

const ROM = 0x0800_0000;
const [TRAINERS, MONS, SPECIES, CURVES, EVOLUTIONS, LEARNSETS, LEARNED, MOVES] = [
  0x0860_0000, 0x0861_0000, 0x0862_0000, 0x0863_0000, 0x0864_0000, 0x0866_0000, 0x0867_0000, 0x0868_0000,
];
const [OWNER, MONEY_KEY] = [0x1234_5678, 0x5555_aaaa];
const [YOUNGSTER, LASS] = [318, 333];
const OTHER_NAME = Uint8Array.of(0xbb, 0xbc, 0xff, 0, 0, 0, 0, 0);
/** La especie 263 (la 288 del juego) da 60 por nivel partido por 7, y un punto de velocidad. */
const [ZIGZAGOON, INTERNAL] = [263, 288];

const mon = (pid: number, more: Partial<PartyMon> & { exp?: number } = {}) => {
  const { exp = (more.level ?? 20) ** 3, ...rest } = more;
  const raw = encodePartyPk3(partyMon({ pid, species: ZIGZAGOON, nickname: `UNO${pid}`, level: 20, hp: 40, maxHp: 50, moves: [{ id: 33, pp: 35 }], ...rest }));
  return editPk3(raw, (plain) => {
    plain.setUint32(PK3.trainerId, OWNER, true);
    plain.setUint32(PK3.exp, exp, true);
  })!;
};
const teamOf = (...mons: (Uint8Array | null)[]) => {
  const raw = new Uint8Array(TEAM * PK3_PARTY_SIZE);
  mons.forEach((m, i) => m && raw.set(m, i * PK3_PARTY_SIZE));
  return raw;
};

/** Un juego con su app. `tick` hace lo que haría el juego en un fotograma con lo que le pide `Duel`. */
class Side {
  readonly game = new FakeMap();
  duel: Duel;
  time = 0;
  back = 0;
  asked = { percent: 0, cap: null as number | null };
  started: number[][] = [];
  /** El combate ya se ha acabado: falta soltarlo. */
  over = false;
  constructor(...team: Uint8Array[]) {
    const { game } = this;
    const { namedAt, trainers } = { namedAt: game.version.namedAt, trainers: [YOUNGSTER, LASS] };
    game.word(ROM + namedAt.trainers, TRAINERS);
    game.word(ROM + namedAt.evolutions, EVOLUTIONS);
    game.word(ROM + namedAt.experience, CURVES);
    game.word(ROM + namedAt.learnsets, LEARNSETS);
    game.word(ROM + 0x1bc, SPECIES);
    game.word(ROM + 0x1cc, MOVES);
    game.set(TRAINERS, new Uint8Array(855 * 0x28));
    game.set(EVOLUTIONS, new Uint8Array(412 * 40));
    game.set(SPECIES + INTERNAL * 28, new Uint8Array(28));
    game.set(SPECIES + INTERNAL * 28 + 9, [60, 0, 1 << 6]);
    for (let level = 0; level <= 100; level++) game.word(CURVES + level * 4, level ** 3);
    game.word(LEARNSETS + INTERNAL * 4, LEARNED);
    game.set(LEARNED, new Uint8Array(Uint16Array.of((5 << 9) | 45, (21 << 9) | 29, 0xffff).buffer));
    game.set(MOVES + 29 * 12 + 4, [15]);
    trainers.forEach((id, i) => {
      game.set(TRAINERS + id * 0x28 + 4, [0xbb + i, 0xff]);
      game.set(TRAINERS + id * 0x28 + 0x20, [1]);
      game.word(TRAINERS + id * 0x28 + 0x24, MONS + i * 8);
      game.set(MONS + i * 8, [0, 0, 10, 0, INTERNAL & 0xff, INTERNAL >> 8]);
    });
    game.set(BLOCK2, OTHER_NAME);
    game.saved(0x0a, new Uint8Array(Uint32Array.of(OWNER).buffer), 2);
    game.saved(0xac, new Uint8Array(Uint32Array.of(MONEY_KEY).buffer), 2);
    this.money = 3000;
    game.party(team);
    game.memory.checkpoint = () => ({ back: () => ((this.back += 1), true), release: () => {} }) as never;
    const code = {
      install: () => true,
      running: () => false,
      start: ({ func, args }: { func: number; args: number[] }) => (this.started.push([func, ...args]), true),
    };
    this.duel = new Duel(
      { memory: game.memory, region: game.memory.regions()[0].name, version: game.version, texts: texts.es },
      { code: code as never, asked: () => this.asked, now: () => this.time },
    );
  }
  /** Lo que enseñan `PARTY` y `BATTLE`: de quiénes, y quiénes luchan. */
  private readonly readers = () => {
    const game = { memory: this.game.memory, region: this.game.memory.regions()[0].name, version: this.game.version, texts: texts.es };
    return [partyReader(game, () => this.duel.sharing()), battleReader(game, null, () => this.duel.sharing())] as const;
  };
  shown = () => readAs(...this.readers());
  party(): number[] {
    const team = this.readers()[0].read();
    return isUnavailable(team) ? [] : team.mons.map((m) => m.pid);
  }
  get money(): number {
    return (this.game.u32(BLOCK1 + 0x490) ^ MONEY_KEY) >>> 0;
  }
  set money(value: number) {
    this.game.word(BLOCK1 + 0x490, value ^ MONEY_KEY);
  }
  word = (word: Word) => this.game.u32(wordAt(word));
  set = (word: Word, value: number) => this.game.word(wordAt(word), value);
  raw = (at: number, length: number) => this.game.memory.read('main', { address: at, length })!.raw.slice();
  slot = (i: number) => this.raw(this.game.version.party + i * PK3_PARTY_SIZE, PK3_PARTY_SIZE);
  hps = () => Array.from({ length: this.raw(this.game.version.partyCount, 1)[0] }, (_, i) => this.slot(i)[PK3.hp]);

  frame(...received: DuoPacket[]): DuoPacket[] {
    this.time += 16;
    const out = this.duel.exchange(received);
    this.tick();
    return out;
  }
  private tick(): void {
    this.game.word(IN.at, 0); // las órdenes, ya hechas
    if (this.word('release')) {
      this.set('held', 0);
      this.set('release', 0);
      this.game.inBattle(true);
    }
    this.set('stopped', this.word('stop') ? 1 : 0);
    this.set('kept', this.over && this.word('keep') ? 1 : 0);
    if (this.over && !this.word('keep')) this.game.inBattle(false);
    const func = this.word('func') & ~1;
    if (func === this.game.version.functions.monStats) {
      const at = this.word('arg0');
      const level = Math.floor(Math.cbrt(this.experience(at) + 0.5));
      this.game.set(at + PK3.level, [level]);
    }
    if (func) this.set('func', 0);
  }
  experience(at: number): number {
    let exp = 0;
    editPk3(this.raw(at, PK3_PARTY_SIZE), (plain) => (exp = plain.getUint32(PK3.exp, true)));
    return exp;
  }
  /** El combate lo lleva el de una sesión entera. Devuelve cómo ver lo que enseñan sus capacidades. */
  inSession(): () => ReturnType<typeof readAs> {
    const { capabilities } = sessionOf(this.game).ctx;
    const [duel, party, battle] = [capabilities.get(DUO_BATTLE), capabilities.get(PARTY), capabilities.get(BATTLE)];
    if (isUnavailable(duel) || isUnavailable(party) || isUnavailable(battle)) throw new Error('No está');
    this.duel = duel as Duel;
    return () => readAs(party, battle);
  }
  /** Salen los cuatro: el primero de cada mitad. */
  fielded(): void {
    const { version } = this.game;
    this.game.set(version.battlerPositions, [0, 1, 2, 3]);
    this.game.set(version.battlerSlots, new Uint8Array(Uint16Array.of(0, 0, 3, 3).buffer));
    [0, 2].forEach((i) => this.game.word(version.battlers + i * 0x58 + 0x48, new DataView(this.slot(i ? 3 : 0).buffer).getUint32(0, true)));
  }
  /** Un entrenador reta al jugador, y el juego lo retiene. */
  challenged(...trainers: number[]): void {
    this.frame();
    this.game.word(RAM.battleFlags, FLAG.trainer | (trainers.length > 1 ? FLAG.double | FLAG.twoTrainers : 0));
    this.game.set(this.game.version.opponents, new Uint8Array(Uint16Array.of(trainers[0], trainers[1] ?? 0).buffer));
    this.game.set(RAM.foes, teamOf(mon(0x50, { level: 10 }), null, null, trainers.length > 1 ? mon(0x51, { level: 10 }) : mon(0x52, { level: 9 })));
    this.set('held', 1);
    this.frame();
  }
}

const readAs = (party: ReturnType<typeof partyReader>, battle: ReturnType<typeof battleReader>) => {
  const [team, now] = [party.read(), battle.read()];
  if (isUnavailable(team) || isUnavailable(now) || !now.player) throw new Error('No se lee');
  return { party: team.mons.map((m) => m.pid), mine: now.player.mons.map((m) => m.pid), active: now.player.active };
};

let side: Side;
const TEAM_A = () => [mon(1), mon(2, { hp: 0 }), mon(3), mon(4), mon(5)];
const hello = (from: number) => helloPacket(from, { name: OTHER_NAME, girl: true, mons: [mon(0x11), mon(0x12)] });
const types = (packets: DuoPacket[]) => packets.map(({ type }) => type);

beforeEach(() => {
  side = new Side(...TEAM_A());
});

describe('sin combate', () => {
  test('sin pareja no se toca el juego', () => {
    side.frame();
    expect([side.game.codeWrites, side.duel.phase(), side.duel.available()]).toEqual([0, 'idle', true]);
  });
  test('con pareja, el código se pone y queda armado', () => {
    side.duel.expect(true);
    side.frame();
    expect([side.game.u32(CODE_AT) !== 0xffff_ffff, side.word('armed')]).toEqual([true, 1800]);
    side.duel.expect(false);
    side.frame();
    expect(side.word('armed')).toBe(0);
  });
  test('en otro programa, o sin nadie que pueda luchar, se dice', () => {
    side.game.party([mon(1, { hp: 0 })]);
    expect(side.duel.available()).toMatchObject({ unavailable: true, reason: texts.es.noneAble });
    side = new Side(...TEAM_A());
    side.game.set(side.game.version.functions.initBattle + 8, [1, 2]);
    side.duel.expect(true);
    side.frame();
    expect([side.duel.available(), side.game.codeWrites]).toEqual([expect.objectContaining({ reason: texts.es.noDuo }), 0]);
  });
});

describe('un combate retenido', () => {
  beforeEach(() => side.duel.expect(true));
  test('dice quién reta', () => {
    side.challenged(YOUNGSTER, LASS);
    expect(side.duel.phase()).toBe('challenged');
    expect(side.duel.challenge()).toMatchObject({ trainers: [YOUNGSTER, LASS], names: ['A', 'B'] });
  });
  test('a solas, sigue el del juego', () => {
    side.challenged(YOUNGSTER);
    side.duel.fightAlone();
    side.frame();
    expect([side.duel.phase(), side.word('held')]).toEqual(['busy', 0]);
  });
  test('el de un sitio con otras reglas se suelta', () => {
    side.frame();
    side.game.word(RAM.battleFlags, FLAG.trainer | 0x100); // la Torre Batalla
    side.game.set(side.game.version.opponents, [YOUNGSTER & 0xff, YOUNGSTER >> 8]);
    side.set('held', 1);
    side.frame();
    expect([side.duel.challenge(), side.word('held')]).toEqual([null, 0]);
  });
  test('uno junto a Máximo que se suelta no deja el equipo en tres', () => {
    side.frame();
    side.game.word(RAM.battleFlags, FLAG.trainer | 0x100);
    side.game.set(side.game.version.opponents, [YOUNGSTER & 0xff, YOUNGSTER >> 8]);
    side.set('held', 2);
    side.frame();
    expect(side.duel.challenge()).toBeNull();
    // Del cuarto hueco en adelante solo puede luchar el quinto.
    side.game.party([...[1, 2, 3, 4].map((pid) => mon(pid, { hp: 0 })), mon(5)]);
    expect(side.duel.available()).toBe(true);
  });
  test('si se carga un estado de antes, el reto ya no vale', () => {
    side.challenged(YOUNGSTER);
    side.set('held', 0);
    side.frame();
    expect(side.duel.phase()).toBe('idle');
  });
  test('si el otro se va, o manda algo que no se puede usar, se pelea a solas', () => {
    for (const leave of [() => side.duel.partnerGone(), () => void side.frame({ from: 1, type: PACKET.answer, data: new Uint8Array(3) })]) {
      side.challenged(YOUNGSTER, LASS);
      side.duel.fightTogether();
      side.frame();
      leave();
      side.frame();
      expect(side.duel.outcome()).toMatchObject({ result: 'void', trainers: [YOUNGSTER, LASS] });
      expect([side.back > 0, side.duel.phase()]).toEqual([true, 'busy']);
      side.game.inBattle(false);
    }
  });
});

describe('el juego del retado', () => {
  /** Hasta que los dos luchan. */
  const fight = () => {
    side.duel.expect(true);
    side.challenged(YOUNGSTER, LASS);
    side.duel.fightTogether();
    side.frame();
    const sent = [...side.frame(hello(1)), ...side.frame(), ...side.frame()];
    side.frame({ from: 1, type: PACKET.ready, data: new Uint8Array() });
    return sent;
  };

  test('mete a los tres primeros que pueden, con los del otro detrás', () => {
    const sent = fight();
    expect(types(sent)).toEqual([PACKET.hello, PACKET.speech, PACKET.teams]);
    const { ours, single } = readTeams(sent[2].data);
    const pids = Array.from({ length: TEAM }, (_, i) => new DataView(ours.buffer, ours.byteOffset).getUint32(i * PK3_PARTY_SIZE, true));
    expect([pids, single]).toEqual([[1, 3, 4, 0x11, 0x12, 0], false]);
    expect(side.hps()).toHaveLength(6);
    const shared = side.duel.sharing()!;
    expect([shared.count, shared.side, shared.team.u32(side.game.version.party + PK3_PARTY_SIZE)]).toEqual([5, 0, 2]);
  });

  test('su equipo y su bando son los suyos, también con los del otro detrás', () => {
    fight();
    side.fielded();
    expect(side.shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('con las capacidades de la sesión, lo mismo', () => {
    const shown = side.inSession();
    fight();
    side.fielded();
    expect(shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('mientras se prepara, su equipo sigue entero', () => {
    side.duel.expect(true);
    side.challenged(YOUNGSTER, LASS);
    side.duel.fightTogether();
    side.frame();
    side.frame(hello(1));
    side.game.inBattle(true);
    expect([side.game.u32(RAM.battleFlags) & FLAG.partner, side.party()]).toEqual([FLAG.partner, [1, 2, 3, 4, 5]]);
  });

  test('manda las órdenes, y le da al juego lo que elige el otro', () => {
    fight();
    side.game.set(OUT.at + OUT.head, [0x81, 2, 0, 0, 0, 0, 1, 0, 18, 0, 0, 0]);
    side.game.word(OUT.at, 12);
    expect(types(side.frame())).toEqual([PACKET.orders]);
    expect(side.game.u32(OUT.at)).toBe(0);
    side.frame({ from: 1, type: PACKET.answer, data: Uint8Array.of(33, 0, 1, 0, 0, 0, 0, 0) });
    expect([side.word('reply'), side.word('reply1')]).toEqual([1, 0x0001_0021]);
  });

  /** Ha caído uno de nivel 35 contra el primero, y el combate ha acabado. */
  const finish = (won: boolean) => {
    side.game.set(OUT.at + OUT.head, [0x03, 1, 0, 0, 0, 0, 8, 0, INTERNAL & 0xff, INTERNAL >> 8, 35, 0b1, 0b11_1111, 0, 0, 0]);
    side.game.word(OUT.at, 16);
    side.frame();
    side.game.set(side.game.version.party, mon(1, { hp: 7 }));
    side.game.set(RAM.outcome, [won ? 1 : 2]);
    if (won) side.money += 500;
    side.over = true;
    const sent: DuoPacket[] = [];
    for (let i = 0; i < 20; i++) sent.push(...side.frame());
    return sent;
  };

  test('al ganar, recupera su equipo con lo que les ha pasado, y gana cada uno lo suyo', () => {
    side.asked.percent = 50;
    fight();
    const sent = finish(true);
    expect(readEnd(sent.find(({ type }) => type === PACKET.end)!.data)).toEqual({ won: true, prize: 500 });
    // 60 × 35 / 7 = 300, la mitad más por ser de un entrenador; los demás, la mitad.
    expect(side.duel.outcome()).toMatchObject({
      result: 'won',
      prize: 500,
      exp: [
        { name: 'UNO1', exp: 450 },
        { name: 'UNO3', exp: 225 },
        { name: 'UNO4', exp: 225 },
        { name: 'UNO5', exp: 225 },
      ],
    });
    expect(side.hps()).toEqual([7, 0, 40, 40, 40]);
    expect([side.duel.phase(), side.duel.sharing(), side.money]).toEqual(['idle', null, 3500]);
    expect(side.game.u32(RAM.battleFlags) & (FLAG.multi | FLAG.partner)).toBe(0); // si no, PARTY daría solo los tres primeros
  });

  test('lo que se cambia durante el combate se devuelve al acabar', () => {
    const { putBuffer } = side.game.version.functions;
    const before = side.raw(putBuffer, 8);
    fight();
    expect(side.raw(putBuffer, 8)).not.toEqual(before);
    finish(false);
    expect([side.raw(putBuffer, 8), side.duel.outcome()]).toEqual([before, expect.objectContaining({ result: 'lost', prize: 0 })]);
  });

  test('una sesión que se corta a medias la arregla la siguiente', () => {
    const { putBuffer } = side.game.version.functions;
    const before = side.raw(putBuffer, 8);
    fight();
    const next = new Duel(
      { memory: side.game.memory, region: 'main', version: side.game.version, texts: texts.es },
      { code: {} as never, asked: () => side.asked },
    );
    next.expect(true);
    next.exchange([]);
    expect(side.raw(putBuffer, 8)).toEqual(before);
  });

  test('sube de nivel, aprende lo que le cabe y pregunta por lo demás', () => {
    const full = [33, 45, 1, 2].map((id) => ({ id, pp: 10 }));
    side.game.party([mon(1, { exp: 21 ** 3 - 1, moves: full }), mon(3, { exp: 21 ** 3 - 1 })]);
    side.asked.percent = 100;
    fight();
    side.game.set(side.game.version.party, mon(1, { exp: 21 ** 3 - 1, moves: full }));
    side.game.set(OUT.at + OUT.head, [0x03, 1, 0, 0, 0, 0, 8, 0, INTERNAL & 0xff, INTERNAL >> 8, 35, 0b1, 0b11_1111, 0, 0, 0]);
    side.game.word(OUT.at, 16);
    side.game.set(RAM.outcome, [1]);
    side.frame();
    side.over = true;
    for (let i = 0; i < 20; i++) side.frame();
    expect(side.duel.outcome()!.levels).toEqual([
      { name: 'UNO1', level: 21 },
      { name: 'UNO3', level: 21 },
    ]);
    expect(side.duel.moves()).toEqual([{ pid: 1, name: 'UNO1', move: 29, knows: [33, 45, 1, 2] }]);
    side.duel.learn(1, 29, 2);
    side.frame();
    side.frame();
    const knows = (i: number) => {
      const moves: number[] = [];
      editPk3(side.slot(i), (plain) => [0, 1, 2, 3].forEach((k) => moves.push(plain.getUint16(PK3.moves + k * 2, true))));
      return moves;
    };
    expect([knows(0), knows(1), side.duel.moves()]).toEqual([[33, 45, 29, 2], [33, 29, 0, 0], []]);
  });

  test('si se gana sin nadie en pie, el primero se queda con 1 PS', () => {
    side.game.party([mon(1)]);
    fight();
    side.game.set(side.game.version.party, mon(1, { hp: 0 }));
    side.game.set(RAM.outcome, [1]);
    side.over = true;
    for (let i = 0; i < 20; i++) side.frame();
    expect(side.hps()).toEqual([1]);
  });
});

describe('el juego del compañero', () => {
  const challenge = { trainers: [YOUNGSTER, LASS], names: ['A', 'B'], intro: { transition: 5, music: 0 } };
  const teams = () =>
    teamsPacket({
      environment: 1,
      scene: 0,
      single: false,
      ours: teamOf(mon(0x11), null, null, mon(1), mon(3), mon(4)),
      foes: teamOf(mon(0x50), null, null, mon(0x51)),
    });
  const join = () => {
    side.duel.expect(true);
    side.frame();
    side.duel.join(challenge);
    return [...side.frame(), ...side.frame(), ...side.frame()];
  };
  const fight = () => {
    const sent = join();
    side.game.inBattle(true);
    sent.push(...side.frame(hello(0), speechPacket([Uint8Array.of(0xbb, 0xff), Uint8Array.of(0xff)]), teams()));
    for (let i = 0; i < 4; i++) sent.push(...side.frame());
    return sent;
  };

  test('tapa su mapa con la entrada del otro, y recibe los dos equipos', () => {
    const sent = fight();
    expect(side.started).toEqual([[expect.any(Number), 5, 0]]);
    expect(types(sent)).toEqual([PACKET.hello, PACKET.ready]);
    expect([side.duel.phase(), side.duel.sharing()?.side, side.duel.sharing()?.count]).toEqual(['fighting', 1, 5]);
    expect(side.raw(side.game.version.party, 4)).toEqual(mon(0x11).slice(0, 4));
  });

  test('su equipo es el suyo, y su bando, los tres últimos huecos', () => {
    fight();
    side.fielded();
    expect(side.shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('con las capacidades de la sesión, lo mismo', () => {
    const shown = side.inSession();
    side.duel.expect(true);
    side.challenged(YOUNGSTER, LASS);
    side.duel.fightBeside(challenge);
    for (let i = 0; i < 3; i++) side.frame();
    side.frame(hello(0), speechPacket([Uint8Array.of(0xbb, 0xff), Uint8Array.of(0xff)]), teams());
    for (let i = 0; i < 4; i++) side.frame();
    side.fielded();
    expect(shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('al ganar cobra el premio y su experiencia, y recupera su equipo', () => {
    fight();
    side.frame({
      from: 0,
      type: PACKET.orders,
      data: Uint8Array.of(0x03, 1, 0, 0, 0, 0, 8, 0, INTERNAL & 0xff, INTERNAL >> 8, 35, 0b1000, 0b11_1111, 0, 0, 0),
    });
    side.frame(endPacket(true, 500));
    side.over = true;
    for (let i = 0; i < 20; i++) side.frame();
    expect(side.duel.outcome()).toMatchObject({ result: 'won', prize: 500, exp: [{ name: 'UNO1', exp: 450 }] });
    expect([side.money, side.hps()]).toEqual([3500, [40, 0, 40, 40, 40]]);
  });

  test('si el retado se va, vuelve a su mapa', () => {
    fight();
    side.duel.partnerGone();
    side.frame();
    expect([side.back, side.duel.outcome()?.result, side.duel.phase() === 'fighting']).toEqual([1, 'void', false]);
  });

  test('no se une a un combate que no existe', () => {
    side.duel.expect(true);
    side.frame();
    for (const trainers of [[0], [9999], [], [YOUNGSTER, 9999]]) side.duel.join({ trainers, names: [] });
    expect(side.duel.phase()).toBe('idle');
  });
});
