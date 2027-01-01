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
  size(path: string): number | undefined;
  modified(path: string): number;
  readAt(path: string, offset: number, length: number): Uint8Array;
  write(path: string, b: Uint8Array): void;
  rename(from: string, to: string): void;
  mkdir(path: string): void;
  post(b: Uint8Array): void;
  postFrame(json: string): void;
  separateThreads(): number;
  /** Prepara OpenGL para el núcleo que se abra después, o lanza un error si este equipo no puede. */
  openGl(): void;
  /** El núcleo ha aceptado OpenGL y dibuja con él. */
  usesGl(): boolean;
  open(dll: string, system: string, save: string, options: string[]): string;
  load(path: string, rom: Uint8Array | null): number[] | undefined;
  message(): string | undefined;
  input(buttons: number, x: number, y: number, pressed: number, sx: number, sy: number): void;
  run(draw: boolean): number[] | undefined;
  audio(): Int16Array | undefined;
  memory(id: number, offset: number, length: number): Uint8Array | undefined;
  writeMemory(id: number, b: Uint8Array, offset: number): boolean;
  serialize(): Uint8Array | undefined;
  unserialize(b: Uint8Array): boolean;
  gameRead(address: number, length: number): Uint8Array | undefined;
  gameWrite(address: number, b: Uint8Array): boolean;
  gameRegions(max: number): number[];
  setClock(milliseconds: number): boolean;
  setSoundSlowdown(times: number): boolean;
  removeDir(path: string): void;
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
  /** La última imagen, en RGBA. Solo para los tests y los programas de prueba: en la app no pasa por JavaScript. */
  frame(): ArrayBuffer;
  /** Las variables de entorno, nombre y valor seguidos. */
  env(): string[];
  isDir(path: string): boolean;
  readDir(path: string): string[];
  removeFile(path: string): void;
  command(program: string, args: string[]): { status: number | null; stdout: string; stderr: string };
  /** Espera y acaba el proceso: no vuelve. */
  halt(milliseconds: number): void;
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

/** QuickJS no trae los idiomas. De ellos la app usa dos cosas: una lista con «o» (src/texts) y la fecha de una partida (rom-library.ts). */
const LAST: Record<string, (first: string, last: string, count: number) => string> = {
  es: (first, last) => `${first} o ${last}`,
  en: (first, last, count) => `${first}${count > 2 ? ',' : ''} or ${last}`,
  'pt-BR': (first, last) => `${first} ou ${last}`,
};
root.Intl = {
  ListFormat: class {
    private readonly join;
    constructor(locale: string, { type }: { type: string }) {
      this.join = LAST[locale];
      if (type !== 'disjunction' || !this.join) throw new Error(`Aquí no hay listas de ese tipo: ${type}, ${locale}`);
    }
    format(items: readonly string[]) {
      return items.length < 2 ? items.join('') : this.join(items.slice(0, -1).join(', '), items.at(-1)!, items.length);
    }
  },
};
Date.prototype.toLocaleString = function (locale?: unknown) {
  const two = (n: number) => String(n).padStart(2, '0');
  const [day, month, hours, rest] = [this.getDate(), this.getMonth() + 1, this.getHours(), `${two(this.getMinutes())}:${two(this.getSeconds())}`];
  if (locale === 'en') return `${month}/${day}/${this.getFullYear()}, ${hours % 12 || 12}:${rest} ${hours < 12 ? 'AM' : 'PM'}`;
  if (locale === 'pt-BR') return `${two(day)}/${two(month)}/${this.getFullYear()}, ${two(hours)}:${rest}`;
  return `${day}/${month}/${this.getFullYear()}, ${hours}:${rest}`;
};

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
  /** Si queda algún temporizador. */
  __waiting: () => timers.size > 0,
});
