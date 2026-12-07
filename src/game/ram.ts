/** Dirección donde empieza la RAM principal de la DS. Los punteros del juego son absolutos (0x02xxxxxx). */
export const RAM_BASE = 0x02000000;

/** Vista de solo lectura sobre la RAM principal, direccionada como la ve la DS. */
export class Ram {
  private readonly dv: DataView;

  constructor(readonly raw: Uint8Array) {
    this.dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  }

  get size(): number {
    return this.raw.byteLength;
  }

  contains(addr: number, len = 1): boolean {
    const off = addr - RAM_BASE;
    return Number.isInteger(off) && off >= 0 && off + len <= this.raw.byteLength;
  }

  u8(addr: number): number | null {
    return this.contains(addr, 1) ? this.dv.getUint8(addr - RAM_BASE) : null;
  }

  u16(addr: number): number | null {
    return this.contains(addr, 2) ? this.dv.getUint16(addr - RAM_BASE, true) : null;
  }

  u32(addr: number): number | null {
    return this.contains(addr, 4) ? this.dv.getUint32(addr - RAM_BASE, true) : null;
  }

  bytes(addr: number, len: number): Uint8Array | null {
    if (!this.contains(addr, len)) return null;
    const off = addr - RAM_BASE;
    return this.raw.subarray(off, off + len);
  }
}

/**
 * Sigue una cadena de punteros: empieza en `base` y, por cada desplazamiento,
 * lee el puntero de la dirección actual y le suma el desplazamiento.
 * Con `offsets` vacío, `base` es una dirección fija. Devuelve null si algún
 * puntero es nulo o cae fuera de la RAM.
 */
export function resolveChain(ram: Ram, base: number, offsets: number[]): number | null {
  let a = base;
  for (const off of offsets) {
    const p = ram.u32(a);
    if (p === null || !ram.contains(p)) return null;
    a = p + off;
  }
  return ram.contains(a) ? a : null;
}
