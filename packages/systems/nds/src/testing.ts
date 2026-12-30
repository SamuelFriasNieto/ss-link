// Para los tests de quien lee archivos de una ROM de DS: construye ROMs, NARC, NCGR y NCLR de mentira. No es parte
// de la API de la app. `runThumb` ejecuta el código Thumb que se mete en un juego.
export { type Cpu, runThumb } from './test/thumb';

const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const pad4 = (bytes: number[]) => [...bytes, ...new Array((4 - (bytes.length % 4)) % 4).fill(0)];

interface Dir {
  name: string;
  dirs: Dir[];
  files: string[];
}

/** Una ROM de DS con esos archivos (ruta → contenido) en su sistema de archivos, y lo justo de cabecera. */
export function ndsRom(files: Record<string, Uint8Array>, code = 'IPGS'): Uint8Array {
  const root: Dir = { name: '', dirs: [], files: [] };
  const paths = Object.keys(files);
  for (const path of paths) {
    const parts = path.split('/');
    let dir = root;
    for (const part of parts.slice(0, -1)) {
      let next = dir.dirs.find((d) => d.name === part);
      if (!next) dir.dirs.push((next = { name: part, dirs: [], files: [] }));
      dir = next;
    }
    dir.files.push(parts.at(-1)!);
  }
  // Directorios en anchura: el raíz es el 0xF000. Los archivos se numeran en el orden de sus subtablas.
  const dirs: { dir: Dir; parent: number; path: string }[] = [{ dir: root, parent: 0, path: '' }];
  for (let i = 0; i < dirs.length; i++) for (const d of dirs[i].dir.dirs) dirs.push({ dir: d, parent: 0xf000 + i, path: `${dirs[i].path}${d.name}/` });
  const order: string[] = [];
  const firstFile: number[] = [];
  const subtables: number[][] = dirs.map(({ dir, path }, i) => {
    firstFile[i] = order.length;
    const bytes: number[] = [];
    for (const f of dir.files) {
      bytes.push(f.length, ...ascii(f));
      order.push(`${path}${f}`);
    }
    for (const d of dir.dirs) {
      const id = dirs.findIndex((x) => x.dir === d);
      bytes.push(0x80 | d.name.length, ...ascii(d.name), ...u16(0xf000 + id));
    }
    return [...bytes, 0];
  });
  const mainSize = dirs.length * 8;
  const fnt: number[] = [];
  let at = mainSize;
  dirs.forEach(({ parent }, i) => {
    fnt.push(...u32(at), ...u16(firstFile[i]), ...u16(i === 0 ? dirs.length : parent));
    at += subtables[i].length;
  });
  subtables.forEach((t) => fnt.push(...t));

  const fntOffset = 0x200;
  const fatOffset = fntOffset + pad4(fnt).length;
  let dataAt = fatOffset + order.length * 8;
  const fat: number[] = [];
  const data: number[] = [];
  for (const path of order) {
    const bytes = pad4([...files[path]]);
    fat.push(...u32(dataAt), ...u32(dataAt + files[path].length));
    data.push(...bytes);
    dataAt += bytes.length;
  }
  const header = new Array(0x200).fill(0);
  header.splice(0, 10, ...ascii('POKEMON SS'));
  header.splice(0x0c, 4, ...ascii(code));
  header.splice(0x40, 16, ...u32(fntOffset), ...u32(fnt.length), ...u32(fatOffset), ...u32(fat.length));
  return new Uint8Array([...header, ...pad4(fnt), ...fat, ...data]);
}

/** Un archivo NARC con esos archivos dentro, numerados en orden. */
export function narcFile(files: Uint8Array[]): Uint8Array {
  const entries: number[] = [];
  const data: number[] = [];
  for (const f of files) {
    entries.push(...u32(data.length), ...u32(data.length + f.length));
    data.push(...pad4([...f]));
  }
  const btaf = [...ascii('BTAF'), ...u32(12 + entries.length), ...u16(files.length), 0, 0, ...entries];
  const btnf = [...ascii('BTNF'), ...u32(16), ...u32(4), ...u16(0), ...u16(1)];
  const gmif = [...ascii('GMIF'), ...u32(8 + data.length), ...data];
  const body = [...btaf, ...btnf, ...gmif];
  return new Uint8Array([...ascii('NARC'), 0xfe, 0xff, 0, 1, ...u32(16 + body.length), ...u16(16), ...u16(3), ...body]);
}

/** Un NCGR de 4 bits por píxel con esas baldosas de 8×8 (32 bytes cada una). Sin tamaño, como los iconos. */
export function ncgrFile(tiles: Uint8Array): Uint8Array {
  const section = [
    ...ascii('RAHC'),
    ...u32(0x20 + tiles.length),
    ...u16(0xffff),
    ...u16(0xffff),
    ...u32(3),
    ...u32(0x10),
    ...u32(0),
    ...u32(tiles.length),
    ...u32(0x18),
  ];
  return new Uint8Array([...ascii('RGCN'), 0xff, 0xfe, 0, 1, ...u32(0x10 + section.length + tiles.length), ...u16(0x10), ...u16(1), ...section, ...tiles]);
}

/** Un NCLR con esos colores (BGR555 de la DS). */
export function nclrFile(colors: number[]): Uint8Array {
  const data = colors.flatMap(u16);
  const section = [...ascii('TTLP'), ...u32(0x18 + data.length), ...u32(3), ...u32(0), ...u32(data.length), ...u32(0x10)];
  return new Uint8Array([...ascii('RLCN'), 0xff, 0xfe, 0, 1, ...u32(0x10 + section.length + data.length), ...u16(0x10), ...u16(1), ...section, ...data]);
}

/** Comprime como Nintendo el código de una ROM: de atrás adelante, con 8 bytes al final que dicen los tamaños. */
export function blz(plain: Uint8Array): Uint8Array {
  const r = [...plain].reverse();
  const stream: number[] = [];
  for (let at = 0; at < r.length;) {
    const flagAt = stream.push(0) - 1;
    for (let bit = 7; bit >= 0 && at < r.length; bit--) {
      let best = { length: 0, distance: 0 };
      for (let distance = 3; distance <= Math.min(at, 0x1002); distance++) {
        let length = 0;
        while (length < 18 && at + length < r.length && r[at + length] === r[at + length - distance]) length++;
        if (length > best.length) best = { length, distance };
      }
      if (best.length >= 3) {
        const d = best.distance - 3;
        stream.push(((best.length - 3) << 4) | (d >> 8), d & 0xff);
        stream[flagAt] |= 1 << bit;
        at += best.length;
      } else stream.push(r[at++]);
    }
  }
  const body = stream.reverse();
  const padding = (4 - (body.length % 4)) % 4;
  const total = body.length + padding + 8;
  return Uint8Array.from([...body, ...new Array(padding).fill(0xff), ...u32((((padding + 8) << 24) | total) >>> 0), ...u32(plain.length - total)]);
}

/** Una ROM de DS con esos trozos de código, que el juego carga y descarga mientras funciona. */
export function overlayRom(overlays: { id: number; base: number; file: Uint8Array; compressed?: boolean }[]): Uint8Array {
  const tableAt = 0x200;
  const fatAt = tableAt + overlays.length * 32;
  let dataAt = fatAt + overlays.length * 8;
  const table: number[] = [];
  const fat: number[] = [];
  const data: number[] = [];
  overlays.forEach(({ id, base, file, compressed }, i) => {
    table.push(...u32(id), ...u32(base), ...u32(file.length), ...u32(0), ...u32(0), ...u32(0), ...u32(i), ...u32(compressed ? 0x01000000 | file.length : 0));
    fat.push(...u32(dataAt), ...u32(dataAt + file.length));
    data.push(...file);
    dataAt += file.length;
  });
  const rom = new Uint8Array(dataAt);
  rom.set(u32(fatAt), 0x48);
  rom.set(u32(fat.length), 0x4c);
  rom.set(u32(tableAt), 0x50);
  rom.set(u32(table.length), 0x54);
  rom.set([...table, ...fat, ...data], tableAt);
  return rom;
}

/** Lo que va delante del código principal en `withArm9`, sin comprimir: ahí están sus parámetros (`ModuleParams`). */
export const ARM9_PREFIX = 0x80;
const MODULE_PARAMS = 0x40;

/**
 * Esa ROM con un código principal (ARM9): `ARM9_PREFIX` bytes con sus parámetros y detrás `body`, comprimido o no
 * como lo comprime Nintendo. `params: false`, sin la marca de los parámetros.
 */
export function withArm9(
  rom: Uint8Array,
  body: Uint8Array,
  { load, compressed = false, params = true }: { load: number; compressed?: boolean; params?: boolean },
): Uint8Array {
  const prefix = Uint8Array.from({ length: ARM9_PREFIX }, (_, i) => (i * 3) & 0xff);
  const tail = compressed ? blz(body) : body;
  const end = compressed ? load + ARM9_PREFIX + tail.length : 0;
  if (params) prefix.set([...new Array(20).fill(0), ...u32(end), ...u32(0), ...u32(0xdec00621), ...u32(0x2106c0de)], MODULE_PARAMS);
  const at = rom.length + ((4 - (rom.length % 4)) % 4);
  const out = new Uint8Array(at + ARM9_PREFIX + tail.length);
  out.set(rom);
  out.set(prefix, at);
  out.set(tail, at + ARM9_PREFIX);
  out.set([...u32(at), ...u32(load), ...u32(load), ...u32(ARM9_PREFIX + tail.length)], 0x20);
  return out;
}
