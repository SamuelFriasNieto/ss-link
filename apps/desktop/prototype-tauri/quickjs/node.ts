// PROTOTIPO (#544). Lo justo de Node que usan entry.ts, rom-file.ts, storage-fs y state-seal.ts, para no cambiarlos.
import { Bytes, native } from './globals';
const clean = (p: string) => p.replace(/\\/g, '/');
export const join = (...p: string[]) => clean(p.join('/'));
export const dirname = (p: string) => clean(p).replace(/\/[^/]*$/, '');
export const resolve = (...p: string[]) => {
  const out: string[] = [];
  const full = ["C:/", ...p].reduce((a, b) => (/^([a-z]:)?[\\/]/i.test(b) ? b : `${a}/${b}`));
  for (const s of clean(full).split('/')) if (s === '..') out.pop(); else if (s !== '.') out.push(s);
  return out.join('/');
};
export const relative = (from: string, to: string) => (to === from ? '' : to.startsWith(`${from}/`) ? to.slice(from.length + 1) : ['..', to].join('/'));
export const existsSync = (p: string) => native.size(p) !== undefined;
export const readFileSync = (p: string) => {
  const size = native.size(p);
  if (size === undefined) throw new Error(`No existe ${p}`);
  const b = native.readAt(p, 0, size);
  return new Bytes(b.buffer as ArrayBuffer, b.byteOffset, b.length);
};
export const readFile = async (p: string) => readFileSync(p);
export const writeFile = async (p: string, b: Uint8Array) => native.write(p, b);
export const rename = async (a: string, b: string) => native.rename(a, b);
export const mkdir = async (p: string) => native.mkdir(p);
export const stat = async (p: string) => ({ mtimeMs: native.modified(p) });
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
export const createHash = () => {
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
export const rmSync = (p: string) => native.removeDir(p);
export const writeFileSync = (p: string, b: Uint8Array | string) => native.write(p, typeof b === 'string' ? native.utf8(b) : b);
export const readdirSync = (p: string) => native.list(p);
export const utimesSync = (p: string, _read: Date, written: Date) => native.setModified(p, written.getTime());
export const tmpdir = () => native.tmp();
export const mkdtempSync = (start: string) => {
  const dir = clean(start) + [...native.random(6)].map((b) => b.toString(16).padStart(2, '0')).join('');
  native.mkdir(dir);
  return dir;
};
export const statSync = (p: string) => {
  const size = native.size(p);
  return size === undefined ? undefined : { isFile: () => true, size: BigInt(size), mtimeNs: BigInt(Math.round(native.modified(p) * 1e6)) };
};
