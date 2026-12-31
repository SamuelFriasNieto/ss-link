// Cambiar un Pokémon del equipo por el de otro jugador (ADR 0082). El juego se para en el mapa con una tarea nuestra
// (`code.ts`), que espera la orden: hasta entonces no se ha tocado la partida. Desde ella, todo lo hace el juego.
import type { Memory, StateLock } from '@ss-link/core';
import {
  decodePartyPk4,
  decodeText4,
  encodeText4,
  fromWire,
  isSoundPk4,
  PK4_PARTY_SIZE,
  toWire,
  type Trade,
  type TradeMon,
  type TradeState,
  type TradeStatus,
  type TradeTrainer,
  type WirePokemon,
} from '@ss-link/family-pokemon';
import { type GameCaller, freeMemory, type Overlay } from '@ss-link/system-nds';
import type { TradeProgram } from '../game';
import type { Field } from '../overworld/field';
import { CODE_PART } from '../overworld/game-code';
import type { Texts } from '../texts/es';
import { AT, BLOCK_SIZE, BOX, BOX_WORDS, findSaveGame, findTradeCode, FROM_END, MARK, ORDER, PROFILE_SIZE, STEP, type TradeCode, tradeBlock } from './code';

const PARTY = { capacity: 6, count: 4, mons: 8 };
/** Con lo que se queda un Pokémon recién llegado. */
const NEW_FRIENDSHIP = 70;
/** Cuántas vueltas del mapa (30 por segundo) aguanta el juego parado sin que la app pregunte: unos diez segundos. */
const PATIENCE = 300;
/** Cuántas preguntas se espera a que el juego empiece la tarea pedida. */
const START_TRIES = 60;
/** Las cartas: lo escrito viaja en otra parte del Pokémon que no se puede comprobar. */
const MAIL = { from: 137, to: 148 };
/** Números sin objeto en toda la generación. */
const NO_ITEM = { from: 113, to: 134 };
/** Los cinco juegos de la generación se cambian entre sí, como en las consolas: cada uno rechaza lo que no conoce. */
const RULES = 'gen4';
/** El Pichu de la oreja picuda: el juego tampoco deja cambiarlo. */
const SPIKY_PICHU = { species: 172, form: 1 };

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export interface GameTradeDeps {
  program: TradeProgram;
  texts: Texts;
  memory: Memory;
  region: string;
  /** El mapa en marcha. */
  field(): Field | null;
  caller: GameCaller;
  /** Dónde están el equipo y la ficha del jugador en la partida. */
  save(): { party: number; profile: number } | null;
  /** El trozo de esta ROM con la función de guardar (`trade.overlay`). */
  saveCode(): Promise<Overlay | null>;
  /** Un combate en pareja o un reto en marcha o esperando. */
  occupied(): boolean;
}

export class GameTrade implements Trade, StateLock {
  /** Sin buscar aún (se busca con el mapa en marcha), o null si en esta versión no se puede. */
  private code: TradeCode | null | undefined;
  private saveGame: ReturnType<typeof findSaveGame> | undefined;
  private phase: TradeState = 'idle';
  private tries = 0;
  private base = 0;
  private task = 0;
  /** El último equipo leído: mientras el juego descifra un Pokémon, sigue como estaba. */
  private last: { pid: number; wire: WirePokemon }[] = [];

  constructor(private readonly deps: GameTradeDeps) {
    deps.saveCode().then(
      (overlay) => (this.saveGame = overlay && findSaveGame(overlay)),
      () => (this.saveGame = null),
    );
  }

  get locked(): boolean {
    return this.phase === 'holding' || this.phase === 'held' || this.phase === 'trading';
  }

  status(): TradeStatus {
    return { rules: RULES, format: 'pk4', trainer: this.trainer(), busy: this.busy() };
  }

  private busy(): string | null {
    const { texts: t } = this.deps;
    const field = this.deps.field();
    if (field && this.deps.program.undergroundMaps?.includes(field.map)) return t.tradeUnderground; // allí el juego ya usa la conexión
    if (!field || field.busy || this.locked || this.deps.occupied()) return t.tradeBusy;
    if (this.code === undefined) {
      const view = this.deps.memory.read(this.deps.region, CODE_PART);
      if (view) this.code = findTradeCode(view);
    }
    if (this.code === null || this.saveGame === null) return t.noTrade;
    const { saveGame } = this;
    // El trozo con la función de guardar se lee de la ROM al empezar, y tiene que estar cargado.
    return this.code && saveGame && same(this.read(saveGame.at, saveGame.head.length) ?? new Uint8Array(), saveGame.head) ? null : t.tradeBusy;
  }

  private trainer(): TradeTrainer | null {
    const save = this.deps.save();
    const { profile, trade } = this.deps.program;
    const raw = save && this.read(save.profile, PROFILE_SIZE);
    if (!raw) return null;
    const data = new DataView(raw.buffer, raw.byteOffset, raw.length);
    const name = decodeText4(Uint16Array.from({ length: profile.nameChars }, (_, i) => data.getUint16(profile.name + i * 2, true)));
    return name ? { name, id: data.getUint32(profile.id, true), female: raw[trade.gender] === 1 } : null;
  }

  party(): TradeMon[] | null {
    const save = this.deps.save();
    const count = save && this.u32(save.party + PARTY.count);
    if (!save || !count || count > PARTY.capacity) return null;
    const { texts: t } = this.deps;
    const wires: { pid: number; wire: WirePokemon }[] = [];
    for (let i = 0; i < count; i++) {
      const raw = this.read(save.party + PARTY.mons + i * PK4_PARTY_SIZE, PK4_PARTY_SIZE);
      if (!raw) return null;
      const pid = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
      const before = this.last[i];
      if (decodePartyPk4(raw) && (raw[4] & 3) === 0) wires.push({ pid, wire: toWire(raw) });
      else if (before?.pid === pid) wires.push(before);
      else return null;
    }
    this.last = wires;
    const mons = wires.map(({ wire }) => decodePartyPk4(fromWire(wire))!);
    const able = mons.map((mon) => !mon.egg && mon.hp > 0);
    return wires.map(({ wire }, i) => ({
      wire,
      blocked: this.unfit(wire) ?? (able.some((ok, j) => ok && j !== i) ? null : t.tradeLast),
    }));
  }

  /** Lo que no se puede ni dar ni recibir. */
  private unfit(wire: WirePokemon): string | null {
    const { texts: t } = this.deps;
    if (wire.format !== 'pk4') return t.tradeBroken;
    const raw = fromWire(wire);
    const mon = isSoundPk4(raw) ? decodePartyPk4(raw) : null;
    if (!mon) return t.tradeBroken;
    if (mon.item >= MAIL.from && mon.item <= MAIL.to) return t.tradeMail;
    const { trade, tradeMissing } = this.deps.program;
    if (mon.item > trade.lastItem || (mon.item >= NO_ITEM.from && mon.item <= NO_ITEM.to) || tradeMissing?.items.includes(mon.item)) return t.tradeItem;
    if (mon.form && tradeMissing?.forms.includes(mon.species)) return t.tradeForm;
    return mon.species === SPIKY_PICHU.species && mon.form === SPIKY_PICHU.form ? t.tradePichu : null;
  }

  refuses(wire: WirePokemon): string | null {
    try {
      return this.unfit(wire);
    } catch {
      return this.deps.texts.tradeBroken; // no es un Pokémon de este formato
    }
  }

  prepare(slot: number, given: WirePokemon, received: WirePokemon, partner: TradeTrainer): boolean {
    if (this.busy() !== null || this.refuses(received) !== null) return false;
    const mine = this.party()?.[slot];
    const field = this.deps.field();
    const save = this.deps.save();
    const profile = save && this.read(save.profile, PROFILE_SIZE);
    if (!mine || mine.blocked !== null || mine.wire.data !== given.data || !field || !profile || !this.install()) return false;
    const { program, memory, region, caller } = this.deps;
    const card = profile.slice();
    const view = new DataView(card.buffer);
    const { profile: at } = program;
    const name = encodeText4(
      Array.from(partner.name)
        .slice(0, at.nameChars - 1)
        .join(''),
    );
    for (let i = 0; i < at.nameChars; i++) view.setUint16(at.name + i * 2, name[i] ?? 0xffff, true);
    view.setUint32(at.id, partner.id, true);
    card[program.trade.gender] = partner.female ? 1 : 0;
    const raw = fromWire(received);
    const box = new Array<number>(BOX_WORDS).fill(0);
    box[BOX.slot] = slot;
    box[BOX.left] = PATIENCE;
    box[BOX.egg] = decodePartyPk4(raw)!.egg ? 1 : 0;
    const wrote = [
      [AT.box, words(...box)] as const,
      [AT.friendship, words(NEW_FRIENDSHIP)] as const,
      [AT.profile, card] as const,
      [AT.received, raw] as const,
    ].every(([offset, bytes]) => memory.write(region, this.base + offset, bytes));
    const started =
      wrote &&
      caller.start(field.playerTask, {
        func: this.code!.createFieldTask,
        args: [field.at, this.task | 1, this.base + AT.box],
        onlyIf: { address: field.at + program.field.taskman, value: 0 },
      });
    if (started) [this.phase, this.tries] = ['holding', START_TRIES];
    return started;
  }

  go(): boolean {
    if (this.state() !== 'held') return false;
    this.order(ORDER.go);
    this.phase = 'trading';
    return true;
  }

  cancel(): void {
    if (this.phase === 'trading') return;
    if (this.locked) this.order(ORDER.leave);
    this.phase = 'idle';
  }

  state(): TradeState {
    if (!this.locked) return this.phase;
    if (this.phase === 'holding' && this.deps.caller.running()) return 'holding';
    const box = this.box();
    const step = box?.[BOX.step];
    // La memoria ya no es la nuestra: han reiniciado la consola.
    if (!box || this.u32(this.base) !== MARK) return (this.phase = this.phase === 'trading' ? 'failed' : 'idle');
    if (this.phase === 'trading') {
      if (step === STEP.done) this.phase = box[BOX.last] === 2 ? 'done' : 'unsaved';
      else if (step === STEP.left) this.phase = 'failed';
      return this.phase;
    }
    if (step === STEP.left) return (this.phase = 'idle');
    // Parado de verdad: la tarea ya ha contado un fotograma. No llega a empezar si justo entonces había otra en el mapa.
    if (this.phase === 'holding' && box[BOX.left] === PATIENCE) {
      if (--this.tries > 0) return 'holding';
      this.order(ORDER.leave);
      return (this.phase = 'idle');
    }
    this.write(this.base + AT.box + BOX.left * 4, words(PATIENCE));
    return (this.phase = 'held');
  }

  private order(value: number): void {
    this.write(this.base + AT.box + BOX.order * 4, words(value));
  }

  /** Deja nuestro bloque puesto. False si no cabe o si ahí hay otra cosa. */
  private install(): boolean {
    const { memory, region, program } = this.deps;
    const free = freeMemory(this.u32, program);
    const base = ((free?.to ?? 0) - FROM_END) & ~0xf;
    if (!free || base < free.from) return false;
    const now = this.read(base, BLOCK_SIZE);
    if (!now || (this.u32(base) !== MARK && now.some((b) => b !== 0))) return false;
    const { bytes, task } = tradeBlock(program, this.code!, this.saveGame!.at, base);
    if (!same(now.subarray(0, bytes.length), bytes) && !memory.writeCode(region, [{ address: base, bytes }])) return false;
    [this.base, this.task] = [base, task];
    return true;
  }

  private box(): number[] | null {
    const at = this.base + AT.box;
    const view = this.deps.memory.read(this.deps.region, { address: at, length: BOX_WORDS * 4 });
    return view && Array.from({ length: BOX_WORDS }, (_, i) => view.u32(at + i * 4)!);
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
  private u32 = (address: number): number | null => this.deps.memory.read(this.deps.region, { address, length: 4 })?.u32(address) ?? null;
  private write = (address: number, bytes: Uint8Array) => this.deps.memory.write(this.deps.region, address, bytes);
}
