// PROTOTIPO (#544). Lo justo de Node que usan el motor, el proceso principal y los programas de prueba (tools/rust), para no
// cambiarlos. Lo que un programa no usa no entra en él.
import { asBuffer, Buffer } from './buffer';
import { native } from './globals';
const clean = (p: string) => p.replace(/\\/g, '/');
const own = () => (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;
/** Un error de disco lleva su código, como en Node: lo miran quienes esperan que algo pueda no estar. */
function disk<T>(f: () => T): T {
  try {
    return f();
  } catch (err) {
    const code = /^E[A-Z]+(?=:)/.exec((err as Error).message)?.[0];
    if (code) (err as { code?: string }).code = code;
    throw err;
  }
}
/** Quita los «.», y cada «..» con lo que tenga delante, salvo los que se salgan. */
const tidy = (p: string) => {
  const out: string[] = [];
  for (const s of clean(p).split('/')) {
    if (s === '..' && out.length && !['', '..'].includes(out.at(-1)!)) out.pop();
    else if (s !== '.' && (s || !out.length)) out.push(s);
  }
  return out.join('/');
};
export const join = (...p: string[]) => tidy(p.filter(Boolean).join('/')) || '.';
export const basename = (p: string, end = '') => {
  const name = clean(p).replace(/\/+$/, '').split('/').at(-1)!;
  return end && name !== end && name.endsWith(end) ? name.slice(0, -end.length) : name;
};
export const extname = (p: string) => /.(\.[^.]*)$/.exec(basename(p))?.[1] ?? '';
export const parse = (p: string) => ({ dir: dirname(p), base: basename(p), ext: extname(p), name: basename(p, extname(p)) });
/** Aquí `basename` ya entiende las dos barras. */
export const win32 = { join: (...p: string[]) => join(...p).replaceAll('/', '\\'), dirname: (p: string) => p.replace(/[\\/][^\\/]*$/, ''), basename };
export const sep = '/';
export const isAbsolute = (p: string) => /^([a-z]:)?[\\/]/i.test(p);
export const dirname = (p: string) => clean(p).replace(/\/[^/]*$/, '');
export const resolve = (...p: string[]) => tidy([native.cwd(), ...p].reduce((a, b) => (isAbsolute(b) ? b : `${a}/${b}`)));
export const relative = (from: string, to: string) => (to === from ? '' : to.startsWith(`${from}/`) ? to.slice(from.length + 1) : ['..', to].join('/'));
export const existsSync = (p: string) => native.size(p) !== undefined;
export function readFileSync(p: string): Uint8Array<ArrayBuffer>;
export function readFileSync(p: string, encoding: string | { encoding: string }): string;
export function readFileSync(p: string, encoding?: string | { encoding: string }): Uint8Array | string {
  const b = asBuffer(disk(() => native.readAt(p, 0, native.size(p) ?? 0)));
  return encoding ? b.toString(typeof encoding === 'string' ? encoding : encoding.encoding) : b;
}
export const readFile = async (p: string) => readFileSync(p);
export const writeFile = async (p: string, b: Uint8Array | string) => writeFileSync(p, b);
export const rename = async (a: string, b: string) => renameSync(a, b);
export const renameSync = (a: string, b: string) => disk(() => native.rename(a, b));
export const mkdir = async (p: string) => native.mkdir(p);
export const stat = async (p: string) => {
  const found = statSync(p);
  return { size: Number(found.size), mtimeMs: found.mtimeMs };
};
export const open = async (path: string) => {
  let at = 0;
  return {
    async read(into: Uint8Array, offset: number, length: number, position: number | null) {
      const got = native.readAt(path, position ?? at, length);
      into.set(got, offset);
      if (position === null) at += got.length;
      return { bytesRead: got.length };
    },
    async close() {},
  };
};
export const createHash = (name = 'sha1') => {
  if (name === 'sha256') {
    let all = '';
    const hash = { update: (text: string) => ((all += text), hash), digest: () => native.sha256(native.utf8(all)) };
    return hash;
  }
  native.sha1Start();
  const hash = { update: (b: Uint8Array) => (native.sha1Update(b), hash), digest: () => native.sha1End() };
  return hash;
};
export const crc32 = (b: Uint8Array) => native.crc32(b);
// La partida de la 3DS (azahar-save.ts) es un archivo suelto y se maneja sin promesas. Aquí un archivo abierto es su ruta.
export const openSync = (p: string) => p;
export const closeSync = () => {};
export const readSync = (p: string, into: Uint8Array, offset: number, length: number, position: number) => {
  const got = native.readAt(p, position, length);
  into.set(got, offset);
  return got.length;
};
export const mkdirSync = (p: string) => native.mkdir(p);
export const rmSync = (p: string, { force = false } = {}) => {
  if (native.isDir(p)) return native.removeDir(p);
  try {
    disk(() => native.removeFile(p));
  } catch (err) {
    if (!force || (err as { code?: string }).code !== 'ENOENT') throw err;
  }
};
export const unlinkSync = (p: string) => disk(() => native.removeFile(p));
export const readdirSync = (p: string) => disk(() => native.readDir(p)).sort();
export const writeFileSync = (p: string, b: Uint8Array | string, { flag = 'w' } = {}) => {
  if (flag === 'wx' && existsSync(p)) throw new Error(`Ya existe ${p}`);
  disk(() => native.write(p, typeof b === 'string' ? native.utf8(b) : b));
};
export const appendFileSync = (p: string, b: Uint8Array | string) =>
  writeFileSync(p, Buffer.concat([existsSync(p) ? readFileSync(p) : new Uint8Array(), Buffer.from(b as string)]));
export const copyFileSync = (from: string, to: string) => native.write(to, readFileSync(from));
export const utimesSync = (p: string, _read: Date, written: Date) => native.setModified(p, written.getTime());
export const tmpdir = () => clean(native.tmp()).replace(/\/$/, '');
export const mkdtempSync = (start: string) => {
  const dir = clean(start) + Buffer.from(native.random(6)).toString('hex');
  native.mkdir(dir);
  return dir;
};
export const statSync = (p: string, { throwIfNoEntry = true } = {}) => {
  const size = native.size(p);
  if (size === undefined) {
    if (throwIfNoEntry) throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });
    return undefined as never;
  }
  const mtimeMs = native.modified(p);
  const folder = native.isDir(p);
  return { isFile: () => !folder, isDirectory: () => folder, size: BigInt(size), mtimeMs, mtimeNs: BigInt(Math.round(mtimeMs * 1e6)) };
};
export const randomUUID = () => crypto.randomUUID();
export const userInfo = () => ({ username: (JSON.parse(native.config) as { user: string }).user });
export const promisify = (f: unknown) => f;
export class SourceMap {}
/** Solo lo usan los tests. */
export class EventEmitter {
  private readonly all = new Map<string, ((...a: unknown[]) => void)[]>();
  on(event: string, cb: (...a: unknown[]) => void) {
    this.all.set(event, [...(this.all.get(event) ?? []), cb]);
    return this;
  }
  emit(event: string, ...a: unknown[]) {
    const all = this.all.get(event) ?? [];
    for (const cb of all) cb(...a);
    return all.length > 0;
  }
}

// Lo demás solo lo usan los programas de prueba.
export const homedir = () => clean(own().env.USERPROFILE ?? own().env.HOME ?? '/');

type Options = { encoding?: string };
/** `spawnSync` solo sabe esperar a que acabe y dar lo que ha escrito, como texto. */
export const spawnSync = (program: string, args: string[], _options?: Options) => native.command(program, args);
const outside = (what: string) => () => {
  throw new Error(`${what} no se puede dentro del motor`);
};
/** Los pone tools/rust/program.ts: el proceso lo abre quien ha lanzado el programa. En la app no hay ninguno. */
const child =
  (how: 'fork' | 'spawn' | 'execFile') =>
  (...a: unknown[]) => {
    const all = (globalThis as unknown as { __children?: Record<string, (...a: unknown[]) => unknown> }).__children;
    return all ? all[how](...a) : outside(how)();
  };
export const fork = child('fork');
export const spawn = child('spawn');
export const execFile = child('execFile');
export const execFileSync = outside('execFileSync');
export const createServer = outside('createServer');
/** Cuántos hay, que es lo único que miran las herramientas. Lo dice quien ha lanzado el programa (tools/rust/program.ts). */
export const cpus = (): unknown[] => {
  const { __cpus } = globalThis as unknown as { __cpus?: number };
  return __cpus ? Array.from({ length: __cpus }) : outside('cpus')();
};

/** zlib sin comprimir (RFC 1950 y 1951): vale para un PNG, que solo pide que se pueda abrir. */
export const deflateSync = (b: Uint8Array) => {
  const parts: Uint8Array[] = [Uint8Array.of(0x78, 0x01)];
  for (let at = 0; at === 0 || at < b.length; at += 0xffff) {
    const n = Math.min(0xffff, b.length - at);
    parts.push(Uint8Array.of(at + n >= b.length ? 1 : 0, n, n >> 8, ~n, ~n >> 8), b.subarray(at, at + n));
  }
  let [low, high] = [1, 0];
  for (const x of b) {
    low = (low + x) % 65521;
    high = (high + low) % 65521;
  }
  return Buffer.concat([...parts, Uint8Array.of(high >> 8, high, low >> 8, low)]);
};

const bytesOf = (x: unknown) => (ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : null);
export function isDeepStrictEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const [x, y] = [bytesOf(a), bytesOf(b)];
  if (x && y) return x.length === y.length && x.every((v, i) => v === y[i]);
  if ((a instanceof Map && b instanceof Map) || (a instanceof Set && b instanceof Set)) return isDeepStrictEqual([...a], [...b]);
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  const [keys, others] = [Object.keys(a), Object.keys(b)];
  return (
    keys.length === others.length &&
    keys.every((k) => Object.hasOwn(b, k) && isDeepStrictEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}
const fail = (message: string | Error | undefined, usual: string) => {
  throw message instanceof Error ? message : new Error(message ?? usual);
};
const show = (x: unknown) => JSON.stringify(x) ?? String(x);
const assert = Object.assign((ok: unknown, message?: string | Error) => void (ok || fail(message, 'No se cumple')), {
  ok: (ok: unknown, message?: string | Error) => void (ok || fail(message, 'No se cumple')),
  equal: (a: unknown, b: unknown, message?: string | Error) => void (Object.is(a, b) || fail(message, `${show(a)} no es ${show(b)}`)),
  deepEqual: (a: unknown, b: unknown, message?: string | Error) => void (isDeepStrictEqual(a, b) || fail(message, `${show(a)} no es ${show(b)}`)),
});
export default assert;
