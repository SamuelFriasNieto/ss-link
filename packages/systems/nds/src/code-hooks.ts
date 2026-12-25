// Mantener puestos unos saltos a código nuestro dentro de código que el juego carga y descarga, como el de los combates
// (ADR 0044). El bloque va en la memoria libre: una marca, los datos que lee y el código. Se mira en cada fotograma: el
// juego lo vuelve a cargar cuando quiere, y un estado guardado puede traerlo de cualquier manera.
import type { Memory, MemoryPiece } from '@ss-link/core';

/** Si el emulador no puede cambiar el código, cuántas llamadas se espera para volver a intentarlo: cada vez es una pausa. */
const RETRY_AFTER = 60;

/** Un punto del código del juego que se cambia por un salto. */
export interface HookSite {
  at: number;
  /** Lo que hay ahí en el juego. */
  game: Uint8Array;
}
export interface Hooks {
  /** Nuestro bloque, con la marca y los datos a cero. */
  block: MemoryPiece;
  /** Los saltos, en el mismo orden que los puntos. */
  sites: MemoryPiece[];
}

/**
 * Cómo está el código en la memoria: `none`, no está cargado; `game`, el del juego, sin cambiar; `ours`, cambiado; `old`,
 * cambiado por otra versión de la app (dentro de un estado guardado).
 */
type Code = 'none' | 'game' | 'ours' | 'old';

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export class CodeHooks {
  /** Cómo estaba en la llamada anterior, o null si no se miró. */
  private before: Code | null = null;
  private retryIn = 0;

  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    /** La marca con la que empieza el bloque, y dónde lleva los datos. El código va detrás. */
    private readonly data: { mark: number; at: number; size: number },
  ) {}

  /** Qué hay donde va el bloque: nada, el nuestro u otra cosa. Null si no se puede leer. */
  look(base: number, size: number): 'free' | 'ours' | 'taken' | null {
    const block = this.read(base, size);
    if (!block) return null;
    if (new DataView(block.buffer, block.byteOffset).getUint32(0, true) === this.data.mark) return 'ours';
    return block.some((b) => b !== 0) ? 'taken' : 'free';
  }

  /** Deja esos datos sin tocar el código: con ellos, si está puesto, tiene que hacer lo mismo que el juego. */
  off(base: number, data: Uint8Array): void {
    if (this.look(base, 4) === 'ours') this.leave(base, data);
    this.before = null;
  }

  /** Cambia el código si hace falta y le deja sus datos. */
  keep(sites: readonly HookSite[], hooks: Hooks, data: Uint8Array): void {
    if (this.install(sites, hooks)) this.leave(hooks.block.address, data);
  }

  /** True si nuestro bloque está puesto. */
  private install(sites: readonly HookSite[], hooks: Hooks): boolean {
    const wanted = hooks.block.bytes;
    const block = this.read(hooks.block.address, wanted.length)!;
    const code = this.codeAt(sites, hooks);
    const { before } = this;
    this.before = code;
    const from = this.data.at + this.data.size;
    const ready = same(block.subarray(from), wanted.subarray(from));
    if (code === 'none' || (code === 'ours' && ready)) return ready;
    // Recién cargado: lo que el emulador tuviera traducido de ese sitio se tiró al escribirlo el juego. Si ya estaba, o
    // si el bloque es otro, puede haberlo ejecutado.
    const fresh = code === 'game' && (before === 'none' || before === 'ours') && (ready || block.every((b) => b === 0));
    const { memory, region } = this;
    if (fresh) return [hooks.block, ...hooks.sites].every(({ address, bytes }) => memory.write(region, address, bytes));
    if (this.retryIn > 0) return this.retryIn--, false;
    const done = memory.writeCode(region, [hooks.block, ...hooks.sites]);
    this.retryIn = done ? 0 : RETRY_AFTER;
    return done;
  }

  private codeAt(sites: readonly HookSite[], hooks: Hooks): Code {
    const now = sites.map((s) => this.read(s.at, s.game.length));
    const is = (what: (i: number) => Uint8Array) => now.every((b, i) => b !== null && same(b, what(i)));
    if (is((i) => sites[i].game)) return 'game';
    if (is((i) => hooks.sites[i].bytes)) return 'ours';
    const known = now.every((b, i) => b !== null && (same(b, sites[i].game) || jumpsInto(sites[i].at, b, hooks.block)));
    return known ? 'old' : 'none';
  }

  /** Los datos que lee el código, si no son ya esos. */
  private leave(base: number, data: Uint8Array): void {
    const at = base + this.data.at;
    const now = this.read(at, data.length);
    if (now && !same(now, data)) this.memory.write(this.region, at, data);
  }

  private read = (address: number, length: number): Uint8Array | null => this.memory.read(this.region, { address, length })?.raw ?? null;
}

/** Un `bl` que cae dentro de nuestro bloque. */
function jumpsInto(at: number, bytes: Uint8Array, block: MemoryPiece): boolean {
  const [high, low] = [bytes[0] | (bytes[1] << 8), bytes[2] | (bytes[3] << 8)];
  if (high >> 11 !== 0b11110 || low >> 11 !== 0b11111) return false;
  const to = at + 4 + (((high << 21) >> 21) << 12) + ((low & 0x7ff) << 1);
  return to >= block.address && to < block.address + block.bytes.length;
}
