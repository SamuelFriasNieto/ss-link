// PROTOTIPO (#544). Lo que QuickJS no trae y usa el motor. Lo de verdad lo hace Rust (src-tauri/src/engine.rs).
export interface Native {
  log(s: string): void;
  now(): number;
  origin(): number;
  utf8(s: string): Uint8Array;
  text(b: Uint8Array): string;
  random(n: number): Uint8Array;
  crc32(b: Uint8Array): number;
  sha1Start(): void;
  sha1Update(b: Uint8Array): void;
  sha1End(): string;
  sha256(b: Uint8Array): string;
  /** Las partes de una dirección: [origen, ruta]. Nada si no vale. */
  url(url: string): string[] | undefined;
  /** Lo que ha puesto quien lo ha arrancado: un JSON. */
  config: string;
  /** Le dice algo: un JSON. Contesta por `__host`. */
  host(json: string): void;
  lock(path: string): boolean;
  removeFile(path: string): void;
  size(path: string): number | undefined;
  modified(path: string): number;
  readAt(path: string, offset: number, length: number): Uint8Array;
  write(path: string, b: Uint8Array): void;
  rename(from: string, to: string): void;
  mkdir(path: string): void;
  post(b: Uint8Array): void;
  postFrame(json: string): void;
  separateThreads(): number;
  open(dll: string, system: string, save: string, options: string[]): string;
  load(path: string, rom: Uint8Array | null): number[] | undefined;
  message(): string | undefined;
  input(buttons: number, x: number, y: number, pressed: number, sx: number, sy: number): void;
  run(draw: boolean): number[] | undefined;
  audio(): Int16Array | undefined;
  /** Copia de la última imagen: solo la piden los tests. */
  frame(): Uint8Array;
  memory(id: number, offset: number, length: number): Uint8Array | undefined;
  writeMemory(id: number, b: Uint8Array, offset: number): boolean;
  serialize(): Uint8Array | undefined;
  unserialize(b: Uint8Array): boolean;
  gameRead(address: number, length: number): Uint8Array | undefined;
  gameWrite(address: number, b: Uint8Array): boolean;
  gameRegions(max: number): number[];
  setClock(milliseconds: number): boolean;
  removeDir(path: string): void;
  list(path: string): string[];
  setModified(path: string, milliseconds: number): void;
  tmp(): string;
  cwd(): string;
  /** Segundos que se restan a la hora universal en la hora que lee el núcleo; null: la del equipo. */
  setZone(secondsWest: number | null): void;
  /** Los trozos de memoria que anuncia el núcleo: dirección y largo de cada uno, seguidos. Se leen por su número. */
  zones(): number[];
  readZone(index: number, offset: number, length: number): Uint8Array | undefined;
  writeZone(index: number, offset: number, b: Uint8Array): boolean;
  probe: boolean;
  unload(): void;
}
const root = globalThis as unknown as Record<string, unknown> & { native: Native };
export const native = root.native;
const line = (...a: unknown[]) =>
  native.log(a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
root.console = { log: line, warn: line, error: line, info: line, debug: line };
root.performance = { now: () => native.now(), timeOrigin: native.origin() };
root.TextEncoder = class {
  encode(s = '') {
    return native.utf8(s);
  }
};
root.TextDecoder = class {
  decode(b: Uint8Array) {
    return native.text(b);
  }
};
root.crypto = {
  /** Solo SHA-1, la huella de una ROM que ya está en memoria (sha1.ts del núcleo). */
  subtle: {
    async digest(name: string, b: Uint8Array) {
      if (name !== 'SHA-1') throw new Error(`Aquí no hay ${name}`);
      native.sha1Start();
      native.sha1Update(b);
      return Uint8Array.from(native.sha1End().match(/../g)!, (h) => parseInt(h, 16)).buffer;
    },
  },
  getRandomValues: (b: Uint8Array) => (b.set(native.random(b.length)), b),
  randomUUID: () => [...native.random(16)].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join(''),
};
root.URL = class {
  readonly origin: string;
  readonly pathname: string;
  constructor(readonly href: string) {
    const parts = native.url(href);
    if (!parts) throw new TypeError(`No es una dirección: ${href}`);
    [this.origin, this.pathname] = parts;
  }
};
/** Lo que contesta `fetch` (electron.ts), que ya lo trae todo. */
export class Response {
  readonly status: number;
  constructor(
    private readonly bytes: Uint8Array = new Uint8Array(),
    { status = 200 } = {},
  ) {
    this.status = status;
  }
  get ok() {
    return this.status >= 200 && this.status < 300;
  }
  get body() {
    let left: Uint8Array | null = this.bytes;
    return {
      getReader: () => ({
        read: async () => {
          const value = left;
          left = null;
          return { done: !value, value };
        },
        cancel: async () => {},
      }),
    };
  }
}
root.Response = Response;
/** El plazo de una descarga lo pone Rust. */
root.AbortSignal = { timeout: () => undefined };
root.process = { on() {}, env: {} };

type Timer = { at: number; every: number | null; cb: () => void };
const timers = new Map<number, Timer>();
let id = 0;
const add = (cb: () => void, ms: number, every: number | null) => (timers.set(++id, { at: native.now() + ms, every, cb }), id);
const drop = (n: number) => void timers.delete(n);
Object.assign(root, {
  setTimeout: (cb: () => void, ms = 0) => add(cb, ms, null),
  setInterval: (cb: () => void, ms = 0) => add(cb, ms, Math.max(1, ms)),
  setImmediate: (cb: () => void) => add(cb, 0, null),
  clearTimeout: drop,
  clearInterval: drop,
  clearImmediate: drop,
  /** Llama al primero que toque y dice cuántos ms faltan para el siguiente. De uno en uno: como en Node, entre dos se atienden las promesas. */
  __timers() {
    const next = () => [...timers].reduce<[number, Timer] | null>((a, b) => (a && a[1].at <= b[1].at ? a : b), null);
    const first = next();
    const t = native.now();
    if (first && first[1].at <= t) {
      const [n, x] = first;
      if (x.every === null) timers.delete(n);
      else x.at = t + x.every;
      x.cb();
    }
    const after = next();
    return after ? Math.min(1000, Math.max(0, after[1].at - native.now())) : 1000;
  },
});
/** Lo que se usa del Buffer de Node. */
export class Bytes extends Uint8Array {
  toString(encoding?: string, from = 0, to = this.length) {
    const b = this.subarray(from, to);
    if (encoding === 'hex') return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return encoding === 'latin1' ? String.fromCharCode(...b) : native.text(b);
  }
  private get view() {
    return new DataView(this.buffer, this.byteOffset, this.byteLength);
  }
  readUInt16BE(at = 0) {
    return this.view.getUint16(at);
  }
  writeUInt16BE(x: number, at = 0) {
    this.view.setUint16(at, x);
    return at + 2;
  }
  writeUInt32BE(x: number, at = 0) {
    this.view.setUint32(at, x);
    return at + 4;
  }
  readUInt32BE(at = 0) {
    return this.view.getUint32(at);
  }
  readUInt32LE(at = 0) {
    return this.view.getUint32(at, true);
  }
  readBigUInt64LE(at = 0) {
    return this.view.getBigUint64(at, true);
  }
  writeUInt32LE(x: number, at = 0) {
    this.view.setUint32(at, x, true);
    return at + 4;
  }
  writeBigUInt64LE(x: bigint, at = 0) {
    this.view.setBigUint64(at, x, true);
    return at + 8;
  }
  write(s: string, at = 0) {
    const b = native.utf8(s);
    this.set(b, at);
    return b.length;
  }
  equals(b: Uint8Array) {
    return this.length === b.length && this.every((x, i) => x === b[i]);
  }
  override indexOf(x: number | string | Uint8Array, from = 0): number {
    if (typeof x === 'number') return super.indexOf(x, from);
    const b = typeof x === 'string' ? native.utf8(x) : x;
    for (let at = super.indexOf(b[0], from); at >= 0 && at + b.length <= this.length; at = super.indexOf(b[0], at + 1))
      if (b.every((v, i) => this[at + i] === v)) return at;
    return -1;
  }
}
const bytesFrom = (x: ArrayBuffer | ArrayLike<number> | string, encoding?: string | number, length?: number) => {
  if (x instanceof ArrayBuffer) return new Bytes(x, encoding as number | undefined, length);
  if (typeof x !== 'string') return Bytes.from(x);
  return Bytes.from(encoding === 'hex' ? x.match(/../g)!.map((h) => parseInt(h, 16)) : native.utf8(x));
};
const concat = (parts: Uint8Array[]) => {
  const out = new Bytes(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
root.Buffer = {
  alloc: (n: number) => new Bytes(n),
  from: bytesFrom,
  concat,
  isBuffer: (x: unknown) => x instanceof Bytes,
  compare(a: Uint8Array, b: Uint8Array) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return Math.sign(a.length - b.length);
  },
};
