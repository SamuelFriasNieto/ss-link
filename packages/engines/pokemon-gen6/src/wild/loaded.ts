// La tabla de salvajes del mapa en marcha, tal como la tiene cargada el juego: de ella saca los encuentros.
import { wildPart } from '../map-file';
import { bytes, follow, type Game, loadedMap, started } from '../readers';
import { TABLES } from './table';

/** De qué mapa es y dónde está, o `table` a null si ese mapa no tiene. Null sin una zona cargada. */
export function loadedTable(game: Game): { map: number; table: number | null } | null {
  const { program, programId } = game.version;
  const [at, map] = [started(game), loadedMap(game)];
  const zone = typeof at === 'number' ? follow(game, at + program.zone.at) : null;
  if (zone === null || map === null) return null;
  const file = follow(game, zone + program.zone.file);
  const head = file && bytes(game, file, wildPart.header);
  const part = head ? wildPart.of(head) : null;
  return { map, table: file && part?.length === TABLES[programId].size ? file + part.from : null };
}
