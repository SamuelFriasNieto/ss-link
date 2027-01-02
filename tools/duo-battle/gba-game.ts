// Uno de los dos juegos de gba.ts, en su propio proceso (ADR 0005). Usa el motor tal como la app: la capacidad DUO_BATTLE.
import { isUnavailable } from '@ss-link/core';
import {
  BATTLE,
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
} from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compareEmeraldSaves, emeraldBattle, emeraldPlay, swapEmeraldTrainer } from '../engines';
import { half, openSave } from '../emerald/travel';

export type WirePacket = [from: number, type: number, data: string];
/** Uno del equipo: lo que no se dice, de un Zigzagoon corriente. */
export type Mon = Partial<PartyMon> & { exp?: number };
export type Order =
  | { op: 'boot'; team: Mon[]; share?: number; cap?: number }
  | { op: 'expect'; partner: boolean }
  /** Provoca el combate: `one`, hablando con el primer entrenador; `two`, poniéndose donde lo ven dos a la vez. */
  | { op: 'provoke'; who: 'one' | 'two' }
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
  onField: boolean;
  /** En el combate, con una pantalla suya delante: la del equipo. */
  menu: boolean;
  /** Lo que lee `BATTLE`: los PS de los suyos, quién está en el campo, y de los rivales, especie, nivel, PS y movimientos. */
  battle: { mine: string; active: string; foes: string[]; foeLevels: string[] } | null;
  /** Lo que lee `PARTY`. */
  party: string;
}
export interface State {
  at: { map: number; x: number; y: number };
  team: { pid: number; species: number; level: number; hp: number; maxHp: number; exp: number; moves: number[] }[];
  money: number;
}

const [source, outDir, save, by] = process.argv.slice(2);
const ZIGZAGOON = 263;
/** El primer entrenador de la Ruta 102. */
const YOUNGSTER = 318;
const ROUTE_102 = 0x0011;
/** Los que ven a la vez al jugador, por su número en el mapa, y dónde. */
const TWO = { people: [3, 9], at: { x: 36, y: 14 } } as const;
const MONEY = { at: 0x490, key: 0xac };
const SIZE = 6;

/** La ROM, o una copia con ese entrenador en el sitio del primero de la Ruta 102. */
function romWith(trainer: number): string {
  if (!trainer) return source;
  const work = mkdtempSync(join(tmpdir(), 'ss-duo-gba-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const rom = new Uint8Array(readFileSync(source));
  swapEmeraldTrainer(rom, YOUNGSTER, trainer);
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
  const { game, player, view, u32, write, inSave, arrive } = await openSave(romPath, outDir, save, () => frame());
  const { emu } = game;
  arrive(ROUTE_102);
  player.knowField();
  const [duel, battle, party] = [game.capability(DUO_BATTLE), game.capability(BATTLE), game.capability(PARTY)];
  const [share, cap] = [game.capability(EXP_SHARE), game.capability(LEVEL_CAP)];
  let options: { share?: number; cap?: number } = {};
  frame = () => {
    share.share(options.share ?? 0);
    cap.apply(options.cap ?? null);
    for (const { from, type, data } of duel.exchange(received.splice(0))) out.push([from, type, Buffer.from(data).toString('base64')]);
    outcome ??= duel.outcome();
  };
  let state: Uint8Array | null = null;
  let saved: Uint8Array | null = null;
  /** La rutina que dibuja el combate. */
  let [fightScreen, inFight] = [0, 0];

  const money = () => (u32(u32(emeraldPlay.block) + MONEY.at) ^ u32(u32(emeraldPlay.block + 4) + MONEY.key)) >>> 0;
  const team = (): State['team'] =>
    Array.from({ length: view(emeraldPlay.partyCount, 1).getUint8(0) }, (_, i) => {
      const raw = emu.read('main', { address: emeraldPlay.party + i * PK3_PARTY_SIZE, length: PK3_PARTY_SIZE })!.raw;
      const mon = decodePartyPk3(raw)!;
      let exp = 0;
      editPk3(raw, (plain) => (exp = plain.getUint32(PK3.exp, true)));
      return { pid: mon.pid, species: mon.species, level: mon.level, hp: mon.hp, maxHp: mon.maxHp, exp, moves: mon.moves.map((m) => m.id) };
    });
  const encode = ({ exp, ...mon }: Mon) =>
    editPk3(
      encodePartyPk3(
        partyMon({ pid: 0x999, species: ZIGZAGOON, nickname: 'PRUEBA', level: 20, hp: 300, maxHp: 300, ability: 53, moves: [{ id: 33, pp: 35 }], ...mon }),
      ),
      (plain) => plain.setUint32(PK3.exp, exp ?? (mon.level ?? 20) ** 3, true),
    )!;
  const side = (s?: BattleSide) => (s ? s.mons.map((m) => `${m.species} ${m.hp}`).join(', ') : '');

  const obey = (o: Order): unknown => {
    switch (o.op) {
      case 'boot': {
        options = { share: o.share, cap: o.cap };
        const all = new Uint8Array(SIZE * PK3_PARTY_SIZE);
        o.team.forEach((mon, i) => all.set(encode(mon), i * PK3_PARTY_SIZE));
        write(emeraldPlay.party, all);
        write(emeraldPlay.partyCount, Uint8Array.of(o.team.length));
        // Con la octava medalla obedece cualquiera; las demás suben las características, y no hacen falta.
        inSave(emeraldBattle.lastBadge.at, Uint8Array.of(emeraldBattle.lastBadge.bit));
        player.run(10);
        return null;
      }
      case 'expect':
        duel.expect(o.partner);
        player.run(10);
        return duel.available();
      case 'provoke': {
        const held = () => duel.phase() !== 'idle';
        if (o.who === 'two') {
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
      case 'step': {
        for (const [from, type, data] of o.packets) received.push({ from, type, data: new Uint8Array(Buffer.from(data, 'base64')) });
        player.run(o.frames, ...o.keys);
        const fight = battle.read();
        const mine = party.read();
        // Al principio aún es la que lo prepara.
        if (isUnavailable(fight)) fightScreen = inFight = 0;
        else if (fight.player?.active.length && (inFight += o.frames) > 300) fightScreen ||= u32(emeraldPlay.screen);
        const now = {
          out: out.splice(0),
          phase: duel.phase(),
          challenge: duel.challenge(),
          outcome,
          onField: player.onField,
          menu: fightScreen !== 0 && !isUnavailable(fight) && u32(emeraldPlay.screen) !== fightScreen,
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
        return duel.fightTogether(o.settings, o.level);
      case 'alone':
        return duel.fightAlone();
      case 'gone':
        return duel.partnerGone();
      case 'join':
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
      case 'learn': {
        const [asks] = duel.moves();
        if (asks) duel.learn(asks.pid, asks.move, o.instead);
        return asks ?? null;
      }
      case 'state':
        return { at: player.place, team: team(), money: money() } satisfies State;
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
  process.on('message', ({ id, order }: { id: number; order: Order }) => {
    try {
      process.send!({ id, result: obey(order) ?? null });
    } catch (e) {
      game.shot('parado');
      process.send!({ id, error: (e as Error).stack });
    }
  });
  process.on('disconnect', () => process.exit());
  process.send!({ id: 0, result: null });
}
void main().catch((e: Error) => process.send!({ id: 0, error: e.stack }));
