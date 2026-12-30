// Mantener puestos unos saltos a código nuestro dentro del código de un juego de 3DS, también en las piezas que carga y
// descarga (ADR 0044 y 0074). El bloque va en una memoria libre: una marca, los datos que lee y el código. Se mira en
// cada fotograma: la pieza vuelve limpia y quizá en otro sitio, y un estado guardado puede traer el código de cualquier
// manera. Aquí no hacen falta las esperas de la DS: una pieza aparece entera, y cambiar código no cuesta nada.
import type { Memory, MemoryPart, MemoryPiece, MemoryView } from '@ss-link/core';

/** Un punto del código del juego que se cambia por un salto. */
export interface HookSite {
  address: number;
  /** Lo que hay ahí en el juego. No lo leas de la memoria: en un estado guardado puede estar ya cambiado. */
  game: Uint8Array;
  /** Nuestro salto. */
  ours: Uint8Array;
}
export interface Hooks {
  /** Nuestro bloque, con la marca y los datos a cero. */
  block: MemoryPiece;
  sites: readonly HookSite[];
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export class CodeHooks {
  /** Qué código se miró la última vez y qué hay que ponerle, o null en `hooks` si no se encontró. */
  private known: { code: MemoryPart; hooks: Hooks | null } | null = null;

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
  }

  /**
   * Cambia el código si hace falta y le deja sus datos. `code` es dónde está ahora el código del juego que se cambia, o
   * null si no está cargado. `find` busca en él los puntos: se llama solo cuando ese código es otro o cambia de sitio.
   * True si los saltos están puestos.
   */
  keep(code: MemoryPart | null, find: (code: MemoryView) => Hooks | null, data: Uint8Array): boolean {
    if (!code) return ((this.known = null), false);
    if (this.known?.code.address !== code.address || this.known.code.length !== code.length) {
      const view = this.memory.read(this.region, code);
      this.known = view && { code, hooks: find(view) };
    }
    const hooks = this.known?.hooks;
    if (!hooks || !this.install(hooks)) return false;
    this.leave(hooks.block.address, data);
    return true;
  }

  private install({ block, sites }: Hooks): boolean {
    const now = sites.map((site) => this.read(site.address, site.game.length));
    const known = sites.every(({ address, game, ours }, i) => {
      const bytes = now[i];
      return bytes !== null && (same(bytes, game) || same(bytes, ours) || jumpsInto(address, bytes, block));
    });
    const place = this.look(block.address, block.bytes.length);
    if (!known || place === null || place === 'taken') return false;
    const from = this.data.at + this.data.size;
    const ready = place === 'ours' && same(this.read(block.address + from, block.bytes.length - from)!, block.bytes.subarray(from));
    if (ready && sites.every((site, i) => same(now[i]!, site.ours))) return true;
    return this.memory.writeCode(this.region, [...(ready ? [] : [block]), ...sites.map(({ address, ours }) => ({ address, bytes: ours }))]);
  }

  /** Los datos que lee el código, si no son ya esos. */
  private leave(base: number, data: Uint8Array): void {
    const at = base + this.data.at;
    const now = this.read(at, data.length);
    if (now && !same(now, data)) this.memory.write(this.region, at, data);
  }

  private read = (address: number, length: number): Uint8Array | null => this.memory.read(this.region, { address, length })?.raw ?? null;
}

/** Un `b` o un `bl` que cae dentro de nuestro bloque: lo puso otra versión de la app, y venía en un estado guardado. */
function jumpsInto(at: number, bytes: Uint8Array, block: MemoryPiece): boolean {
  if (bytes.length !== 4) return false;
  const word = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  if (((word >>> 25) & 7) !== 0b101) return false;
  const to = at + 8 + ((word << 8) >> 6);
  return to >= block.address && to < block.address + block.bytes.length;
}
