// Encontrar las funciones de un juego de 3DS por su huella: sus primeras instrucciones ARM, iguales en todas las versiones
// aunque cambien de sitio, como en la DS (ADR 0028 y 0038). X e Y llevan el código del mapa corrido de uno a otro. Lo que
// no se encuentra, no se usa. En qué código buscar lo decide cada motor.
import type { MemoryView } from '@ss-link/core';

/** Cada instrucción: qué bits se miran y cuánto valen. */
export type Fingerprint = readonly { mask: number; value: number }[];

/**
 * Instrucciones ARM en hexadecimal; un `.` es una cifra que cambia de una versión a otra. `eb......` es una llamada a
 * cualquier sitio, y `........`, cualquier instrucción. Mejor lo primero: distingue más.
 */
export function fingerprint(text: string): Fingerprint {
  const parts = text.split(' ').map((part) => {
    if (!/^[0-9a-f.]{8}$/.test(part)) throw new Error(`huella mal escrita: «${text}»`);
    return { mask: parseInt(part.replace(/[^.]/g, 'f').replaceAll('.', '0'), 16), value: parseInt(part.replaceAll('.', '0'), 16) };
  });
  if (!parts.some((p) => p.mask === 0xffffffff)) throw new Error(`una huella necesita alguna instrucción entera: «${text}»`);
  return parts;
}

/** `ldr pc, [pc, #-4]`: salta a la dirección que va detrás. Así llama una pieza a lo que está en otra o en el programa. */
const INDIRECT_JUMP = 0xe51ff004;
/** En esa condición no hay saltos ni lecturas: son otras instrucciones. */
const NOT_CONDITIONAL = 15;

export class ArmFinder {
  private readonly words: Uint32Array;

  constructor(private readonly view: MemoryView) {
    const { raw } = view;
    const aligned = raw.byteOffset % 4 === 0 ? raw : raw.slice();
    this.words = new Uint32Array(aligned.buffer, aligned.byteOffset, raw.byteLength >> 2);
  }

  /**
   * La dirección donde aparece la huella, o null si no aparece o si aparece más de una vez. `where` descarta las que
   * empiezan igual pero no son.
   */
  only(print: Fingerprint, where: (address: number) => boolean = () => true): number | null {
    const { words } = this;
    const first = print.findIndex((p) => p.mask === 0xffffffff);
    let found: number | null = null;
    for (let hit = words.indexOf(print[first].value, first); hit >= 0; hit = words.indexOf(print[first].value, hit + 1)) {
      const i = hit - first;
      if (i + print.length > words.length || !print.every((p, n) => (words[i + n] & p.mask) >>> 0 === p.value)) continue;
      const address = this.view.region.base + i * 4;
      if (!where(address)) continue;
      if (found !== null) return null;
      found = address;
    }
    return found;
  }

  /**
   * A dónde va el salto (`bl` o `b`) que hay en `address`, o null si ahí no hay uno. Si pasa por un salto indirecto, da el
   * destino de verdad.
   */
  callAt(address: number): number | null {
    const link = this.linkAt(address);
    return link === null ? this.jumpAt(address) : this.view.u32(link);
  }

  /** Dónde está la dirección a la que va ese salto, si pasa por uno indirecto: cambiándola, la pieza llama a otra función. Si no, null. */
  linkAt(address: number): number | null {
    const to = this.jumpAt(address);
    return to !== null && this.view.u32(to) === INDIRECT_JUMP ? to + 4 : null;
  }

  private jumpAt(address: number): number | null {
    const word = this.view.u32(address);
    if (word === null || ((word >>> 25) & 7) !== 0b101 || word >>> 28 === NOT_CONDITIONAL) return null;
    return address + 8 + ((word << 8) >> 6);
  }

  /** Dónde está la constante que lee el `ldr rX, [pc, …]` de `address`, o null si ahí no hay uno. */
  literalAt(address: number): number | null {
    const word = this.view.u32(address);
    if (word === null || (word & 0x0f7f0000) !== 0x051f0000 || word >>> 28 === NOT_CONDITIONAL) return null;
    const offset = word & 0xfff;
    return address + 8 + (word & (1 << 23) ? offset : -offset);
  }

  /** Esa constante, o null si no la hay en lo que se ha leído. */
  constantAt(address: number): number | null {
    const at = this.literalAt(address);
    return at === null ? null : this.view.u32(at);
  }
}
