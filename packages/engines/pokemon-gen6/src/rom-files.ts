// Los archivos de los paquetes de la ROM, y lo que se saca de ellos: cada cosa se lee una vez.
import type { RomReader } from '@ss-link/core';
import { openGarc, romFiles } from '@ss-link/system-3ds';
import type { Archives } from './programs';

export interface RomStore {
  /** Un archivo de un paquete, o null si no lo hay. Rechaza si falla la lectura. */
  file(archive: string, index: number): Promise<Uint8Array | null>;
  /** El último archivo de un paquete: en algunos, los datos de todos los demás juntos. Null y rechaza como `file`. */
  last(archive: string): Promise<Uint8Array | null>;
  /** Un trozo de un archivo suelto, o null si no está entero. Rechaza si falla la lectura. */
  part(path: string, at: number, length: number): Promise<Uint8Array | null>;
  /** Lee una vez, y comparte la lectura en curso. Nunca rechaza: un fallo de lectura es null y se reintenta. */
  once<T>(key: string, load: () => Promise<T | null>): Promise<T | null>;
}

export function romStore(rom: RomReader): RomStore {
  const known = new Map<string, Promise<unknown>>();
  /** Como `once`, pero un fallo de lectura rechaza: quien lo usa por debajo no lo toma por «no está». */
  const remember = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const before = known.get(key);
    if (before) return before as Promise<T>;
    const value = load();
    known.set(key, value);
    value.catch(() => known.delete(key));
    return value;
  };
  const open = async (path: string) => (await remember('archivos', () => romFiles(rom)))?.open(path) ?? null;
  const garcOf = (archive: string) =>
    remember(`paquete ${archive}`, async () => {
      const file = await open(archive);
      return file ? openGarc(file) : null;
    });
  return {
    file: async (archive, index) => (await garcOf(archive))?.file(index) ?? null,
    async last(archive) {
      const garc = await garcOf(archive);
      return garc?.file(garc.count - 1) ?? null;
    },
    part: (path, at, length) =>
      remember(`trozo ${path} ${at}`, async () => {
        const bytes = await (await open(path))?.read(at, length);
        return bytes?.length === length ? bytes : null;
      }),
    once: (key, load) => remember(key, load).catch(() => null),
  };
}

const MOVE_SIZE = 36;

/** Los datos de un movimiento, o null si no lo hay. Todos juntos, delante va dónde empieza cada uno. */
export async function moveData(store: RomStore, { moves }: Archives, id: number): Promise<Uint8Array | null> {
  if (!moves.packed) return store.file(moves.archive, id);
  const all = await store.once('movimientos', () => store.file(moves.archive, 0));
  const view = all && new DataView(all.buffer, all.byteOffset, all.length);
  if (!view || view.byteLength < 4 || id < 0 || id >= view.getUint16(2, true)) return null;
  const at = view.getUint32(4 + id * 4, true);
  return at + MOVE_SIZE <= all.length ? all.subarray(at, at + MOVE_SIZE) : null;
}

/** Lo de cada mapa, leído una vez: undefined mientras se lee, y null si no cuadra. Si la lectura falla, se vuelve a intentar. */
export function perMap<T>(load: (map: number) => Promise<T | null>): (map: number) => T | null | undefined {
  const known = new Map<number, T | null | undefined>();
  return (map) => {
    if (!known.has(map)) {
      known.set(map, undefined);
      load(map).then(
        (value) => known.set(map, value),
        () => known.delete(map),
      );
    }
    return known.get(map);
  };
}
