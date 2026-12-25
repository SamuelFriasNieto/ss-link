// Los archivos de los paquetes de la ROM, y lo que se saca de ellos: cada cosa se lee una vez.
import type { RomReader } from '@ss-link/core';
import { decodeMessages5 } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import { program } from './game';

export interface RomStore {
  /** Un archivo de un paquete, o null si no lo hay. Rechaza si falla la lectura. */
  file(archive: string, index: number): Promise<Uint8Array | null>;
  /** Lee una vez, y comparte la lectura en curso. Nunca rechaza: un fallo de lectura es null y se reintenta. */
  once<T>(key: string, load: () => Promise<T | null>): Promise<T | null>;
  /**
   * Una lista de textos. Otro idioma podría llevarla en otro archivo: con otro número de textos, no es la que se busca. No
   * lo descarta todo: las descripciones tienen los mismos que los nombres.
   */
  texts(name: keyof typeof program.texts): Promise<string[] | null>;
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
  const store: RomStore = {
    async file(archive, index) {
      const narc = await remember(`paquete ${archive}`, async () => {
        const file = (await remember('archivos', () => romFiles(rom))).open(archive);
        return file && openNarc(file);
      });
      return narc?.file(index) ?? null;
    },
    once: (key, load) => remember(key, load).catch(() => null),
    texts: (name) =>
      store.once(`textos ${name}`, async () => {
        const { file, count } = program.texts[name];
        const bytes = await store.file(program.archives.messages, file);
        const texts = bytes && decodeMessages5(bytes);
        return texts?.length === count ? texts : null;
      }),
  };
  return store;
}

/**
 * Lo de cada mapa, leído la primera vez que se pide: `undefined` mientras tanto, null si no se puede leer. Un fallo de
 * lectura no dice que no lo haya: se vuelve a pedir.
 */
export function perMap<T>(load: (map: number) => Promise<T | null>): (map: number) => T | null | undefined {
  const known = new Map<number, T | null | undefined>();
  return (map) => {
    if (!known.has(map)) {
      known.set(map, undefined);
      load(map).then((value) => known.set(map, value), () => known.delete(map));
    }
    return known.get(map);
  };
}
