// Uno de los dos juegos de gba.ts, en su propio proceso (ADR 0005). Usa el motor tal como la app: la capacidad DUO_BATTLE.
import { isUnavailable } from '@ss-link/core';
import {
  BATTLE,
  type BattleOptions,
  type BattleResult,
  type BattleSide,
  decodePartyPk3,
  DUO_BATTLE,
  type DuoChallenge,
  type DuoOutcome,
  type DuoPacket,
  type DuoPhase,
  type DuoSettings,
  editPk3,
  encodePartyPk3,
  EXP_SHARE,
  LEVEL_CAP,
  PARTY,
  type PartyMon,
  PK3,
  PK3_PARTY_SIZE,
  PLAYER_BATTLE,
  type WirePokemon,
} from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FriendPanelRequest } from '../../packages/features/friend-panel/src/messages';
import { compareEmeraldSaves, emeraldBattle, emeraldCatch, emeraldPlay, emeraldWild, progressEmerald, replaceEmeraldTrainer } from '../engines';
import { half, openSave } from '../emerald/travel';
import { type App, openApp } from './app';
import type { Seen } from './xy-game';

export type WirePacket = [from: number, type: number, data: string];
/** Uno del equipo: lo que no se dice, de un Zigzagoon corriente. */
export type Mon = Partial<PartyMon> & { exp?: number };
export type Order =
  /** `team`: o uno de `TEAMS`. `cleared`: la partida ya ha ganado la Liga. */
  | { op: 'boot'; team: Mon[] | keyof typeof TEAMS; share?: number; cap?: number; at?: PlaceName }
  | { op: 'mark' | 'marked'; flag: number }
  /** Otro entrenador: las dos partidas salen de la misma. */
  | { op: 'stranger' }
  /** A la sala de un miembro de la Liga, o a la del pasillo de antes. Otro mapa cualquiera es la sala de Sixto. */
  | { op: 'travel'; map: number }
  /** Hasta que ese miembro le reta. */
  | { op: 'tread' }
  /** El panel de amigos de la app, con la sala (app.ts): desde aquí, los combates los lleva él. */
  | { op: 'app'; url: string; name: string; onMap?: boolean }
  | { op: 'enter'; code: string }
  | { op: 'panel' }
  | { op: 'click'; request: FriendPanelRequest }
  | { op: 'keepSave'; path: string }
  /** `wild`: además está cerca, y los salvajes también se retienen (ADR 0050). */
  | { op: 'expect'; partner: boolean; wild?: boolean }
  /** Anda por la hierba hasta que sale un salvaje. */
  | { op: 'grass' }
  /** Lo único que hay en el bolsillo de las Balls. */
  | { op: 'balls'; item: number; count: number }
  | { op: 'repel'; steps: number }
  | { op: 'wildReady' | 'drop' | 'catches' }
  /** Entre jugadores (ADR 0058). `left`: el otro se ha ido. */
  | { op: 'status' | 'reserve' | 'surrender' | 'left' }
  | { op: 'versus'; side: 0 | 1; options: BattleOptions; team: WirePokemon[] }
  | { op: 'money'; value: number }
  /** Provoca el combate: `one`, hablando con el primer entrenador; `two`, poniéndose donde lo ven dos a la vez; `facing`, con quien tiene delante; `steven`, con Máximo, eligiendo a los tres primeros. */
  | { op: 'provoke'; who: 'one' | 'two' | 'facing' | 'steven' }
  | { op: 'step'; frames: number; keys: string[]; packets: WirePacket[] }
  | { op: 'solo'; settings: DuoSettings }
  | { op: 'together'; settings?: DuoSettings; level?: number }
  | { op: 'join' | 'beside'; challenge: DuoChallenge }
  | { op: 'alone' | 'gone' | 'level' | 'state' | 'saveState' | 'loadState' | 'saveGame' | 'weaken' }
  | { op: 'learn'; instead: number }
  | { op: 'shot'; name: string };
export interface Step {
  out: WirePacket[];
  phase: DuoPhase;
  challenge: DuoChallenge | null;
  outcome: DuoOutcome | null;
  /** Cómo ha quedado uno entre jugadores. */
  versus: BattleResult | null;
  onField: boolean;
  /** Ocupado: fuera del mapa, o parado por un guion. */
  busy: boolean;
  /** En el combate, con una pantalla suya delante: la del equipo. */
  menu: boolean;
  /** Lo que lee `BATTLE`: los PS de los suyos, quién está en el campo, y de los rivales, especie, nivel, PS y movimientos. */
  battle: { mine: string; active: string; foes: string[]; foeLevels: string[] } | null;
  /** Lo que lee `PARTY`. */
  party: string;
  /** Lo que el juego le pregunta a su jugador: qué hace, o con qué ataca. Y por dónde va el cursor. */
  asks: 'action' | 'move' | null;
  cursor: number;
  /** El bolsillo que enseña la bolsa es el de las Balls. */
  onBalls: boolean;
}
/** Lo que deja una captura en la partida. */
export interface Catches {
  trainer: number;
  /** Los de la Pokédex, por su número nacional. */
  owned: number[];
  captures: number;
  balls: number;
  party: { pid: number; species: number; owner: number }[];
  boxes: { pid: number; species: number; owner: number }[];
}
export interface State {
  /** -1, en el título. */
  map: number;
  at: { map: number; x: number; y: number };
  team: { pid: number; species: number; level: number; hp: number; maxHp: number; exp: number; moves: number[] }[];
  money: number;
}

/** `map`: dónde está esa partida, si no es en la Ruta 102. */
const [source, save, outDir, by = '0', where = ''] = process.argv.slice(2);
const ZIGZAGOON = 263;
/** El primer entrenador de la Ruta 102. */
const YOUNGSTER = 318;
const ROUTE_102 = 0x0011;
/** Los que ven a la vez al jugador, por su número en el mapa, y dónde. */
const TWO = { people: [3, 9], at: { x: 36, y: 14 } } as const;
/** Sitios de la historia donde espera un combate: el mapa, la casilla, lo que tiene delante y lo que pide su guion. */
const PLACES = {
  /** Ciudad Algaria, el Centro Espacial: Máximo, ante Magno y Tatiano. */
  steven: {
    map: 0x0e0a,
    at: { x: 2, y: 8 },
    keys: ['LEFT', 'A'],
    clear: [0x35e, 0x35f],
    set: [],
    vars: [
      [0x405d, 2],
      [0x409f, 2],
    ],
  },
  /** La sala de Sixto, con la puerta ya cerrada. */
  sidney: { map: 0x1000, at: { x: 6, y: 6 }, keys: ['UP', 'A'], clear: [0x4fb, 0x4fc, 0x4fd, 0x4fe], set: [], vars: [[0x409c, 1]] },
  /** El pasillo de antes de Plubio, que reta al entrar en su sala. */
  wallace: { map: 0x1008, at: { x: 5, y: 4 }, keys: ['UP', 'UP', 'UP', 'A'], clear: [], set: [0x4fb, 0x4fc, 0x4fd, 0x4fe], vars: [[0x409c, 4]] },
} satisfies Record<string, { map: number; at: { x: number; y: number }; keys: string[]; clear: number[]; set: number[]; vars: [number, number][] }>;
export type PlaceName = keyof typeof PLACES;
/** Equipos de las pruebas por la sala: gana de un golpe, o cae al primero. */
const STRONG: Mon = { level: 60, stats: { hp: 300, atk: 900, def: 900, spa: 900, spd: 900, spe: 900 }, moves: [57, 85, 94, 89].map((id) => ({ id, pp: 40 })) };
const WEAK: Mon = { hp: 1, maxHp: 45, stats: { hp: 45, atk: 5, def: 5, spa: 5, spd: 5, spe: 5 }, moves: [{ id: 150, pp: 40 }] };
export const TEAMS = { strong: [STRONG, STRONG], 'one-weak': [WEAK] } satisfies Record<string, Mon[]>;
/** El identificador del entrenador, en el segundo bloque. */
const TRAINER_ID = 0x0a;
/** Con la sala, los fotogramas por milisegundo: más deprisa, los mensajes no dan abasto. */
const ROOM_SPEED = 0.6;
const MONEY = { at: 0x490, key: 0xac };
const SIZE = 6;

/** La ROM, o una copia en la que el primero de la Ruta 102 reta como ese entrenador. */
function romWith(trainer: number): string {
  if (!trainer) return source;
  const work = mkdtempSync(join(tmpdir(), 'ss-duo-gba-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const rom = new Uint8Array(readFileSync(source));
  replaceEmeraldTrainer(rom, YOUNGSTER, trainer);
  const copy = join(work, 'juego.gba');
  writeFileSync(copy, rom);
  return copy;
}

async function main() {
  const romPath = romWith(Number(by));
  const received: DuoPacket[] = [];
  const out: WirePacket[] = [];
  let outcome: DuoOutcome | null = null;
  let frame: () => void = () => {};
  const { game, player, view, u32, write, inSave, arrive, go } = await openSave(romPath, outDir, save, () => frame());
  const { emu } = game;
  arrive(where === 'any' ? null : ROUTE_102);
  player.knowField();
  const [duel, battle, party] = [game.capability(DUO_BATTLE), game.capability(BATTLE), game.capability(PARTY)];
  const [share, cap] = [game.capability(EXP_SHARE), game.capability(LEVEL_CAP)];
  let options: { share?: number; cap?: number } = {};
  const progress = progressEmerald(emu);
  let app: App | null = null;
  /** Los combatientes de este jugador: en el combate de otro, el tercero; y en el lado 1 de uno entre jugadores, los impares. */
  let seats = [0];
  const rivals = game.capability(PLAYER_BATTLE);
  let versus = false;
  frame = () => {
    if (app) return app.frame(); // lo lleva el panel
    share.share(options.share ?? 0);
    cap.apply(options.cap ?? null);
    const mine = versus ? [] : received.splice(0);
    for (const { from, type, data } of [...duel.exchange(mine), ...(versus ? rivals.exchange(received.splice(0)) : [])])
      out.push([from, type, Buffer.from(data).toString('base64')]);
    outcome ??= duel.outcome();
  };
  let state: Uint8Array | null = null;
  let saved: Uint8Array | null = null;
  /** La rutina que dibuja el combate. */
  let [fightScreen, inFight] = [0, 0];

  const moneyKey = () => u32(u32(emeraldPlay.block + 4) + MONEY.key);
  const money = () => (u32(u32(emeraldPlay.block) + MONEY.at) ^ moneyKey()) >>> 0;
  const team = (): State['team'] =>
    Array.from({ length: view(emeraldPlay.partyCount, 1).getUint8(0) }).flatMap((_, i) => {
      const raw = emu.read('main', { address: emeraldPlay.party + i * PK3_PARTY_SIZE, length: PK3_PARTY_SIZE })!.raw;
      const mon = decodePartyPk3(raw);
      if (!mon) return []; // mientras el juego lo prepara
      let exp = 0;
      editPk3(raw, (plain) => (exp = plain.getUint32(PK3.exp, true)));
      return [{ pid: mon.pid, species: mon.species, level: mon.level, hp: mon.hp, maxHp: mon.maxHp, exp, moves: mon.moves.map((m) => m.id) }];
    });
  const encode = ({ exp, ...mon }: Mon) =>
    editPk3(
      encodePartyPk3(
        partyMon({ pid: 0x999, species: ZIGZAGOON, nickname: 'PRUEBA', level: 20, hp: 300, maxHp: 300, ability: 53, moves: [{ id: 33, pp: 35 }], ...mon }),
      ),
      (plain) => plain.setUint32(PK3.exp, exp ?? (mon.level ?? 20) ** 3, true),
    )!;
  const side = (s?: BattleSide) => (s ? s.mons.map((m) => `${m.species} ${m.hp}`).join(', ') : '');

  const travel = (name: PlaceName) => {
    const { map, at, set, clear, vars } = PLACES[name];
    progress.put({ set, clear, vars: vars as [number, number][] });
    go(map, at);
  };
  /** Ni en los créditos ni en el título hay partida: falta la cabecera del mapa, o al arrancar de nuevo, los bloques. */
  const here = () => (u32(emeraldPlay.header) === 0 || u32(emeraldPlay.block) === 0 ? -1 : player.place.map);
  const waiting = () => ['challenged', 'joining', 'fighting'].includes(duel.phase());

  /** Con la sala, al paso de los mensajes: hay que dejarlos entrar. */
  const stroll = async (): Promise<boolean> => {
    player.toGrass();
    for (let turn = 0; turn < 600 && duel.phase() === 'idle'; turn++) {
      const before = player.frames;
      player.wander(turn);
      if (app) await new Promise((done) => setTimeout(done, (player.frames - before) / ROOM_SPEED));
    }
    return duel.phase() !== 'idle';
  };

  const obey = (o: Order): unknown => {
    switch (o.op) {
      case 'boot': {
        options = { share: o.share, cap: o.cap };
        const all = new Uint8Array(SIZE * PK3_PARTY_SIZE);
        const mons: Mon[] = typeof o.team === 'string' ? TEAMS[o.team].map((mon, i) => ({ pid: 0x1000 + i, ...mon })) : o.team;
        if (o.at) travel(o.at);
        mons.forEach((mon, i) => all.set(encode(mon), i * PK3_PARTY_SIZE));
        write(emeraldPlay.party, all);
        write(emeraldPlay.partyCount, Uint8Array.of(mons.length));
        // Con la octava medalla obedece cualquiera; las demás suben las características, y no hacen falta.
        inSave(emeraldBattle.lastBadge.at, Uint8Array.of(emeraldBattle.lastBadge.bit));
        player.run(10);
        return null;
      }
      case 'expect':
        duel.expect(o.partner, o.wild);
        player.run(10);
        return duel.available();
      case 'provoke': {
        const held = () => duel.phase() !== 'idle';
        if (o.who === 'facing') player.until('el combate', held, ['UP', 'A'], 6_000);
        else if (o.who === 'steven') {
          player.until('la elección de los tres', () => !player.onField, PLACES.steven.keys, 20_000);
          player.run(100);
          // En cada uno, su menú y «Entrar»; tras el tercero, el cursor se va solo a «Confirmar».
          for (let i = 0; i < 3; i++) for (const key of i < 2 ? ['A', 'A', 'DOWN'] : ['A', 'A']) player.tap(key, 40);
          player.until('el combate', held, ['A'], 6_000);
        } else if (o.who === 'two') {
          const block = u32(emeraldPlay.block);
          const { people, looking } = emeraldBattle;
          TWO.people.forEach((id, i) => {
            const at = Array.from({ length: people.count }, (_, n) => block + people.at + n * people.size).find((p) => view(p, 1).getUint8(0) === id)!;
            write(at + people.x, half(TWO.at.x, TWO.at.y + (i ? 1 : -1)));
            write(at + people.movement, Uint8Array.of(i ? looking.UP : looking.DOWN));
            write(at + people.sight, Uint8Array.of(1, 0));
          });
          player.until('que le vean los dos', held, ['LEFT', 'A'], 6_000);
        } else {
          player.nextTo(player.people()[0]);
          player.until('el combate', held, ['A'], 6_000);
        }
        return duel.phase();
      }
      case 'grass':
        return stroll();
      case 'balls': {
        const key = u32(u32(emeraldPlay.block + 4) + MONEY.key) & 0xffff;
        inSave(emeraldCatch.balls.at, new Uint8Array(emeraldCatch.balls.slots * 4));
        return inSave(emeraldCatch.balls.at, half(o.item, o.count ^ key));
      }
      case 'status':
        return rivals.status();
      case 'reserve':
        return rivals.reserve();
      case 'versus':
        versus = rivals.prepare(o.side, o.options, o.team);
        if (versus) rivals.start();
        return versus;
      case 'surrender':
        return rivals.surrender();
      case 'left':
        return rivals.opponentLeft();
      case 'money':
        return write(u32(emeraldPlay.block) + MONEY.at, new Uint8Array(Uint32Array.of(o.value ^ moneyKey()).buffer));
      case 'repel':
        return progress.put({ set: [], clear: [], vars: [[0x4021, o.steps]] });
      case 'wildReady':
        return duel.wildReady!();
      case 'drop':
        return duel.drop!();
      case 'catches': {
        const [one, two] = [u32(emeraldPlay.block), u32(emeraldPlay.block + 4)];
        const key = u32(two + MONEY.key);
        const { owned, balls, boxes } = emeraldCatch;
        const flags = view(two + owned.at, owned.size);
        const who = (raw: Uint8Array) => {
          const mon = decodePartyPk3(raw);
          return mon ? [{ pid: mon.pid, species: mon.species, owner: new DataView(raw.buffer, raw.byteOffset).getUint32(PK3.trainerId, true) }] : [];
        };
        const bytes = (at: number, size: number) => emu.read('main', { address: at, length: size })!.raw.slice();
        return {
          trainer: u32(two + emeraldCatch.trainer),
          owned: Array.from({ length: owned.size * 8 }, (_, i) => i).flatMap((i) => ((flags.getUint8(i >> 3) >> (i & 7)) & 1 ? [i + 1] : [])),
          captures: (u32(one + emeraldCatch.captures) ^ key) >>> 0,
          balls: view(one + balls.at + 2, 2).getUint16(0, true) ^ (key & 0xffff),
          party: Array.from({ length: view(emeraldPlay.partyCount, 1).getUint8(0) }).flatMap((_, i) =>
            who(bytes(emeraldPlay.party + i * PK3_PARTY_SIZE, PK3_PARTY_SIZE)),
          ),
          boxes: Array.from({ length: boxes.slots }).flatMap((_, i) => {
            // En la caja no van el nivel ni los PS: con cualquiera se puede leer.
            const raw = new Uint8Array(PK3_PARTY_SIZE);
            raw.set(bytes(u32(emeraldCatch.storage) + boxes.at + i * boxes.size, boxes.size));
            raw.set([1], PK3.level);
            raw.set([1, 0, 1, 0], PK3.hp);
            return who(raw);
          }),
        } satisfies Catches;
      }
      case 'step': {
        for (const [from, type, data] of o.packets) received.push({ from, type, data: new Uint8Array(Buffer.from(data, 'base64')) });
        player.run(o.frames, ...o.keys);
        const fight = battle.read();
        const mine = party.read();
        // Al principio aún es la que lo prepara.
        if (isUnavailable(fight) && player.onField) fightScreen = inFight = 0;
        else if (isUnavailable(fight)) inFight = 0;
        else if (fight.player?.active.length && (inFight += o.frames) > 300) fightScreen ||= u32(emeraldPlay.screen);
        const { orders, cursors, pocket } = emeraldCatch;
        const inVersus = (versus || app !== null) && !player.onField && duel.phase() === 'joining';
        // Con la sala no se sabe qué lado le ha tocado: lo dice el puesto.
        if (inVersus) seats = [0, 1, 2, 3].filter((i) => (view(emeraldCatch.positions + i, 1).getUint8(0) & 1) === 0);
        const seat = seats.find((s) => (u32(emeraldCatch.busy) >> s) & 1) ?? seats[0] ?? 0;
        const asked = (u32(emeraldCatch.busy) >> seat) & 1 ? view(orders.at + seat * orders.size, 1).getUint8(0) : 0;
        const asks = asked === orders.action ? 'action' : asked === orders.move ? 'move' : null;
        // Ese combate no lo lee `BATTLE`: su pantalla es la de la primera vez que pregunta.
        const facing = inVersus && rivals.outcome() === null;
        if (facing && asks) fightScreen ||= u32(emeraldPlay.screen);
        const now = {
          asks,
          cursor: view((asks === 'move' ? cursors.move : cursors.action) + seat, 1).getUint8(0),
          onBalls: view(pocket.at, 1).getUint8(0) === pocket.balls,
          out: out.splice(0),
          phase: duel.phase(),
          challenge: duel.challenge(),
          outcome,
          versus: rivals.outcome(),
          onField: player.onField,
          busy: !player.onField || progress.busy(),
          menu: fightScreen !== 0 && (facing || !isUnavailable(fight)) && u32(emeraldPlay.screen) !== fightScreen,
          battle: isUnavailable(fight)
            ? null
            : {
                mine: side(fight.player ?? undefined),
                active: fight.player?.active.join() ?? '',
                foes: fight.foes.map(side),
                foeLevels: fight.foes.map((f) => f.mons.map((m) => `${m.species} ${m.level} ${m.moves.map(({ id }) => id).join('.')}`).join(', ')),
              },
          party: isUnavailable(mine) ? mine.reason : mine.mons.map((m) => `${m.pid}:${m.hp}`).join(' '),
        } satisfies Step;
        outcome = null;
        return now;
      }
      case 'solo':
        duel.soloSettings!(o.settings);
        player.run(10);
        return duel.available();
      case 'level':
        return duel.fighterLevel!();
      case 'together':
        seats = [0];
        return duel.fightTogether(o.settings, o.level);
      case 'alone':
        return duel.fightAlone();
      case 'gone':
        return duel.partnerGone();
      case 'join':
        seats = [2];
        return duel.join(o.challenge);
      case 'beside':
        return duel.fightBeside!(o.challenge);
      case 'weaken': {
        // Los del rival, a un PS: los que esperan y los que luchan.
        for (let i = 0; i < SIZE; i++) {
          const at = emeraldPlay.party + (SIZE + i) * PK3_PARTY_SIZE;
          if (view(at + PK3.hp, 2).getUint16(0, true) > 1) write(at + PK3.hp, half(1));
        }
        return null;
      }
      case 'mark':
        return progress.put({ set: [o.flag] });
      case 'marked':
        return progress.flag(o.flag);
      case 'stranger':
        // Se llama «BB» y es la chica.
        write(u32(emeraldWild.block2), Uint8Array.of(0xbc, 0xbc, 0xff, 0, 0, 0, 0, 0, 1));
        return write(u32(emeraldWild.block2) + TRAINER_ID, half(0x5678, 0x1234));
      case 'travel':
        return travel(o.map === PLACES.wallace.map ? 'wallace' : 'sidney');
      case 'tread':
        return player.until('el combate', waiting, here() === PLACES.sidney.map ? PLACES.sidney.keys : PLACES.wallace.keys, 20_000);
      case 'app':
        if (here() === ROUTE_102 && !o.onMap) player.toGrass(); // con la sala ya en marcha, mandaría demasiado deprisa por dónde va
        duel.expect(true);
        player.run(10);
        if (duel.available() !== true) throw new Error('No puede unirse a combates');
        app = openApp(game.ctx, o.url, o.name, game.match.label, o.onMap);
        return null;
      case 'enter':
        return app!.join(o.code);
      case 'click':
        return app!.click(o.request);
      case 'panel':
        return { panel: app!.panel(), news: app!.news(), busiest: app!.busiest(), packets: app!.packets() } satisfies Seen;
      case 'keepSave':
        return writeFileSync(o.path, emu.saveRam()!);
      case 'learn': {
        const [asks] = duel.moves();
        if (asks) duel.learn(asks.pid, asks.move, o.instead);
        return asks ?? null;
      }
      case 'state':
        return { map: here(), at: player.place, team: team(), money: here() < 0 ? 0 : money() } satisfies State;
      case 'saveState':
        return void (state = emu.saveState());
      case 'loadState':
        return emu.loadState(state!);
      case 'saveGame': {
        const [before, now] = [saved, (saved = player.save())];
        return before ? compareEmeraldSaves(before, now, []).map(({ what }) => what) : [];
      }
      case 'shot':
        return void game.shot(o.name);
    }
  };
  process.on('message', async ({ id, order }: { id: number; order: Order }) => {
    try {
      const result = (await obey(order)) ?? null;
      const rest = app && order.op === 'step' ? order.frames / ROOM_SPEED : 0;
      setTimeout(() => process.send!({ id, result }), rest);
    } catch (e) {
      game.shot('parado');
      process.send!({ id, error: (e as Error).stack });
    }
  });
  process.on('disconnect', () => process.exit());
  process.send!({ id: 0, result: null });
}
void main().catch((e: Error) => process.send!({ id: 0, error: e.stack }));
