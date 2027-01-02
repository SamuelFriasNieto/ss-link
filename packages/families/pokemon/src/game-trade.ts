// Lo que es igual en todos los motores al cambiar un Pokémon por el de otro jugador (ADR 0082): cada uno pone en la memoria
// libre del juego un bloque con su código, que lo para en el mapa, espera la orden y hace el cambio. Aquí va lo de la app:
// qué se puede dar y recibir, escribir el bloque, y seguirlo por su buzón. Hasta `go()` no se ha tocado la partida.
import type { Memory, StateLock } from '@ss-link/core';
import type { PartyMon } from './mon';
import type { Trade, TradeMon, TradeState, TradeStatus, TradeTrainer } from './trade';
import { fromWire, toWire, type WirePokemon } from './wire';

/** Con lo que se queda un Pokémon recién llegado. */
export const TRADED_FRIENDSHIP = 70;
/** Cuántas vueltas del mapa (30 por segundo) aguanta el juego parado sin que la app pregunte: unos diez segundos. */
export const TRADE_PATIENCE = 300;
/** Lo que pide la app en el buzón. */
export const TRADE_ORDER = { wait: 0, go: 1, leave: 2 } as const;
/** Cómo acaba el último guardado: 1, mal; 2, bien. */
export const TRADE_SAVED = 2;
/** Cuántas preguntas se espera a que el juego empiece lo pedido. */
const START_TRIES = 60;
const MAX_PARTY = 6;

/** El bloque de un motor. Los sitios de `at` van en bytes, y los de `box`, en palabras. */
export interface TradeBlock {
  size: number;
  /** Su primera palabra. */
  mark: number;
  at: { box: number; profile: number; received: number };
  box: { step: number; slot: number; order: number; left: number; last: number; /** Si el código tiene que saber que es un huevo. */ egg?: number };
  boxWords: number;
  /** Los pasos en los que ya ha soltado el juego: con el cambio hecho, o sin tocar nada. */
  steps: { done: number; left: number };
}

/** La ficha del jugador en la partida, con sus sitios dentro de ella. */
export interface TradeProfile {
  size: number;
  name: number;
  /** Con su final. */
  nameChars: number;
  id: number;
  gender: number;
  decode(text: Uint16Array): string;
  encode(text: string): Uint16Array;
}

export interface TradeTexts {
  tradeBusy: string;
  tradeLast: string;
  tradeBroken: string;
}

export interface GameTradeDeps {
  rules: string;
  format: WirePokemon['format'];
  texts: TradeTexts;
  memory: Memory;
  region: string;
  /** Lo que ocupa un Pokémon del equipo, cómo se lee y si se puede quedar en una partida. */
  mon: { size: number; decode(raw: Uint8Array): PartyMon | null; isSound(raw: Uint8Array): boolean };
  /**
   * Dónde está la ficha del jugador y el equipo: la cuenta y el primer Pokémon, si van seguidos, o si no los bytes de cada uno
   * (null, uno que no se puede leer).
   */
  save(): ({ profile: number } & ({ count: number; mons: number } | { team: readonly (Uint8Array | null)[] })) | null;
  profile: TradeProfile;
  /** Por qué no se puede ahora, sin contar un intercambio en marcha. */
  busy(): string | null;
  /** Lo que ese juego no deja dar ni recibir, de un Pokémon entero. */
  unfit(mon: PartyMon): string | null;
  block: TradeBlock;
  /** Dónde va el bloque, o null si no cabe; y su código para ese sitio, con la marca delante. */
  place(): number | null;
  code(base: number): Uint8Array;
  /** Le pide al juego que empiece con el bloque de `base`, ya escrito. */
  start(base: number): boolean;
  /** ¿Sigue pendiente lo pedido? */
  starting(): boolean;
  /** Otras palabras del buzón al empezar, según lo que llega. */
  extra?(mon: PartyMon): readonly (readonly [word: number, value: number])[];
}

/** Las palabras del buzón que llevan todos los motores. */
type Word = Exclude<keyof TradeBlock['box'], 'egg'>;

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const viewOf = (raw: Uint8Array) => new DataView(raw.buffer, raw.byteOffset, raw.length);

export class GameTrade implements Trade, StateLock {
  private phase: TradeState = 'idle';
  private tries = 0;
  private base = 0;
  /** El último equipo leído: mientras el juego descifra un Pokémon, sigue como estaba. */
  private last: { pid: number; wire: WirePokemon }[] = [];

  constructor(private readonly deps: GameTradeDeps) {}

  get locked(): boolean {
    return this.phase === 'holding' || this.phase === 'held' || this.phase === 'trading';
  }

  status(): TradeStatus {
    const { rules, format } = this.deps;
    return { rules, format, trainer: this.trainer(), busy: this.busy() };
  }

  private busy = (): string | null => (this.locked ? this.deps.texts.tradeBusy : this.deps.busy());

  private trainer(): TradeTrainer | null {
    const { profile } = this.deps;
    const raw = this.card();
    if (!raw) return null;
    const data = viewOf(raw);
    const name = profile.decode(Uint16Array.from({ length: profile.nameChars }, (_, i) => data.getUint16(profile.name + i * 2, true)));
    return name ? { name, id: data.getUint32(profile.id, true), female: raw[profile.gender] === 1 } : null;
  }

  private card(): Uint8Array | null {
    const save = this.deps.save();
    return save && this.read(save.profile, this.deps.profile.size);
  }

  party(): TradeMon[] | null {
    const { mon: format, texts: t } = this.deps;
    const save = this.deps.save();
    const count = save && ('team' in save ? save.team.length : this.u32(save.count));
    if (!save || !count || count > MAX_PARTY) return null;
    const wires: { pid: number; wire: WirePokemon }[] = [];
    for (let i = 0; i < count; i++) {
      const raw = 'team' in save ? save.team[i] : this.read(save.mons + i * format.size, format.size);
      if (!raw) return null;
      const pid = viewOf(raw).getUint32(0, true);
      const before = this.last[i];
      if (format.decode(raw) && (raw[4] & 3) === 0) wires.push({ pid, wire: toWire(raw, this.deps.format) });
      else if (before?.pid === pid) wires.push(before);
      else return null;
    }
    this.last = wires;
    const mons = wires.map(({ wire }) => format.decode(fromWire(wire))!);
    const able = mons.map((mon) => !mon.egg && mon.hp > 0);
    return wires.map(({ wire }, i) => ({
      wire,
      blocked: this.unfit(wire) ?? (able.some((ok, j) => ok && j !== i) ? null : t.tradeLast),
    }));
  }

  /** Lo que no se puede ni dar ni recibir. */
  private unfit(wire: WirePokemon): string | null {
    const { mon: format, texts: t } = this.deps;
    if (wire.format !== this.deps.format) return t.tradeBroken;
    const raw = fromWire(wire);
    const mon = format.isSound(raw) ? format.decode(raw) : null;
    return mon ? this.deps.unfit(mon) : t.tradeBroken;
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
    const { block, memory, region, mon: format } = this.deps;
    const mine = this.party()?.[slot];
    const card = this.card();
    if (!mine || mine.blocked !== null || mine.wire.data !== given.data || !card || !this.install()) return false;
    const raw = fromWire(received);
    const mon = format.decode(raw)!;
    const box = new Array<number>(block.boxWords).fill(0);
    box[block.box.slot] = slot;
    box[block.box.left] = TRADE_PATIENCE;
    if (block.box.egg !== undefined) box[block.box.egg] = mon.egg ? 1 : 0;
    this.deps.extra?.(mon).forEach(([word, value]) => (box[word] = value));
    const wrote = [[block.at.box, words(...box)] as const, [block.at.profile, this.cardOf(partner, card)] as const, [block.at.received, raw] as const].every(
      ([offset, bytes]) => memory.write(region, this.base + offset, bytes),
    );
    const started = wrote && this.deps.start(this.base);
    if (started) [this.phase, this.tries] = ['holding', START_TRIES];
    return started;
  }

  /** La ficha del otro: como la tuya, con su nombre, su número y su sexo. */
  private cardOf(partner: TradeTrainer, mine: Uint8Array): Uint8Array {
    const { profile } = this.deps;
    const card = mine.slice();
    const name = profile.encode(
      Array.from(partner.name)
        .slice(0, profile.nameChars - 1)
        .join(''),
    );
    for (let i = 0; i < profile.nameChars; i++) viewOf(card).setUint16(profile.name + i * 2, name[i] ?? 0xffff, true);
    viewOf(card).setUint32(profile.id, partner.id, true);
    card[profile.gender] = partner.female ? 1 : 0;
    return card;
  }

  go(): boolean {
    if (this.state() !== 'held') return false;
    this.order(TRADE_ORDER.go);
    this.phase = 'trading';
    return true;
  }

  cancel(): void {
    if (this.phase === 'trading') return;
    if (this.locked) this.order(TRADE_ORDER.leave);
    this.phase = 'idle';
  }

  state(): TradeState {
    if (!this.locked) return this.phase;
    if (this.phase === 'holding' && this.deps.starting()) return 'holding';
    const { block } = this.deps;
    const view = this.deps.memory.read(this.deps.region, { address: this.base + block.at.box, length: block.boxWords * 4 });
    const word = (name: Word) => view!.u32(this.base + block.at.box + block.box[name] * 4)!;
    // La memoria ya no es la nuestra: han reiniciado la consola.
    if (!view || this.u32(this.base) !== block.mark) return (this.phase = this.phase === 'trading' ? 'failed' : 'idle');
    const step = word('step');
    if (this.phase === 'trading') {
      if (step === block.steps.done) this.phase = word('last') === TRADE_SAVED ? 'done' : 'unsaved';
      else if (step === block.steps.left) this.phase = 'failed';
      return this.phase;
    }
    if (step === block.steps.left) return (this.phase = 'idle');
    // Parado de verdad: ya ha contado un fotograma. No llega a empezar si justo entonces había otra cosa en marcha en el mapa.
    if (this.phase === 'holding' && word('left') === TRADE_PATIENCE) {
      if (--this.tries > 0) return 'holding';
      this.order(TRADE_ORDER.leave);
      return (this.phase = 'idle');
    }
    this.setWord('left', TRADE_PATIENCE);
    return (this.phase = 'held');
  }

  private order = (value: number) => this.setWord('order', value);
  private setWord(name: Word, value: number): void {
    const { block, memory, region } = this.deps;
    memory.write(region, this.base + block.at.box + block.box[name] * 4, words(value));
  }

  /** Deja nuestro bloque puesto. False si no cabe o si ahí hay otra cosa. */
  private install(): boolean {
    const { memory, region, block } = this.deps;
    const base = this.deps.place();
    const now = base === null ? null : this.read(base, block.size);
    if (base === null || !now || (this.u32(base) !== block.mark && now.some((b) => b !== 0))) return false;
    const bytes = this.deps.code(base);
    if (!same(now.subarray(0, bytes.length), bytes) && !memory.writeCode(region, [{ address: base, bytes }])) return false;
    this.base = base;
    return true;
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
  private u32 = (address: number): number | null => this.deps.memory.read(this.deps.region, { address, length: 4 })?.u32(address) ?? null;
}
