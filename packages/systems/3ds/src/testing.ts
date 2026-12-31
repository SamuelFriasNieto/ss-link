export interface FakeCartridge {
  productCode?: string;
  titleId?: bigint;
  /** El nombre en el icono; null: sin icono. */
  title?: string | null;
  /** `yes`: cifrada. `marked`: lo dice, pero su contenido ya no lo está. */
  encrypted?: 'yes' | 'marked';
  /** Los archivos del juego (RomFS), por su ruta: `a/0/7/2`. */
  files?: Record<string, Uint8Array>;
  /** Lo que ocupa el programa en la memoria: dónde empieza cada parte, sus páginas y su tamaño, y los ceros del final. */
  program?: { code: FakePart; data: FakePart; zeros: number };
}
interface FakePart {
  from: number;
  pages: number;
  size: number;
}

const UNIT = 0x200;
const NCCH = 0x4000;
const EXEFS = 0xa00;
const ROMFS = 0x6000;

/** Un cartucho de 3DS de mentira: las cabeceras, el nombre de su icono y los archivos que se le pidan. */
export function cartridge({
  productCode = 'CTR-P-EK2A',
  titleId = 0x0004000000055e00n,
  title = 'Pokémon Y',
  encrypted,
  files,
  program,
}: FakeCartridge = {}): Uint8Array {
  const romFs = files ? fileSystem(files) : new Uint8Array(0);
  const rom = new Uint8Array(ROMFS + romFs.length);
  const view = new DataView(rom.buffer);
  const ascii = (at: number, text: string) =>
    rom.set(
      [...text].map((c) => c.charCodeAt(0)),
      at,
    );
  ascii(0x100, 'NCSD');
  view.setUint32(0x120, NCCH / UNIT, true);
  ascii(NCCH + 0x100, 'NCCH');
  view.setBigUint64(NCCH + 0x118, titleId, true);
  ascii(NCCH + 0x150, productCode);
  rom[NCCH + 0x18f] = encrypted ? 0 : 0x04;
  if (encrypted === 'yes') return rom.fill(0xa5, NCCH + 0x200);
  view.setBigUint64(NCCH + 0x400, titleId, true);
  if (program) {
    const { code, data, zeros } = program;
    [code.from, code.pages, code.size].forEach((v, i) => view.setUint32(NCCH + 0x210 + i * 4, v, true));
    [data.from, data.pages, data.size, zeros].forEach((v, i) => view.setUint32(NCCH + 0x230 + i * 4, v, true));
  }
  if (files) {
    view.setUint32(NCCH + 0x1b0, (ROMFS - NCCH) / UNIT, true);
    rom.set(romFs, ROMFS);
  }
  if (title === null) return rom;
  view.setUint32(NCCH + 0x1a0, EXEFS / UNIT, true);
  ascii(NCCH + EXEFS, '.code');
  view.setUint32(NCCH + EXEFS + 12, 0x200, true);
  ascii(NCCH + EXEFS + 16, 'icon');
  view.setUint32(NCCH + EXEFS + 24, 0x200, true);
  view.setUint32(NCCH + EXEFS + 28, 0x36c0, true);
  const icon = NCCH + EXEFS + 0x400;
  ascii(icon, 'SMDH');
  [...title].forEach((c, i) => view.setUint16(icon + 0x208 + i * 2, c.charCodeAt(0), true));
  return rom;
}

const concat = (parts: readonly Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
};
const words = (...values: number[]) => new Uint8Array(new Uint32Array(values).buffer);
const halves = (...values: number[]) => new Uint8Array(new Uint16Array(values).buffer);
const letters = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const utf16 = (text: string) => halves(...Array.from({ length: text.length }, (_, i) => text.charCodeAt(i)));
const padded = (bytes: Uint8Array, to = 4) => concat([bytes, new Uint8Array((to - (bytes.length % to)) % to)]);
const NONE = 0xffff_ffff;

/** El RomFS: la cabecera del nivel 3 va tras 0x1000 bytes de huellas, y luego las tablas de carpetas, de archivos y los datos. */
function fileSystem(files: Record<string, Uint8Array>): Uint8Array {
  interface Dir {
    name: string;
    dirs: Dir[];
    files: { name: string; bytes: Uint8Array }[];
    at: number;
  }
  const root: Dir = { name: '', dirs: [], files: [], at: 0 };
  const all = [root];
  for (const [path, bytes] of Object.entries(files)) {
    const parts = path.split('/');
    const name = parts.pop()!;
    let dir = root;
    for (const part of parts) {
      let next = dir.dirs.find((d) => d.name === part);
      if (!next) {
        next = { name: part, dirs: [], files: [], at: 0 };
        dir.dirs.push(next);
        all.push(next);
      }
      dir = next;
    }
    dir.files.push({ name, bytes });
  }
  const entrySize = (fixed: number, name: string) => fixed + padded(utf16(name)).length;
  let at = 0;
  for (const d of all) {
    d.at = at;
    at += entrySize(24, d.name);
  }
  const fileTable: Uint8Array[] = [];
  const data: Uint8Array[] = [];
  let [fileAt, dataAt] = [0, 0];
  const firstFile = new Map<Dir, number>();
  for (const d of all) {
    if (d.files.length) firstFile.set(d, fileAt);
    d.files.forEach(({ name, bytes }, i) => {
      const size = entrySize(32, name);
      const next = i + 1 < d.files.length ? fileAt + size : NONE;
      fileTable.push(words(d.at, next, dataAt, 0, bytes.length, 0, NONE, name.length * 2), padded(utf16(name)));
      const stored = padded(bytes, 16);
      data.push(stored);
      fileAt += size;
      dataAt += stored.length;
    });
  }
  const siblings = new Map<Dir, number>();
  for (const d of all) d.dirs.forEach((c, i) => siblings.set(c, d.dirs[i + 1]?.at ?? NONE));
  const dirTable = concat(
    all.flatMap((d) => [words(0, siblings.get(d) ?? NONE, d.dirs[0]?.at ?? NONE, firstFile.get(d) ?? NONE, NONE, d.name.length * 2), padded(utf16(d.name))]),
  );
  const tables = concat(fileTable);
  const HEADER = 0x28;
  const filesAt = HEADER + dirTable.length;
  const dataStart = Math.ceil((filesAt + tables.length) / 16) * 16;
  const header = words(HEADER, HEADER, 0, HEADER, dirTable.length, filesAt, 0, filesAt, tables.length, dataStart);
  return concat([new Uint8Array(0x1000), padded(concat([header, dirTable, tables]), 16), ...data]);
}

/** Un paquete GARC con esos archivos. */
export function garcFile(files: readonly Uint8Array[]): Uint8Array {
  const data = files.map((f) => padded(f));
  let at = 0;
  const entries = files.map((f, i) => {
    const entry = words(1, at, at + data[i].length, f.length);
    at += data[i].length;
    return entry;
  });
  const fato = concat([letters('OTAF'), words(12 + files.length * 4), halves(files.length, 0xffff), words(...files.map((_, i) => i * 16))]);
  const fatb = concat([letters('BTAF'), words(12 + files.length * 16, files.length), ...entries]);
  const fimb = concat([letters('BMIF'), words(12, at)]);
  const HEADER = 0x1c;
  const dataAt = HEADER + fato.length + fatb.length + fimb.length;
  return concat([letters('CRAG'), words(HEADER), halves(0xfeff, 0x0400), words(4, dataAt, dataAt + at, 0), fato, fatb, fimb, ...data]);
}

/** Comprimido como lo hace el juego (LZ11), pero sin repetir nada. */
export function lz11File(bytes: Uint8Array): Uint8Array {
  const out = [0x11, bytes.length & 0xff, (bytes.length >> 8) & 0xff, bytes.length >> 16];
  for (let i = 0; i < bytes.length; i += 8) out.push(0, ...bytes.subarray(i, i + 8));
  return Uint8Array.from(out);
}

/**
 * Una imagen con paleta: `pixel` da el número de color de cada punto. Los colores, en RGBA de 5, 5, 5 y 1 bits. Se guarda en una
 * de lados potencia de 2.
 */
export function paletteImage(width: number, height: number, colors: readonly number[], pixel: (x: number, y: number) => number): Uint8Array {
  const side = (n: number) => Math.max(8, 2 ** Math.ceil(Math.log2(n)));
  const [w, h] = [side(width), side(height)];
  const wide = colors.length > 16;
  const pixels = new Uint8Array(wide ? w * h : (w * h) / 2);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // Baldosas de 8×8, y dentro de cada una los puntos en zigzag: los bits de X y de Y, alternados.
      let n = (Math.floor(y / 8) * (w / 8) + Math.floor(x / 8)) * 64;
      for (let b = 0; b < 3; b++) n += (((x >> b) & 1) << (2 * b)) | (((y >> b) & 1) << (2 * b + 1));
      if (wide) pixels[n] = pixel(x, y);
      else pixels[n >> 1] |= pixel(x, y) << ((~n & 1) * 4); // el primero, en los bits altos
    }
  const image = padded(concat([halves(2, colors.length, ...colors), pixels]), 8);
  const footer = concat([
    letters('CLIM'),
    halves(0xfeff, 0x14),
    words(0x0202_0000, image.length + 0x28, 1),
    letters('imag'),
    words(16),
    halves(width, height),
    words(7, image.length),
  ]);
  return concat([image, footer]);
}

export { type Cpu, runArm } from './test/arm';
export { type FakeModule, GappyMemory, putModules } from './test/memory';
