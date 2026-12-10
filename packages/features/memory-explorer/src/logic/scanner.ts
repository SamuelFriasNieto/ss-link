import type { MemoryView } from '@ss-link/core';

export type Width = 8 | 16 | 32;

export type Filter =
  | { kind: 'eq'; value: number }
  | { kind: 'changed' }
  | { kind: 'unchanged' }
  | { kind: 'increased'; by?: number }
  | { kind: 'decreased'; by?: number };

type Values = Uint8Array | Uint16Array | Uint32Array;

function read(dv: DataView, off: number, width: Width): number {
  return width === 8 ? dv.getUint8(off) : width === 16 ? dv.getUint16(off, true) : dv.getUint32(off, true);
}

function passes(f: Filter, now: number, prev: number): boolean {
  switch (f.kind) {
    case 'eq':
      return now === f.value;
    case 'changed':
      return now !== prev;
    case 'unchanged':
      return now === prev;
    case 'increased':
      return f.by === undefined ? now > prev : now - prev === f.by;
    case 'decreased':
      return f.by === undefined ? now < prev : prev - now === f.by;
  }
}

function view(ram: MemoryView): DataView {
  return new DataView(ram.raw.buffer, ram.raw.byteOffset, ram.raw.byteLength);
}

/** Buscador de valores en RAM por instantáneas sucesivas, como un "cheat finder". */
export class Scanner {
  private offsets = new Uint32Array(0);
  private values: Values = new Uint8Array(0);
  private previous: Values = new Uint8Array(0);
  /** Dirección base de la región sobre la que se busca. */
  private base = 0;

  constructor(readonly width: Width) {}

  get count(): number {
    return this.offsets.length;
  }

  private alloc(n: number): Values {
    return this.width === 8 ? new Uint8Array(n) : this.width === 16 ? new Uint16Array(n) : new Uint32Array(n);
  }

  start(ram: MemoryView): void {
    this.base = ram.region.base;
    const step = this.width / 8;
    const n = Math.floor(ram.size / step);
    const dv = view(ram);
    this.offsets = new Uint32Array(n);
    this.values = this.alloc(n);
    for (let i = 0; i < n; i++) {
      this.offsets[i] = i * step;
      this.values[i] = read(dv, i * step, this.width);
    }
    this.previous = this.values.slice();
  }

  apply(ram: MemoryView, f: Filter): number {
    const dv = view(ram);
    let kept = 0;
    for (let i = 0; i < this.offsets.length; i++) {
      const off = this.offsets[i];
      const before = this.values[i];
      const now = read(dv, off, this.width);
      if (passes(f, now, before)) {
        this.offsets[kept] = off;
        this.previous[kept] = before;
        this.values[kept] = now;
        kept++;
      }
    }
    this.offsets = this.offsets.slice(0, kept);
    this.values = this.values.slice(0, kept);
    this.previous = this.previous.slice(0, kept);
    return kept;
  }

  candidates(limit = 50): { addr: number; value: number; previous: number }[] {
    const n = Math.min(limit, this.offsets.length);
    const out: { addr: number; value: number; previous: number }[] = [];
    for (let i = 0; i < n; i++) {
      out.push({ addr: this.base + this.offsets[i], value: this.values[i], previous: this.previous[i] });
    }
    return out;
  }
}

/** Palabras u32 alineadas cuyo valor apunta a `target` o hasta `maxDistance` bytes antes. */
export function findPointersTo(ram: MemoryView, target: number, maxDistance: number): { addr: number; offset: number }[] {
  const dv = view(ram);
  const out: { addr: number; offset: number }[] = [];
  for (let off = 0; off + 4 <= ram.size; off += 4) {
    const d = target - dv.getUint32(off, true);
    if (d >= 0 && d <= maxDistance) out.push({ addr: ram.region.base + off, offset: d });
  }
  return out;
}
