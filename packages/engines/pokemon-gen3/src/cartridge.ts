// Las tablas de la ROM. En la GBA no hay archivos: son datos seguidos, cada versión los tiene en otra dirección, y se llega
// a ellos por los punteros del propio juego. Así vale también una ROM modificada que se haya llevado una a otro sitio.
import type { RomReader } from '@ss-link/core';
import { decodeText3 } from '@ss-link/family-pokemon';
import { cartridge as header } from './game';
import type { GameVersion, Table } from './versions';

/** Donde la consola pone la ROM. */
const BASE = 0x0800_0000;
/** Lo más que ocupa una ROM. */
const ROM_MAX = 0x0200_0000;
const END = 0xff;
/** Lo que no es una letra de un nombre: el cambio de línea, la «er» de «1.er» y los cinco dibujos con los que escribe «POKéBLOCK». */
const GLYPHS: Readonly<Record<number, string>> = { 0xfe: ' ', 0x2c: 'er', 0x55: 'POKéBLOCK', 0x56: '', 0x57: '', 0x58: '', 0x59: '' };
/** Lo que se lee de una vez con `gather`, y lo que se lee de más, para que un dato no quede entre dos trozos. */
const PAGE = 0x2000;
const OVERLAP = 0x800;
/** Más que cualquier texto de los que se leen. */
const TEXT_MAX = 256;

/** Lo que hay en una dirección, hasta `OVERLAP` bytes. Null si aún no se ha leído o si no es de la ROM. */
export type Peek = (address: number, size: number) => DataView | null;

export class Cartridge {
  private readonly known = new Map<string, Promise<unknown>>();

  constructor(
    private readonly rom: RomReader,
    private readonly version: GameVersion,
  ) {}

  /** Lo que haya desde ahí, que al final de la ROM puede ser menos. Rechaza fuera de ella. */
  private async upTo(address: number, size: number): Promise<Uint8Array> {
    const bytes = address >= BASE ? await this.rom.read(address - BASE, size) : null;
    if (!bytes?.length) throw new Error(`Nada en 0x${address.toString(16)}`);
    return bytes;
  }

  /** Rechaza si no está todo. */
  async bytes(address: number, size: number): Promise<DataView> {
    const bytes = await this.upTo(address, size);
    if (bytes.length < size) throw new Error(`Incompleto en 0x${address.toString(16)}`);
    return new DataView(bytes.buffer, bytes.byteOffset, size);
  }

  pointer = async (address: number): Promise<number> => (await this.bytes(address, 4)).getUint32(0, true);

  /** Dónde empieza una tabla: lo dice la cabecera de los datos o, si no está en ella, el código que la usa. */
  table(name: keyof typeof header.tables | Table): Promise<number> {
    return this.pointer(BASE + (name in header.tables ? header.tables[name as keyof typeof header.tables] : this.version.namedAt[name as Table]));
  }

  /** Un texto suelto, en una línea. Null si no termina o está vacío. */
  async text(address: number): Promise<string | null> {
    const bytes = await this.upTo(address, TEXT_MAX);
    return decode(bytes)?.trim() || null;
  }

  /** Una tabla de nombres, cada uno en el byte `at` de su fila. Null si alguno no termina: no es la tabla. */
  async names({
    table,
    count,
    row,
    at = 0,
    width,
  }: {
    table: keyof typeof header.tables | Table;
    count: number;
    row: number;
    at?: number;
    width: number;
  }): Promise<string[] | null> {
    const rows = await this.bytes(await this.table(table), count * row);
    const names = Array.from({ length: count }, (_, i) => decode(new Uint8Array(rows.buffer, rows.byteOffset + i * row + at, width)));
    return names.every((n) => n !== null) ? names : null;
  }

  /**
   * Para seguir muchos punteros. `compute` mira lo que quiera, sin esperas, y se repite, ya con lo que le faltaba, hasta que lo
   * tiene todo. Lectura a lectura, cada una esperaría a que el motor acabe su fotograma.
   */
  async gather<T>(compute: (peek: Peek) => T): Promise<T> {
    const pages = new Map<number, DataView>();
    for (;;) {
      const missing = new Set<number>();
      const value = compute((address, size) => {
        const at = address - BASE;
        if (at < 0 || at >= ROM_MAX || size > OVERLAP) return null;
        const number = Math.floor(at / PAGE);
        const page = pages.get(number);
        if (!page) {
          missing.add(number);
          return null;
        }
        const from = at - number * PAGE;
        return from + size <= page.byteLength ? new DataView(page.buffer, page.byteOffset + from, size) : null;
      });
      if (!missing.size) return value;
      await Promise.all(
        [...missing].map(async (number) => {
          const bytes = await this.rom.read(number * PAGE, PAGE + OVERLAP);
          pages.set(number, new DataView(bytes.buffer, bytes.byteOffset, bytes.length));
        }),
      );
    }
  }

  /** Lee una vez, y comparte la lectura en curso. Nunca rechaza: lo que no se pueda leer es null, y se reintenta. */
  async once<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
    const value = (this.known.get(key) as Promise<T | null> | undefined) ?? load();
    this.known.set(key, value);
    try {
      return await value;
    } catch {
      this.known.delete(key);
      return null;
    }
  }
}

function decode(bytes: Uint8Array): string | null {
  const end = bytes.indexOf(END);
  return end < 0 ? null : Array.from(bytes.subarray(0, end), (b) => GLYPHS[b] ?? decodeText3(Uint8Array.of(b))).join('');
}
