// Uno de los dos juegos de xy.ts, en su propio proceso (ADR 0005). Usa el motor tal como la app: la capacidad DUO_BATTLE.
import { isUnavailable } from '@ss-link/core';
import {
  BATTLE,
  type BattleOptions,
  type BattleResult,
  type BattleSide,
  DUO_BATTLE,
  type DuoChallenge,
  type DuoOutcome,
  type DuoPacket,
  type DuoPhase,
  type DuoSettings,
  EXP_SHARE,
  LEVEL_CAP,
  PLAYER_BATTLE,
  type PlayerStatus,
  POKEDEX,
  REPEL,
  type WirePokemon,
} from '@ss-link/family-pokemon';
import { n3dsSystem, programTails } from '@ss-link/system-3ds';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  allowMegaXY,
  bringXY,
  challengeXY,
  compareSaves,
  duoReadyXY,
  editTeamXY,
  fillTeamXY,
  firstItemXY,
  moneyXY,
  programInXY,
  progressXY,
  repelStepsXY,
  scenesXY,
  trainerIdXY,
  weakenFoesXY,
} from '../engines';
import { inputState } from '../headless/input';
import { png } from '../headless/png';
import type { FriendPanelMsg, FriendPanelRequest } from '../../packages/features/friend-panel/src/messages';
import { closeGame, play } from '../n3ds/play';
import { traveller } from '../n3ds/travel';
import { type App, openApp } from './app';
import type { Meet, Moment } from './xy-league';

/** Cómo empieza el equipo: gana de un golpe, a los dos rivales o a uno; todos en pie, y caen de uno; con uno solo en pie, que cae en el primer turno o que gana; con uno que megaevoluciona;
 * o con uno a punto de subir de nivel, que aprende con sitio o sin él, o evoluciona. */
export type Team = 'strong' | 'tackle' | 'weak' | 'one-weak' | 'lone' | 'mega' | keyof typeof PUPILS;
export type WirePacket = [from: number, type: number, data: string];
export type Order =
  | { op: 'boot'; team: Team; size: number; share?: number; cap?: number; veteran?: number }
  /** `wild`: y puede unirse ya a unos salvajes. */
  | { op: 'expect'; partner: boolean; wild?: boolean }
  /** `sky`: un combate aéreo, con un solo Pokémon que vuela, en ese hueco. */
  | { op: 'challenge'; trainers: number[]; ally?: number; sky?: { flyer: number } }
  /** Pasea por la hierba hasta que sale un salvaje. */
  | { op: 'grass' }
  /** Si puede unirse ya a unos salvajes, y anular los que esperan. */
  | { op: 'wildReady' | 'drop' }
  /** El primer objeto de la mochila. */
  | { op: 'item'; id: number }
  /** Los pasos que le quedan a un Repelente. */
  | { op: 'repel'; steps: number }
  /** Va a un mapa, con la historia en ese momento, y hace que allí le reten. */
  | { op: 'scene'; map: number; meet: Meet; moment?: Moment }
  /** Las dos mitades de `scene`. */
  | { op: 'travel'; map: number; moment?: Moment }
  | { op: 'tread'; how: Meet }
  /** Pone una marca de la partida, o dice si está. */
  | { op: 'mark' | 'marked'; flag: number }
  /** Otro número de entrenador: con la misma partida en los dos lados, no son el mismo jugador. */
  | { op: 'stranger' }
  /** El panel de amigos de la app, con la sala (tools/duo-battle/app.ts): desde aquí, los combates los lleva él. */
  /** `onMap`: también los amigos en el mapa. */
  | { op: 'app'; url: string; name: string; onMap?: boolean }
  | { op: 'enter'; code: string }
  | { op: 'panel' }
  | { op: 'click'; request: FriendPanelRequest }
  | { op: 'step'; frames: number; keys: string[]; tap?: [number, number]; packets: WirePacket[] }
  /** Los ajustes de los combates a solas (ADR 0047), y el nivel de este jugador. */
  | { op: 'solo'; settings: DuoSettings }
  | { op: 'level' }
  /** Los retos entre jugadores (ADR 0058): preguntar si se puede, reservar el mapa, prepararlo y empezar, y que se vaya este o el otro. */
  | { op: 'status' | 'reserve' | 'surrender' | 'left' }
  | { op: 'versus'; side: 0 | 1; options: BattleOptions; team: WirePokemon[] }
  | { op: 'money'; value: number }
  | { op: 'together'; settings?: DuoSettings; level?: number }
  | { op: 'alone' }
  | { op: 'gone' }
  | { op: 'weaken' }
  | { op: 'join' | 'beside'; challenge: DuoChallenge }
  | { op: 'state' }
  /** El primero que espera aprender un movimiento, si lo hay, olvida el de ese hueco. */
  | { op: 'learn'; instead: number }
  | { op: 'saveState' }
  | { op: 'loadState' }
  /** Guarda la partida con el menú del juego. Con `path`, la deja ahí. */
  | { op: 'saveGame'; path?: string }
  /** Deja ahí lo último que ha guardado el juego por su cuenta. */
  | { op: 'keepSave'; path: string }
  | { op: 'shot'; name: string };
export interface Step {
  out: WirePacket[];
  phase: DuoPhase;
  challenge: DuoChallenge | null;
  outcome: DuoOutcome | null;
  busy: boolean;
  /** Cómo ha acabado el reto. */
  versus: BattleResult | null;
  /** Lo que lee `BATTLE`: especie, forma y PS de cada uno; y de los rivales, especie, nivel y movimientos. */
  battle: { mine: string; foes: string[]; foeLevels: string[] } | null;
}
/** Lo que se ve en la app: el panel, lo que ha notificado, y cuánto manda por la sala. */
export interface Seen {
  panel: FriendPanelMsg | null;
  news: string[];
  busiest: number;
  packets: number;
}
export interface State {
  /** Dónde está en el mapa. */
  at: { x: number; y: number };
  /** `id`: su PID. */
  team: { id: number; species: number; level: number; hp: number; maxHp: number; exp: number; moves: number[] }[];
  money: number;
  map: number;
  /** Las especies que tiene en la Pokédex. */
  caught: number[];
}

const [romPath, savPath, shots] = process.argv.slice(2);
const work = mkdtempSync(join(tmpdir(), 'sslink-xy-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
/** Guardar, en la pantalla de abajo, con el menú abierto: en X e Y, y en Rubí Omega y Zafiro Alfa. */
const SAVE = { xy: [60, 180], oras: [243, 120] } as const;
/** Avalancha da a los dos de enfrente; Placaje, a uno. */
const MOVES = { strong: 157, tackle: 33, lone: 157, mega: 33 };
/** A un paso de subir: Pansear al 10, en el que aprende Incineración (510), y Fletchling al 17, en el que evoluciona. */
const PUPILS = {
  'pupil-full': { species: 513, level: 9, exp: 999, moves: [157, 10, 43, 122] },
  'pupil-room': { species: 513, level: 9, exp: 999, moves: [157, 10, 43] },
  evolves: { species: 661, level: 16, exp: 3119, moves: [157, 33, 45] },
};
const isPupil = (team: Team): team is keyof typeof PUPILS => team in PUPILS;
/** Uno que puede entrar en un combate aéreo. */
const FLETCHINDER = 662;
/** Lucario con su piedra. */
const [LUCARIO, LUCARIONITE] = [448, 673];

async function main() {
  const opened = await play(romPath, readFileSync(savPath), work);
  const { cap, ctx, onFrame, press, run, emu, image, party, rom, touch } = opened;
  const { at, goTo, held, toShop } = traveller(opened);
  const end = (await programTails(rom))!.code.from;
  const duel = cap.get(DUO_BATTLE);
  if (isUnavailable(duel)) throw new Error(duel.reason);
  const rivals = cap.get(PLAYER_BATTLE);
  if (isUnavailable(rivals)) throw new Error(rivals.reason);
  let versus = false;
  const battle = cap.get(BATTLE);
  const scenes = scenesXY(emu);
  const received: DuoPacket[] = [];
  const out: WirePacket[] = [];
  let outcome: DuoOutcome | null = null;
  let state: Uint8Array | null = null;
  let saved: Uint8Array | null = null;
  let app: App | null = null;
  onFrame(() => {
    if (app) return; // lo lleva el panel
    const mine = versus ? [] : received.splice(0);
    for (const { from, type, data } of [...duel.exchange(mine), ...(versus ? rivals.exchange(received.splice(0)) : [])])
      out.push([from, type, Buffer.from(data).toString('base64')]);
    outcome ??= duel.outcome();
  });
  const caught = () => {
    const dex = cap.get(POKEDEX);
    const all = isUnavailable(dex) ? dex : dex.caught();
    if (isUnavailable(all)) throw new Error(all.reason);
    return [...all];
  };
  const exps = () => {
    const all: number[] = [];
    editTeamXY(emu, (m) => void all.push(m.exp()));
    return all;
  };

  /** Espera a que haya leído la ROM, buscado las funciones y puesto su código en la memoria que le da la consola. */
  const ready = async () => {
    for (let i = 0; i < 300 && !duoReadyXY(emu); i++) {
      await new Promise((r) => setTimeout(r, 100));
      await run(4);
    }
    if (!duoReadyXY(emu)) return 'no ha puesto su código en el juego';
    return duel.available();
  };

  /** Sin salvajes por el camino. */
  const quietly = async (what: () => Promise<void>) => {
    const repel = cap.get(REPEL);
    const stop = onFrame(() => void (isUnavailable(repel) || repel.apply('all')));
    await what();
    stop();
    if (!isUnavailable(repel)) repel.apply('off');
  };
  const travel = (map: number, moment: Moment) =>
    quietly(async () => {
      await toShop();
      progressXY(emu).put(moment);
      await goTo(map);
      // En las salas grandes, la posición tarda en ser la de la sala.
      // Sixto, la primera vez, se presenta al entrar: se pasan sus textos.
      for (let quiet = 0, i = 0; quiet < 8 && i < 200; i++) {
        if (at().mapId === map) await press('B', 10);
        else await run(20);
        quiet = at().mapId !== map || scenes.busy() ? 0 : quiet + 1;
      }
      if (at().mapId !== map) throw new Error(`No llega: ${JSON.stringify(at())}`);
      await run(200);
    });
  /** Pisa la casilla de un guion. */
  const tread = async (tile: number) => {
    for (const way of ['UP', 'LEFT', 'RIGHT', 'DOWN', 'UP']) {
      await held([way], () => false, 30);
      await run(20);
      if (scenes.busy()) break;
      if (!scenes.bringTile(tile)) throw new Error('No está la casilla');
      await press(way, 10, 20);
      await run(30);
      if (scenes.busy()) break;
    }
  };
  /** Hace que empiece la escena de un entrenador, y sigue hasta que reta. */
  const meet = (how: Meet) =>
    quietly(async () => {
      if ('tile' in how) await tread(how.tile);
      else if ('when' in how) {
        progressXY(emu).put({ vars: [how.when] });
        for (let i = 0; i < 200 && !scenes.busy(); i++) await run(1);
      } else if (!(await bringXY(emu, end, how.talk, run))) throw new Error(`No está quien abre el guion ${how.talk}`);
      // Por el panel puede empezar solo, si la pareja ya espera ante el mismo.
      for (let i = 0; i < 200 && !['challenged', 'joining', 'fighting'].includes(duel.phase()); i++) await press('A', 14, 2);
      if (!['challenged', 'joining', 'fighting'].includes(duel.phase()))
        throw new Error(
          `No empieza ningún combate: ${JSON.stringify(at())}, ocupado ${scenes.busy()}, ${duel.phase()}, ${JSON.stringify(app?.panel()?.duo)}, ${app?.news().join(' · ')}`,
        );
    });

  const obey = async (o: Order): Promise<unknown> => {
    switch (o.op) {
      case 'boot': {
        fillTeamXY(emu, o.size);
        editTeamXY(emu, (mon, i) => {
          if (o.team === 'mega' && i === 0) mon.become(LUCARIO, LUCARIONITE);
          if (o.veteran) mon.veteran(o.veteran);
          if (o.team === 'one-weak' || o.team === 'weak') mon.hurt();
          else mon.strong(isPupil(o.team) ? 157 : MOVES[o.team]);
          if (i === 0 && isPupil(o.team)) mon.pupil(PUPILS[o.team]);
          if (i > 0 && (o.team === 'one-weak' || o.team === 'lone')) mon.faint();
        });
        if (o.team === 'mega' && !allowMegaXY(emu)) throw new Error('No hay partida en marcha');
        const limit = cap.get(LEVEL_CAP);
        if (o.cap !== undefined) onFrame(() => void (isUnavailable(limit) || limit.apply(o.cap!)));
        const share = cap.get(EXP_SHARE);
        if (o.share !== undefined) onFrame(() => void (isUnavailable(share) || share.share(o.share!)));
        await run(10);
        return null;
      }
      case 'expect':
        duel.expect(o.partner, o.wild);
        return ready();
      case 'challenge':
        if (o.sky) editTeamXY(emu, (mon, i) => i === o.sky!.flyer && mon.become(FLETCHINDER, 0));
        return challengeXY(emu, end, o.trainers, run, o.ally, !!o.sky);
      case 'grass':
        for (let i = 0; i < 120 && duel.phase() === 'idle'; i++) await press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
        return duel.phase() !== 'idle';
      case 'wildReady':
        return duel.wildReady!();
      case 'drop':
        return duel.drop!();
      case 'item':
        return firstItemXY(emu, o.id);
      case 'repel':
        return repelStepsXY(emu, o.steps);
      case 'travel':
        return travel(o.map, o.moment ?? {});
      case 'tread':
        return meet(o.how);
      case 'scene':
        await travel(o.map, o.moment ?? {});
        return meet(o.meet);
      case 'step': {
        for (const [from, type, data] of o.packets) received.push({ from, type, data: new Uint8Array(Buffer.from(data, 'base64')) });
        emu.setInput(o.tap ? inputState([], o.tap, n3dsSystem.screens) : inputState(o.keys));
        await run(o.frames);
        const fight = isUnavailable(battle) ? battle : battle.read();
        const side = (s?: BattleSide) => (s ? s.mons.map((m) => `${m.species}${m.form ? `-${m.form}` : ''} ${m.hp}`).join(', ') : '');
        const now = {
          out: out.splice(0),
          phase: duel.phase(),
          challenge: duel.challenge(),
          outcome,
          busy: scenes.busy(),
          versus: rivals.outcome(),
          battle: isUnavailable(fight)
            ? null
            : {
                mine: side(fight.player),
                foes: fight.foes.map(side),
                foeLevels: fight.foes.map((f) => f.mons.map((m) => `${m.species} ${m.level} ${m.moves.map(({ id }) => id).join('.')}`).join(', ')),
              },
        } satisfies Step;
        outcome = null;
        return now;
      }
      case 'solo':
        duel.soloSettings!(o.settings);
        return ready();
      case 'level':
        return duel.fighterLevel!();
      case 'status':
        return rivals.status() satisfies PlayerStatus;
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
        return moneyXY(emu, o.value);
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
      case 'mark':
        return progressXY(emu).put({ set: [o.flag] });
      case 'marked':
        return progressXY(emu).flag(o.flag);
      case 'stranger':
        return trainerIdXY(emu, 0x1234_5678);
      case 'app':
        duel.expect(true);
        if ((await ready()) !== true) throw new Error('No puede unirse a combates');
        app = openApp(ctx, o.url, o.name, ctx.match!.label, o.onMap);
        return null;
      case 'enter':
        return app!.join(o.code);
      case 'click':
        return app!.click(o.request);
      case 'panel':
        return { panel: app!.panel(), news: app!.news(), busiest: app!.busiest(), packets: app!.packets() } satisfies Seen;
      case 'weaken':
        return weakenFoesXY(emu);
      case 'learn': {
        const [asks] = duel.moves();
        if (asks) duel.learn(asks.pid, asks.move, o.instead);
        return asks ?? null;
      }
      case 'state':
        // En el título, como tras los créditos, no hay partida que leer.
        if (at().mapId === -1) return { team: [], money: 0, map: -1, at: { x: 0, y: 0 }, caught: [] } satisfies State;
        return {
          team: party().map(({ pid, species, level, hp, maxHp, moves }, i) => ({
            id: pid,
            species,
            level,
            hp,
            maxHp,
            exp: exps()[i],
            moves: moves.map(({ id }) => id),
          })),
          money: moneyXY(emu),
          map: at().mapId,
          at: { x: at().x, y: at().y },
          caught: caught(),
        } satisfies State;
      case 'saveState':
        return void (state = emu.saveState());
      case 'loadState':
        return emu.loadState(state!);
      case 'saveGame': {
        const was = emu.saveRam();
        await press('X', 120);
        await touch(SAVE[programInXY(emu)], 200);
        for (let i = 0; i < 6; i++) await press('A', 100);
        const now = emu.saveRam();
        if (!was || !now || Buffer.compare(was, now) === 0) throw new Error('No se ha guardado la partida');
        const before = saved;
        saved = now;
        if (o.path) writeFileSync(o.path, now);
        return before ? compareSaves(before, now, []).map(({ what }) => what) : [];
      }
      case 'keepSave':
        return writeFileSync(o.path, emu.saveRam()!);
      case 'shot': {
        await run(1);
        const frame = image();
        if (frame) png(join(shots, `${o.name}.png`), frame);
        return null;
      }
    }
  };
  process.on('message', ({ id, order }: { id: number; order: Order }) => {
    obey(order).then(
      (result) => process.send!({ id, result: result ?? null }),
      (e: Error) => process.send!({ id, error: e.stack }),
    );
  });
  process.on('disconnect', () => (closeGame(), process.exit()));
  process.send!({ id: 0, result: null });
}
void main().catch((e: Error) => process.send!({ id: 0, error: e.stack }));
