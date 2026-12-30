// PROTOTIPO (#544). El Buffer de Node sobre Uint8Array, con lo que usan el motor, el proceso principal y los programas de prueba (tools/rust).
import { native } from './globals';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VALUE = new Map([...ABC, '-', '_'].map((c, i) => [c, i < 64 ? i : i - 2]));
function toBase64(b: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    const left = b.length - i;
    out.push(ABC[n >> 18] + ABC[(n >> 12) & 63] + (left > 1 ? ABC[(n >> 6) & 63] : '=') + (left > 2 ? ABC[n & 63] : '='));
  }
  return out.join('');
}
function fromBase64(s: string): Uint8Array {
  const text = s.replace(/[^A-Za-z0-9+/_-]/g, '');
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bits = 0;
  let held = 0;
  let at = 0;
  for (const c of text) {
    held = ((held << 6) | VALUE.get(c)!) & 0xffffff;
    if ((bits += 6) >= 8) out[at++] = held >> (bits -= 8);
  }
  return out;
}
function encoded(s: string, encoding = 'utf8'): Uint8Array {
  if (/^utf-?8$/.test(encoding)) return native.utf8(s);
  if (encoding === 'base64') return fromBase64(s);
  if (encoding === 'hex') return Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
  if (encoding === 'latin1' || encoding === 'ascii' || encoding === 'binary') return Uint8Array.from(s, (c) => c.charCodeAt(0));
  throw new Error(`Esta codificación no está: ${encoding}`);
}

export class Bytes extends Uint8Array {
  toString(encoding = 'utf8', from = 0, to = this.length) {
    const b = this.subarray(from, to);
    if (/^utf-?8$/.test(encoding)) return native.text(b);
    if (encoding === 'base64') return toBase64(b);
    if (encoding === 'hex') return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    if (encoding !== 'latin1' && encoding !== 'ascii' && encoding !== 'binary') throw new Error(`Esta codificación no está: ${encoding}`);
    let out = '';
    for (let i = 0; i < b.length; i += 8192) out += String.fromCharCode(...b.subarray(i, i + 8192));
    return out;
  }
  /** Como en Node: el mismo trozo de memoria, no una copia. */
  slice(from?: number, to?: number) {
    return this.subarray(from, to) as Bytes & Uint8Array<ArrayBuffer>;
  }
  equals(other: Uint8Array) {
    return compare(this, other) === 0;
  }
  compare(other: Uint8Array) {
    return compare(this, other);
  }
  copy(into: Uint8Array, at = 0, from = 0, to = this.length) {
    const part = this.subarray(from, Math.min(to, from + into.length - at));
    into.set(part, at);
    return part.length;
  }
  indexOf(what: number | string | Uint8Array, from = 0): number {
    if (typeof what === 'number') return super.indexOf(what, from);
    const wanted = typeof what === 'string' ? native.utf8(what) : what;
    if (!wanted.length) return from;
    for (let at = super.indexOf(wanted[0], from); at >= 0 && at + wanted.length <= this.length; at = super.indexOf(wanted[0], at + 1)) {
      let n = 1;
      while (n < wanted.length && this[at + n] === wanted[n]) n++;
      if (n === wanted.length) return at;
    }
    return -1;
  }
  includes(what: number | string | Uint8Array, from = 0) {
    return this.indexOf(what, from) >= 0;
  }
  private get view() {
    return new DataView(this.buffer, this.byteOffset, this.byteLength);
  }
  readUInt8(at = 0) {
    return this.view.getUint8(at);
  }
  readUInt16LE(at = 0) {
    return this.view.getUint16(at, true);
  }
  readInt16LE(at = 0) {
    return this.view.getInt16(at, true);
  }
  readUInt16BE(at = 0) {
    return this.view.getUint16(at);
  }
  readUInt32LE(at = 0) {
    return this.view.getUint32(at, true);
  }
  readInt32LE(at = 0) {
    return this.view.getInt32(at, true);
  }
  readUInt32BE(at = 0) {
    return this.view.getUint32(at);
  }
  readBigUInt64LE(at = 0) {
    return this.view.getBigUint64(at, true);
  }
  write(text: string, at = 0, encoding = 'utf8') {
    const b = encoded(text, encoding).subarray(0, this.length - at);
    this.set(b, at);
    return b.length;
  }
  writeUInt8(x: number, at = 0) {
    this.view.setUint8(at, x);
    return at + 1;
  }
  writeUInt16LE(x: number, at = 0) {
    this.view.setUint16(at, x, true);
    return at + 2;
  }
  writeInt16LE(x: number, at = 0) {
    this.view.setInt16(at, x, true);
    return at + 2;
  }
  writeUInt16BE(x: number, at = 0) {
    this.view.setUint16(at, x);
    return at + 2;
  }
  writeUInt32LE(x: number, at = 0) {
    this.view.setUint32(at, x, true);
    return at + 4;
  }
  writeBigUInt64LE(x: bigint, at = 0) {
    this.view.setBigUint64(at, x, true);
    return at + 8;
  }
  writeUInt32BE(x: number, at = 0) {
    this.view.setUint32(at, x);
    return at + 4;
  }
}

/** Los mismos bytes, sin copiarlos, con lo que añade Buffer. */
export const asBuffer = (b: Uint8Array) => new Bytes(b.buffer as ArrayBuffer, b.byteOffset, b.byteLength);
const compare = (a: Uint8Array, b: Uint8Array) => {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return Math.sign(a.length - b.length);
};

export const Buffer = {
  alloc: (n: number, fill?: number) => (fill === undefined ? new Bytes(n) : new Bytes(n).fill(fill)),
  from(x: string | ArrayBuffer | ArrayLike<number>, a?: string | number, length?: number) {
    if (typeof x === 'string') return asBuffer(encoded(x, a as string | undefined));
    if (x instanceof ArrayBuffer) return new Bytes(x, a as number | undefined, length);
    const out = new Bytes(x.length);
    out.set(x);
    return out;
  },
  concat(parts: readonly Uint8Array[], total = parts.reduce((n, p) => n + p.length, 0)) {
    const out = new Bytes(total);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  },
  compare,
  isBuffer: (x: unknown) => x instanceof Bytes,
  byteLength: (s: string | Uint8Array) => (typeof s === 'string' ? native.utf8(s).length : s.byteLength),
};
(globalThis as unknown as { Buffer: unknown }).Buffer = Buffer;
