// Un juego de mentira con la app encima, para los combates en pareja y los de entre jugadores.
import { isUnavailable } from '@ss-link/core';
import { BATTLE, DUO_BATTLE, type DuoPacket, editPk3, encodePartyPk3, type PartyMon, PARTY, PK3, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { battleReader } from '../battle';
import { Duel } from '../duo-battle/duel';
import { ballTexts, FLAG, IN, NAME, RAM, SCRIPTS, type Tables, type Word, wordAt } from '../duo-battle/program';
import { TEAM } from '../duo-battle/wire';
import { program as layout } from '../game';
import { partyReader } from '../readers';
import { texts } from '../texts';
import { BLOCK1, BLOCK2, sessionOf } from './fake-game';
import { FakeMap, MAP } from './fake-map';

const ROM = 0x0800_0000;
const [TEXTS, WILDS] = [0x0869_0000, 0x086a_0000];
/** El guion de una captura, al que apunta `throwBall` en `FakeMap`, y por dónde acaba. */
export const [GAME_SCRIPT, AFTER_CATCH] = [0x0870_5000, 0x0870_5800];
const [TRAINERS, MONS, SPECIES, CURVES, EVOLUTIONS, LEARNSETS, LEARNED, MOVES] = [
  0x0860_0000, 0x0861_0000, 0x0862_0000, 0x0863_0000, 0x0864_0000, 0x0866_0000, 0x0867_0000, 0x0868_0000,
];
const [OWNER, MONEY_KEY] = [0x1234_5678, 0x5555_aaaa];
export const [YOUNGSTER, LASS] = [318, 333];
export const OTHER_NAME = Uint8Array.of(0xbb, 0xbc, 0xff, 0, 0, 0, 0, 0);
/** La especie 263 (la 288 del juego) da 60 por nivel partido por 7, y un punto de velocidad. */
export const [ZIGZAGOON, INTERNAL] = [263, 288];

export const mon = (pid: number, more: Partial<PartyMon> & { exp?: number } = {}) => {
  const { exp = (more.level ?? 20) ** 3, ...rest } = more;
  const raw = encodePartyPk3(partyMon({ pid, species: ZIGZAGOON, nickname: `UNO${pid}`, level: 20, hp: 40, maxHp: 50, moves: [{ id: 33, pp: 35 }], ...rest }));
  return editPk3(raw, (plain) => {
    plain.setUint32(PK3.trainerId, OWNER, true);
    plain.setUint32(PK3.exp, exp, true);
  })!;
};
export const teamOf = (...mons: (Uint8Array | null)[]) => {
  const raw = new Uint8Array(TEAM * PK3_PARTY_SIZE);
  mons.forEach((m, i) => m && raw.set(m, i * PK3_PARTY_SIZE));
  return raw;
};

/** Un juego con su app. `tick` hace lo que haría el juego en un fotograma con lo que le pide `Duel`. */
export class Side {
  readonly game = new FakeMap();
  duel: Duel;
  time = 0;
  back = 0;
  asked = { percent: 0, cap: null as number | null };
  started: number[][] = [];
  /** Lo que ha vuelto a la bolsa. */
  added: number[][] = [];
  /** El combate del reto empieza en este fotograma. */
  private opens = false;
  /** Fotogramas que le quedan al jugador sin poder moverse. */
  holding = 0;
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
    game.word(ROM + namedAt.battleStrings, TEXTS);
    ballTexts({ texts: TEXTS } as Tables).forEach((text, i) => {
      game.word(text, TEXTS + 0x1000 + i * 0x10);
      game.set(TEXTS + 0x1000 + i * 0x10, [0xbb, NAME.escape, [NAME.player, NAME.left][i], 0xff]);
    });
    game.word(ROM + namedAt.wild, WILDS);
    game.set(WILDS, [0, MAP.north, 0, 0, ...new Array(16).fill(0), 0xff, 0xff]);
    game.word(WILDS + 4, WILDS + 0x100);
    game.word(WILDS + 0x104, WILDS + 0x200);
    for (let i = 0; i < 12; i++) game.set(WILDS + 0x200 + i * 4, [9, 10, INTERNAL & 0xff, INTERNAL >> 8]);
    game.word(GAME_SCRIPT + SCRIPTS.caught.end, AFTER_CATCH);
    game.set(BLOCK2, OTHER_NAME);
    game.saved(0x0a, new Uint8Array(Uint32Array.of(OWNER).buffer), 2);
    game.saved(0xac, new Uint8Array(Uint32Array.of(MONEY_KEY).buffer), 2);
    this.money = 3000;
    game.party(team);
    game.memory.checkpoint = () =>
      ({
        back: () => {
          this.back += 1;
          if (this.word('versus')) this.game.inBattle(false);
          return true;
        },
        release: () => {},
      }) as never;
    const code = {
      install: () => true,
      running: () => false,
      hold: () => void (this.holding = 2),
      letGo: () => void (this.holding = 0),
      start: ({ func, args }: { func: number; args: number[] }) => {
        this.started.push([func, ...args]);
        if (func === this.game.version.functions.monStats) this.grow(args[0]);
        else if (args[1] === 0) this.opens = true;
        return true;
      },
    };
    this.duel = new Duel(
      { memory: game.memory, region: game.memory.regions()[0].name, version: game.version, texts: texts.es },
      { code: code as never, asked: () => this.asked, now: () => this.time },
    );
  }
  reading = () => ({ memory: this.game.memory, region: this.game.memory.regions()[0].name, version: this.game.version, texts: texts.es });
  /** Lo que enseñan `PARTY` y `BATTLE`: de quiénes, y quiénes luchan. */
  private readonly readers = () => {
    const game = this.reading();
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
  /** Un fotograma de un reto: como en la app, los dos pasan por `Duel`. */
  versus(received: readonly DuoPacket[] = []): DuoPacket[] {
    this.time += 16;
    const out = [...this.duel.exchange([]), ...this.duel.player.exchange(received)];
    this.tick();
    return out;
  }
  private tick(): void {
    this.holding = Math.max(0, this.holding - 1);
    this.game.word(IN.at, 0); // las órdenes, ya hechas
    if (this.opens) {
      this.opens = false;
      this.game.inBattle(true);
    }
    // En cuanto se suelta, el juego ve un combate por cable.
    const { battleFlags } = this.game.version;
    if (this.word('versus') && this.word('keep') && !this.word('stop')) this.game.word(battleFlags, this.game.u32(battleFlags) | this.word('versus'));
    if (this.word('versus') && this.game.u32(RAM.routine) === (this.game.version.functions.finishBattle | 1)) this.over = true;
    if (this.word('release')) {
      this.set('held', 0);
      this.set('release', 0);
      this.game.inBattle(true);
    }
    this.set('stopped', this.word('stop') ? 1 : 0);
    this.set('kept', this.over && this.word('keep') ? 1 : 0);
    if (this.over && !this.word('keep')) {
      this.game.inBattle(false);
      this.game.word(RAM.routine, 0);
      if (this.word('versus')) this.over = false;
    }
    const func = this.word('func') & ~1;
    if (func === this.game.version.functions.monStats) {
      this.grow(this.word('arg0'));
    }
    if (func === this.game.version.functions.createMon) this.game.set(this.word('arg0'), mon(0x77, { level: this.word('arg2') }));
    if (func === this.game.version.functions.addItem) this.added.push([this.word('arg0'), this.word('arg1')]);
    if (this.word('caught') && !this.word('catch')) this.set('caught', 0);
    if (func) this.set('func', 0);
  }
  /** La función del juego que pone el nivel. */
  private grow(at: number): void {
    this.game.set(at + PK3.level, [Math.floor(Math.cbrt(this.experience(at) + 0.5))]);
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
  /** Sale un salvaje al andar, y el juego lo retiene. */
  met(level = 10, change = () => {}): void {
    this.frame();
    const { version } = this.game;
    this.game.word(RAM.battleFlags, 0);
    this.game.word(version.main + 8, version.functions.endWild | 1);
    this.game.set(RAM.foes, teamOf(mon(0x50, { level })));
    this.set('held', 3);
    change();
    this.frame();
  }
  balls(item: number, count: number): void {
    this.game.saved(layout.story.bag.balls.at, new Uint8Array(Uint16Array.of(item, count ^ (MONEY_KEY & 0xffff)).buffer));
  }
  get captures(): number {
    return (this.game.u32(BLOCK1 + 0x159c + 44) ^ MONEY_KEY) >>> 0;
  }
  set captures(value: number) {
    this.game.word(BLOCK1 + 0x159c + 44, value ^ MONEY_KEY);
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
