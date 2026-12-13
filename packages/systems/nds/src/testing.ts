// Para los tests de quien lee archivos de una ROM de DS: construye ROMs, NARC, NCGR y NCLR de mentira. No es parte
// de la API de la app.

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
  for (let i = 0; i < dirs.length; i++)
    for (const d of dirs[i].dir.dirs) dirs.push({ dir: d, parent: 0xf000 + i, path: `${dirs[i].path}${d.name}/` });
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

/** Un NCGR de 4 bits por píxel, en orden de filas (no en baldosas), de `width`×`height` píxeles. */
export function ncgrFile(width: number, height: number, pixels: Uint8Array): Uint8Array {
  const section = [...ascii('RAHC'), ...u32(0x20 + pixels.length), ...u16(height / 8), ...u16(width / 8), ...u32(3), ...u32(0), ...u32(1), ...u32(pixels.length), ...u32(0x18)];
  return new Uint8Array([...ascii('RGCN'), 0xff, 0xfe, 0, 1, ...u32(0x10 + section.length + pixels.length), ...u16(0x10), ...u16(1), ...section, ...pixels]);
}

/** Un NCLR con esos colores (BGR555 de la DS). */
export function nclrFile(colors: number[]): Uint8Array {
  const data = colors.flatMap(u16);
  const section = [...ascii('TTLP'), ...u32(0x18 + data.length), ...u32(3), ...u32(0), ...u32(data.length), ...u32(0x10)];
  return new Uint8Array([...ascii('RLCN'), 0xff, 0xfe, 0, 1, ...u32(0x10 + section.length + data.length), ...u16(0x10), ...u16(1), ...section, ...data]);
}
