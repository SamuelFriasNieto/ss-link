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
  memory(id: number, offset: number, length: number): Uint8Array | undefined;
  writeMemory(id: number, b: Uint8Array, offset: number): boolean;
  /** Los trozos de memoria que anuncia el núcleo: dirección y largo de cada uno, seguidos. Se leen por su número. */
  zones(): number[];
  readZone(index: number, offset: number, length: number): Uint8Array | undefined;
  writeZone(index: number, offset: number, b: Uint8Array): boolean;
  serialize(): Uint8Array | undefined;
  unserialize(b: Uint8Array): boolean;
  gameRead(address: number, length: number): Uint8Array | undefined;
  gameWrite(address: number, b: Uint8Array): boolean;
  gameRegions(max: number): number[];
  setClock(milliseconds: number): boolean;
  /** `_timezone` o `_daylight` de la biblioteca de C de los núcleos. Solo en Windows: en otro sistema no hay nada. */
  coreZone(name: string): number | undefined;
  setCoreZone(name: string, value: number): boolean;
  removeDir(path: string): void;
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
  getRandomValues: (b: Uint8Array) => (b.set(native.random(b.length)), b),
  randomUUID: () => [...native.random(16)].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join(''),
};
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
  /** Llama a los que tocan y dice cuántos ms faltan para el siguiente. */
  __timers() {
    const t = native.now();
    for (const [n, x] of [...timers]) {
      if (x.at > t || !timers.has(n)) continue;
      if (x.every === null) timers.delete(n);
      else x.at = t + x.every;
      x.cb();
    }
    let next = 1000;
    const after = native.now();
    for (const x of timers.values()) next = Math.min(next, Math.max(0, x.at - after));
    return next;
  },
});
// Lo piden al cargarse módulos del adaptador que aquí no se usan (OpenGL, procesadores).
class Bytes extends Uint8Array {
  toString(encoding?: string, from = 0, to = this.length) {
    const b = this.subarray(from, to);
    return encoding === 'latin1' ? String.fromCharCode(...b) : native.text(b);
  }
  private get view() {
    return new DataView(this.buffer, this.byteOffset, this.byteLength);
  }
  readUInt32LE(at = 0) {
    return this.view.getUint32(at, true);
  }
  readBigUInt64LE(at = 0) {
    return this.view.getBigUint64(at, true);
  }
}
const bytesFrom = (x: string | number[], encoding?: string) =>
  typeof x !== 'string' ? Bytes.from(x) : encoding === 'hex' ? Bytes.from(x.match(/../g)!.map((h) => parseInt(h, 16))) : native.utf8(x);
root.Buffer = { alloc: (n: number) => new Bytes(n), from: bytesFrom };
