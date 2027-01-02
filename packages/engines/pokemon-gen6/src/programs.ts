// Los dos programas del motor: X e Y, y Rubí Omega y Zafiro Alfa. El código es uno, y lo que cambia de uno a otro son estos datos.
import type { PartyMon } from '@ss-link/family-pokemon';
import * as xy from './game';
import xyIcons from './icons.json';
import orasIcons from './icons-oras.json';
import * as oras from './oras';

/** Los mismos datos, con cualquier número en vez de ese. */
type Loose<T> = T extends number ? number : T extends string | null | undefined ? T : { readonly [K in keyof T]: Loose<T[K]> };
type Xy = Loose<typeof xy.program>;

/** Cómo son por dentro los objetos de un programa. */
export interface Program extends Omit<Xy, 'dress' | 'dex' | 'grace'> {
  /** Null si los personajes no se visten. */
  dress: Xy['dress'] | null;
  /** `foreign`, null si no hay una lista aparte de los traídos de generaciones anteriores. */
  dex: Omit<Xy['dex'], 'foreign'> & { foreign: number | null };
  /**
   * En el juego en marcha, el puntero a la cuenta de los encuentros al andar, o null si se apagan en la tabla del mapa: los pasos
   * que se llevan, 32 bits; los que faltan para que suba la probabilidad, y las marcas. Con `waits`, los primeros no cuentan.
   */
  grace: { at: number; size: number; flags: number; waits: number } | null;
}
type XyArchives = Loose<typeof xy.archives>;
type Paths = { [K in 'personal' | 'learnsets' | 'evolutions']: string };
export interface Archives extends Omit<XyArchives, keyof Paths | 'moves' | 'trainers' | 'maps' | 'icons'>, Paths {
  /** `packed`: todos los movimientos van en el primer archivo. */
  moves: { archive: string; packed: boolean };
  trainers: { data: string; teams: string; count: number; wide: boolean };
  maps: Omit<XyArchives['maps'], 'archive'> & { archive: string };
  icons: { archive: string; egg: number };
}
export type SaveFile = Loose<typeof xy.saveFile>;
export type MapItemsData = Loose<typeof xy.mapItems>;
export interface Icons {
  normal: number[];
  forms: Partial<Record<number, number[]>>;
  female: Partial<Record<number, number>>;
}

export interface ProgramData {
  programId: 'xy' | 'oras';
  program: Program;
  archives: Archives;
  saveFile: SaveFile;
  mapItems: MapItemsData;
  icons: Icons;
}

const PROGRAMS: Record<ProgramData['programId'], ProgramData> = {
  xy: { programId: 'xy', program: xy.program, archives: xy.archives, saveFile: xy.saveFile, mapItems: xy.mapItems, icons: xyIcons },
  oras: { programId: 'oras', program: oras.program, archives: oras.archives, saveFile: oras.saveFile, mapItems: oras.mapItems, icons: orasIcons },
};
const OF_GAME: Record<string, ProgramData['programId']> = { x: 'xy', y: 'xy', 'omega-ruby': 'oras', 'alpha-sapphire': 'oras' };

/** El programa de un juego del motor (`games`). */
export function programOf(gameId: string): ProgramData {
  const id = OF_GAME[gameId];
  if (!id) throw new Error(`Datos del juego: no se sabe de qué programa es ${gameId}`);
  return PROGRAMS[id];
}

/** Si el juego conoce su objeto, su habilidad y sus movimientos: los topes de la red son los del programa que más tiene. */
export const knownTo = ({ texts }: Archives, mon: PartyMon): boolean =>
  mon.item < texts.item.count && mon.ability < texts.ability.count && mon.moves.every(({ id }) => id < texts.move.count);
