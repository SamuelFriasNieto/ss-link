// Reparte experiencia a los que no combaten (ADR 0044): decide cuándo cambiar el código de combate del juego y le deja
// los datos. Ese código se carga con cada combate, así que se mira en cada fotograma y se vuelve a cambiar cuando toca.
import { type Memory, type Unavailable, unavailable } from '@ss-link/core';
import { decodePartyPk4, type ExpShare } from '@ss-link/family-pokemon';
import type { Overlay } from '@ss-link/system-nds';
import { BLOCK_SIZE as DUO_BLOCK_SIZE, PARTY } from '../duo-battle/program';
import type { ExpProgram } from '../game';
import { CALLER_SIZE, freeMemory } from '../overworld/game-call';
import { BLOCK_SIZE, buildHooks, DATA_AT, DATA_SIZE, findSites, type Hooks, MARK, shareFactor, type Site } from './code';

/** Cada cuántas llamadas se vuelve a mirar el equipo: descifrarlo cuesta, y en un combate no cambia. */
const PARTY_EVERY = 30;
/** Si el emulador no puede cambiar el código, cuántas llamadas se espera para volver a intentarlo: cada vez es una pausa. */
const RETRY_AFTER = 60;

const NOT_HERE = 'Esta versión del juego no permite repartir la experiencia';
const NO_ROOM = 'No queda sitio en la memoria del juego para repartir la experiencia';

export interface ExpShareDeps {
  /** Dónde está la memoria libre en su programa. */
  program: Pick<ExpProgram, 'freeFrom' | 'freeTo' | 'ram'>;
  memory: Memory;
  region: string;
  /** El código de combate de esta ROM, o null si no lo tiene donde debe. */
  battleCode(): Promise<Overlay | null>;
  /** Dónde está el equipo en la partida, o null si no hay partida. */
  party(): number | null;
}

/**
 * Cómo está el código del combate en la memoria: `none`, no está cargado; `game`, el del juego, sin cambiar; `ours`,
 * cambiado; `old`, cambiado por otra versión de la app (dentro de un estado guardado).
 */
type Code = 'none' | 'game' | 'ours' | 'old';

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export class GameExpShare implements ExpShare {
  /** La parte que se reparte de verdad: 0 si está apagado o si en este juego no se puede. */
  percent = 0;
  private sites: Site[] | 'reading' | null = 'reading';
  private hooks: Hooks | null = null;
  /** Cómo estaba en la llamada anterior, o null si no se miró. */
  private before: Code | null = null;
  private retryIn = 0;
  private bench = 0;
  private partyIn = 0;

  constructor(private readonly deps: ExpShareDeps) {
    deps.battleCode().then(
      (code) => (this.sites = code && findSites(code)),
      () => (this.sites = null),
    );
  }

  share(percent: number): true | Unavailable {
    this.percent = 0;
    const { sites } = this;
    if (sites === 'reading') return true; // es leer un archivo: aún no hay ni mapa
    if (!sites) return unavailable(NOT_HERE);
    const base = this.place();
    const block = base === null ? null : this.read(base, BLOCK_SIZE);
    if (base === null || !block) return true; // el juego aún está arrancando
    const ours = new DataView(block.buffer, block.byteOffset).getUint32(0, true) === MARK;
    if (!ours && block.some((b) => b !== 0)) return unavailable(NO_ROOM);

    const on = Number.isInteger(percent) && percent > 0 && percent <= 100;
    if (!on) {
      if (ours) this.leave(base, block, 0, 0);
      this.before = null;
      return true;
    }
    this.percent = percent;
    if (this.hooks?.block.address !== base) this.hooks = buildHooks(sites, base);
    this.lookAtParty();
    if (this.keepCode(sites, this.hooks, block)) this.leave(base, this.read(base, BLOCK_SIZE)!, this.bench, shareFactor(percent));
    return true;
  }

  /** Cambia el código del combate si hace falta. True si nuestro bloque está puesto. */
  private keepCode(sites: readonly Site[], hooks: Hooks, block: Uint8Array): boolean {
    const code = this.look(sites, hooks);
    const { before } = this;
    this.before = code;
    const ready = same(block.subarray(DATA_AT + DATA_SIZE), hooks.block.bytes.subarray(DATA_AT + DATA_SIZE));
    if (code === 'none' || (code === 'ours' && ready)) return ready;
    // Recién cargado: lo que el emulador tuviera traducido de ese sitio se tiró al escribirlo el juego. Si ya estaba, o
    // si el bloque es otro, puede haberlo ejecutado.
    const fresh = code === 'game' && (before === 'none' || before === 'ours') && (ready || block.every((b) => b === 0));
    const { memory, region } = this.deps;
    if (fresh) return [hooks.block, ...hooks.sites].every(({ address, bytes }) => memory.write(region, address, bytes));
    if (this.retryIn > 0) return this.retryIn--, false;
    const done = memory.writeCode(region, [hooks.block, ...hooks.sites]);
    this.retryIn = done ? 0 : RETRY_AFTER;
    return done;
  }

  private look(sites: readonly Site[], hooks: Hooks): Code {
    const now = sites.map((s) => this.read(s.at, s.game.length));
    const is = (what: (i: number) => Uint8Array) => now.every((b, i) => b !== null && same(b, what(i)));
    if (is((i) => sites[i].game)) return 'game';
    if (is((i) => hooks.sites[i].bytes)) return 'ours';
    const known = now.every((b, i) => b !== null && (same(b, sites[i].game) || jumpsInto(sites[i].at, b, hooks.block.address)));
    return known ? 'old' : 'none';
  }

  /** Los datos que lee el código, si no son ya esos. */
  private leave(base: number, block: Uint8Array, bench: number, factor: number): void {
    const data = new Uint8Array(Uint32Array.of(bench, factor).buffer);
    if (!same(block.subarray(DATA_AT, DATA_AT + DATA_SIZE), data)) this.deps.memory.write(this.deps.region, base + DATA_AT, data);
  }

  /** Qué huecos pueden cobrar: los que no son un huevo. De los debilitados y los de nivel 100 se encarga el juego. */
  private lookAtParty(): void {
    if (this.partyIn-- > 0) return;
    this.partyIn = PARTY_EVERY;
    const at = this.deps.party();
    const party = at === null ? null : this.read(at, PARTY.mons + PARTY.max * PARTY.mon);
    if (!party) return void (this.bench = 0);
    const count = Math.min(PARTY.max, new DataView(party.buffer, party.byteOffset).getUint32(PARTY.count, true));
    let bench = 0;
    for (let i = 0; i < count; i++) {
      const start = PARTY.mons + i * PARTY.mon;
      const mon = decodePartyPk4(party.slice(start, start + PARTY.mon));
      // Null: el juego lo tiene descifrado a medias. Sigue como estaba.
      if (mon ? !mon.egg : this.bench & (1 << i)) bench |= 1 << i;
    }
    this.bench = bench;
  }

  /** Al final de la memoria libre, delante del código de los combates en pareja. */
  private place(): number | null {
    const free = freeMemory((address) => {
      const b = this.read(address, 4);
      return b && new DataView(b.buffer, b.byteOffset).getUint32(0, true);
    }, this.deps.program);
    const base = ((free?.to ?? 0) - CALLER_SIZE - DUO_BLOCK_SIZE - BLOCK_SIZE) & ~0xf;
    return free && base >= free.from ? base : null;
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
}

/** Un `bl` que cae dentro de nuestro bloque. */
function jumpsInto(at: number, bytes: Uint8Array, block: number): boolean {
  const [high, low] = [bytes[0] | (bytes[1] << 8), bytes[2] | (bytes[3] << 8)];
  if (high >> 11 !== 0b11110 || low >> 11 !== 0b11111) return false;
  const to = at + 4 + (((high << 21) >> 21) << 12) + ((low & 0x7ff) << 1);
  return to >= block && to < block + BLOCK_SIZE;
}
