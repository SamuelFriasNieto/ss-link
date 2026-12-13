/** Una región de memoria de la consola, con la dirección en la que la ve el juego. */
export interface MemoryRegion {
  name: string;
  base: number;
  size: number;
}

/** Un trozo de una región, con la dirección en la que lo ve el juego. */
export interface MemoryPart {
  address: number;
  length: number;
}

/** Vista de solo lectura sobre una región (o un trozo de ella), direccionada como la ve el juego (little-endian). */
export class MemoryView {
  private readonly dv: DataView;

  constructor(
    readonly region: MemoryRegion,
    readonly raw: Uint8Array,
  ) {
    this.dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  }

  get size(): number {
    return this.raw.byteLength;
  }

  contains(addr: number, len = 1): boolean {
    const off = addr - this.region.base;
    return Number.isInteger(off) && off >= 0 && off + len <= this.raw.byteLength;
  }

  u8(addr: number): number | null {
    return this.contains(addr, 1) ? this.dv.getUint8(addr - this.region.base) : null;
  }

  u16(addr: number): number | null {
    return this.contains(addr, 2) ? this.dv.getUint16(addr - this.region.base, true) : null;
  }

  u32(addr: number): number | null {
    return this.contains(addr, 4) ? this.dv.getUint32(addr - this.region.base, true) : null;
  }

  bytes(addr: number, len: number): Uint8Array | null {
    if (!this.contains(addr, len)) return null;
    const off = addr - this.region.base;
    return this.raw.subarray(off, off + len);
  }
}

/**
 * Sigue una cadena de punteros: empieza en `base` y, por cada desplazamiento, lee el puntero de la
 * dirección actual y le suma el desplazamiento. Con `offsets` vacío, `base` es una dirección fija.
 * Devuelve null si algún puntero es nulo o cae fuera de la región.
 */
export function resolveChain(view: MemoryView, base: number, offsets: number[]): number | null {
  let a = base;
  for (const off of offsets) {
    const p = view.u32(a);
    if (p === null || !view.contains(p)) return null;
    a = p + off;
  }
  return view.contains(a) ? a : null;
}
