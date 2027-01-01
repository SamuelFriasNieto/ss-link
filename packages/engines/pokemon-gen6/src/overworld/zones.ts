// En qué exteriores está cada mapa, según la tabla de la ROM. Kalos está hecho de varios trozos: las coordenadas siguen de
// una zona a otra del mismo, y se repiten entre dos distintos.
import type { RomReader } from '@ss-link/core';
import type { Archives } from '../programs';
import { romStore } from '../rom-files';

/** El número de los exteriores de un mapa; null si no está al aire libre o no es un mapa. */
export type Areas = (map: number) => number | null;

/** Null si no se puede leer la ROM o no tiene la tabla que se espera. */
export async function readZones(rom: RomReader, archives: Archives): Promise<Areas | null> {
  const { archive, table, count, size, matrix, sky, skyFlag } = archives.maps;
  const bytes = await romStore(rom)
    .file(archive, table)
    .catch(() => null);
  if (bytes?.length !== count * size) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  return (map) => {
    // Las casetas de paso comparten trozo con otras que están lejos: no están al aire libre, y ahí cada una es la suya.
    if (!Number.isInteger(map) || map < 0 || map >= count || !(view.getUint16(map * size + sky, true) & skyFlag)) return null;
    return view.getUint16(map * size + matrix, true);
  };
}
