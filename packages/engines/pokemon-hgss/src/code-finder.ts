// Encontrar funciones de HeartGold/SoulSilver por su huella: sus primeras instrucciones, iguales en todas las versiones
// aunque cambien de sitio (ADR 0028 y 0038). Nunca hay direcciones escritas: lo que no se encuentra, no se usa.
// Los nombres son los de github.com/pret/pokeheartgold.
import type { MemoryPart, MemoryView } from '@ss-link/core';

/** Donde vive el código fijo del juego, que es donde se busca. Lo que se carga y se descarga va después. */
export const CODE_PART: MemoryPart = { address: 0x02000000, length: 0x110000 };
/** La memoria principal de la consola. */
export const RAM = { from: 0x02000000, to: 0x02400000 };
export const inRam = (address: number): boolean => address >= RAM.from && address < RAM.to;

export type Fingerprint = readonly (number | null)[];

/** Instrucciones Thumb en hexadecimal; `....`, las que cambian de una versión a otra (saltos a otras funciones). */
export const fingerprint = (text: string): Fingerprint => text.split(' ').map((h) => (h === '....' ? null : parseInt(h, 16)));

export class CodeFinder {
  private readonly halves: Uint16Array;

  constructor(private readonly view: MemoryView) {
    const { raw } = view;
    const aligned = raw.byteOffset % 2 === 0 ? raw : raw.slice();
    this.halves = new Uint16Array(aligned.buffer, aligned.byteOffset, raw.byteLength >> 1);
  }

  /**
   * La dirección donde aparece la huella, o null si no aparece o si aparece más de una vez. `where` descarta las que
   * empiezan igual pero no son: funciones cortas que solo se distinguen por el dato que usan o por a quién llaman.
   */
  only(print: Fingerprint, where: (address: number) => boolean = () => true): number | null {
    const { halves } = this;
    const first = print.findIndex((h) => h !== null);
    let found: number | null = null;
    for (let hit = halves.indexOf(print[first]!, first); hit >= 0; hit = halves.indexOf(print[first]!, hit + 1)) {
      const i = hit - first;
      if (i + print.length > halves.length || !print.every((h, n) => h === null || h === halves[i + n])) continue;
      const address = this.view.region.base + i * 2;
      if (!where(address)) continue;
      if (found !== null) return null;
      found = address;
    }
    return found;
  }

  private half = (address: number): number => this.halves[(address - this.view.region.base) >> 1] ?? 0;

  /** A qué función llama el salto (`bl`) que hay en `address`, o null si ahí no hay uno. */
  callAt(address: number): number | null {
    const [high, low] = [this.half(address), this.half(address + 2)];
    if (high >> 11 !== 0b11110 || low >> 11 !== 0b11111) return null;
    const offset = ((high & 0x7ff) << 12) | ((low & 0x7ff) << 1);
    return address + 4 + (offset & 0x400000 ? offset - 0x800000 : offset);
  }

  /** Dónde está la constante que lee el `ldr rX, [pc, …]` de `address`, o null si ahí no hay uno. */
  literalAt(address: number): number | null {
    const h = this.half(address);
    return h >> 11 === 0b01001 ? ((address + 4) & ~3) + (h & 0xff) * 4 : null;
  }

  /** Esa constante, si señala a la memoria. */
  pointerAt(address: number): number | null {
    const at = this.literalAt(address);
    const value = at === null ? null : this.view.u32(at);
    return value !== null && inRam(value) ? value : null;
  }
}
