// La tabla de zonas de la ROM: un registro por mapa, que dice dónde está lo suyo.
import { program } from './game';
import type { RomReader } from '@ss-link/core';
import { type RomStore, romStore } from './rom-files';

const SIZE = 0x30;
const OFF = { matrix: 0x04, scripts: 0x06, encounters: 0x14, events: 0x16, place: 0x1a };

const OUTDOORS_MATRIX = 0;

export interface Zone {
  /** Es de los exteriores que se tocan, donde las coordenadas siguen de una zona a la de al lado: todos van en la misma matriz. */
  outdoors: boolean;
  /** Sus archivos en los paquetes de guiones, de salvajes y de eventos. */
  scripts: number;
  encounters: number;
  events: number;
  /** El número de su nombre en la lista de sitios. */
  place: number;
}

/** Lo de cada mapa, o null si la ROM no tiene la tabla que se espera. Rechaza si falla la lectura. */
export async function openZones(store: RomStore): Promise<((map: number) => Zone | null) | null> {
  const table = await store.file(program.archives.zones, 0);
  if (table?.length !== program.maps * SIZE) return null;
  const view = new DataView(table.buffer, table.byteOffset, table.length);
  return (map) => {
    if (!Number.isInteger(map) || map < 0 || map >= program.maps) return null;
    const u16 = (at: number) => view.getUint16(map * SIZE + at, true);
    return {
      outdoors: u16(OFF.matrix) === OUTDOORS_MATRIX,
      scripts: u16(OFF.scripts),
      encounters: u16(OFF.encounters),
      events: u16(OFF.events),
      place: view.getUint8(map * SIZE + OFF.place),
    };
  };
}

/** Si un mapa es de los exteriores. Mientras se lee la ROM, o si no se puede, de ninguno se dice que lo sea. */
export function outdoorMaps(rom: RomReader): (map: number) => boolean {
  let zones: Awaited<ReturnType<typeof openZones>> = null;
  openZones(romStore(rom)).then(
    (read) => (zones = read),
    () => undefined,
  );
  return (map) => zones?.(map)?.outdoors ?? false;
}
