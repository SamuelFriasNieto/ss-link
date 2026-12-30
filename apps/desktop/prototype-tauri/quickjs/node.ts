// PROTOTIPO (#544). Lo justo de Node que usan el motor y el proceso principal, para no cambiarlos.
import { Bytes, native } from './globals';
const clean = (p: string) => p.replace(/\\/g, '/');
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
/** Sin `.` ni `..`, salvo los que se salgan por delante. */
const normal = (p: string) => {
  const out: string[] = [];
  for (const s of clean(p).split('/')) {
    if (s === '..' && out.length && !['', '..'].includes(out.at(-1)!)) out.pop();
    else if (s !== '.' && (s || !out.length)) out.push(s);
  }
  return out.join('/');
};
export const join = (...p: string[]) => normal(p.filter(Boolean).join('/')) || '.';
export const dirname = (p: string) => clean(p).replace(/\/[^/]*$/, '');
export const extname = (p: string) => /[^/]\.?(\.[^./]*)$/.exec(clean(p))?.[1] ?? '';
export const basename = (p: string, ending = '') => {
  const base = clean(p).replace(/\/+$/, '').replace(/^.*\//, '');
  return ending && base.endsWith(ending) ? base.slice(0, -ending.length) : base;
};
export const parse = (p: string) => ({ dir: dirname(p), base: basename(p), ext: extname(p), name: basename(p, extname(p)) });
export const win32 = { join: (...p: string[]) => join(...p).replaceAll('/', '\\'), dirname: (p: string) => p.replace(/[\\/][^\\/]*$/, ''), basename };
export const resolve = (...p: string[]) => {
  const out: string[] = [];
  const whole = (s: string) => /^([a-z]:)?[\\/]/i.test(s);
  let full = p.reduce((a, b) => (whole(b) || !a ? b : `${a}/${b}`), '');
  if (!whole(full)) full = `${native.cwd()}/${full}`;
  for (const s of clean(full).split('/'))
    if (s === '..') out.pop();
    else if (s !== '.') out.push(s);
  return out.join('/');
};
export const relative = (from: string, to: string) => (to === from ? '' : to.startsWith(`${from}/`) ? to.slice(from.length + 1) : ['..', to].join('/'));
export const existsSync = (p: string) => native.size(p) !== undefined;
export const readFileSync = (p: string, encoding?: string) => {
  const b = disk(() => native.readAt(p, 0, native.size(p) ?? 0));
  const bytes = new Bytes(b.buffer as ArrayBuffer, b.byteOffset, b.length);
  return (encoding ? bytes.toString() : bytes) as Bytes & string;
};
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
  try {
    disk(() => native.removeFile(p));
  } catch (err) {
    // O no está, o es una carpeta.
    if ((err as { code?: string }).code !== 'ENOENT') native.removeDir(p);
    else if (!force) throw err;
  }
};
export const writeFileSync = (p: string, b: Uint8Array | string, { flag = 'w' } = {}) => {
  if (flag === 'wx' && existsSync(p)) throw new Error(`Ya existe ${p}`);
  disk(() => native.write(p, typeof b === 'string' ? native.utf8(b) : b));
};
export const readdirSync = (p: string) => disk(() => native.list(p));
export const utimesSync = (p: string, _read: Date, written: Date) => native.setModified(p, written.getTime());
export const tmpdir = () => native.tmp();
export const mkdtempSync = (start: string) => {
  const dir = clean(start) + [...native.random(6)].map((b) => b.toString(16).padStart(2, '0')).join('');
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
  return { isFile: () => true, size: BigInt(size), mtimeMs, mtimeNs: BigInt(Math.round(mtimeMs * 1e6)) };
};
export const randomUUID = () => crypto.randomUUID();
export const userInfo = () => ({ username: (JSON.parse(native.config) as { user: string }).user });
/** Solo los usa el instalador de Windows, que aquí no es este. */
export const execFile = () => {
  throw new Error('Aquí no se abren programas');
};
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
