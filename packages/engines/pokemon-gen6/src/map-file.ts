// El archivo de cada mapa de la ROM (`a/0/1/2`): sus apartados y los personajes que hay en él.
import { lz11 } from '@ss-link/system-3ds';

const MAGIC = 0x4f5a;
/** Dónde dice la cabecera que empieza cada apartado; el último acaba donde el archivo. */
const SECTIONS = { events: 0x08, scripts: 0x0c, wild: 0x10, end: 0x14 } as const;
/** Lo que hay en el mapa: cuántos de cada clase, y uno detrás de otro. Delante de los personajes van los carteles. */
const EVENTS = { signs: 4, characters: 5, start: 12, signSize: 0x14 } as const;
const SIGN = { script: 0x00, x: 0x08, y: 0x0a } as const;
/** `flag`: la marca que lo esconde. `param` es de cada clase de personaje; en las emboscadas, el número de su lista. `sight`: lo lejos que ve al jugador, en casillas. */
const CHARACTER = { size: 0x30, id: 0x00, model: 0x02, movement: 0x06, flag: 0x08, script: 0x0a, sight: 0x10, param: 0x12, x: 0x28, y: 0x2a } as const;

/** El trozo de los salvajes en un archivo que el juego tiene cargado: con sus `header` primeros bytes, dónde empieza y cuánto mide, o null si no es uno. */
export const wildPart = {
  header: SECTIONS.end + 4,
  of(head: Uint8Array): { from: number; length: number } | null {
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const [from, end] = [SECTIONS.wild, SECTIONS.end].map((at) => view.getUint32(at, true));
    return view.getUint16(0, true) === MAGIC && from <= end ? { from, length: end - from } : null;
  },
};

export interface MapFile {
  events: Uint8Array;
  scripts: Uint8Array;
  /** Vacío si el mapa no tiene salvajes. */
  wild: Uint8Array;
}

/** Descomprime el archivo de un mapa, o null si no cuadra. */
export function openMapFile(packed: Uint8Array): MapFile | null {
  const file = lz11(packed);
  if (!file || file.length < SECTIONS.end + 4) return null;
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const [events, scripts, wild, end] = Object.values(SECTIONS).map((at) => view.getUint32(at, true));
  if (view.getUint16(0, true) !== MAGIC || events > scripts || scripts > wild || wild > end || end > file.length) return null;
  return { events: file.subarray(events, scripts), scripts: file.subarray(scripts, wild), wild: file.subarray(wild, end) };
}

/** Su casilla; null en los que van sobre raíles, como en las calles de Luminalia, que llevan ahí otra cosa. */
interface Tile {
  x: number | null;
  y: number | null;
}
/** Más de lo que mide ningún mapa. */
const FAR = 1024;
const tile = (x: number, y: number): Tile => (x < FAR && y < FAR ? { x, y } : { x: null, y: null });

export interface MapCharacter extends Tile {
  id: number;
  sight: number;
  model: number;
  movement: number;
  flag: number;
  script: number;
  param: number;
}

export interface MapSign extends Tile {
  script: number;
}

/** Lo que hay de una clase, uno a uno, o null si no cabe. */
function each<T>(events: Uint8Array, from: number, count: number, size: number, parse: (u16: (field: number) => number) => T): T[] | null {
  if (from + count * size > events.length) return null;
  const view = new DataView(events.buffer, events.byteOffset, events.byteLength);
  return Array.from({ length: count }, (_, i) => parse((field) => view.getUint16(from + i * size + field, true)));
}

/** Los carteles y lo demás que se mira, o null si no cuadran. */
export function mapSigns({ events }: MapFile): MapSign[] | null {
  if (events.length < EVENTS.start) return null;
  return each(events, EVENTS.start, events[EVENTS.signs], EVENTS.signSize, (u16) => ({ script: u16(SIGN.script), ...tile(u16(SIGN.x), u16(SIGN.y)) }));
}

/** Los personajes de un mapa, o null si no cuadran. */
export function mapCharacters({ events }: MapFile): MapCharacter[] | null {
  if (events.length < EVENTS.start) return null;
  return each(events, EVENTS.start + events[EVENTS.signs] * EVENTS.signSize, events[EVENTS.characters], CHARACTER.size, (u16) => ({
    id: u16(CHARACTER.id),
    sight: u16(CHARACTER.sight),
    model: u16(CHARACTER.model),
    movement: u16(CHARACTER.movement),
    flag: u16(CHARACTER.flag),
    script: u16(CHARACTER.script),
    param: u16(CHARACTER.param),
    ...tile(u16(CHARACTER.x), u16(CHARACTER.y)),
  }));
}
