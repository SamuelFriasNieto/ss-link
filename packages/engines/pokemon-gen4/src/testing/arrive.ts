// Lleva al jugador a una casilla en un juego donde aún no se puede pedir (`travel`), cambiando una copia de la partida.
import type { Program } from '../game';
import { lastHalf, crc16 } from '../story/cartridge';

/**
 * `flag`: la bandera con la que el juego, al continuar, no te deja donde guardaste sino en la «posición especial»
 * (`FLAG_COMMUNICATION_CLUB_ACCESSIBLE` de pret: la usa tras una sala de conexión). Crea el mapa como al entrar por una
 * puerta y la apaga (`FieldTask_LoadSavedGameMap`). `trainer`: el entrenador que tiene que volver a retarte.
 */
export interface Arrival {
  map: number;
  x: number;
  y: number;
  facing: number;
  flag: number;
  trainer: number;
}

/** Cada posición de la partida: mapa, puerta, x, z y dirección. Van seguidas: la actual, la entrada, la anterior y la especial. */
const LOCATION = { size: 20, special: 3 };
const NO_DOOR = -1;

/** Una copia de `sav` que continúa allí. Solo cambia el último guardado. */
export function arriveAt(sav: Uint8Array, program: Program, to: Arrival): Uint8Array {
  const { halves, cartridgeSize, footer, blockHeader, varsFlags, trainerFlagBase, saveLayout } = program;
  if (!halves || !cartridgeSize || !footer || blockHeader === undefined || !varsFlags || trainerFlagBase === undefined) throw new Error('Faltan los datos de la partida guardada');
  const half = lastHalf(sav, { halves, cartridgeSize, footer });
  if (half === null) throw new Error('No hay ninguna partida guardada que cuadre');
  const out = sav.slice();
  const dv = new DataView(out.buffer);
  const block = half - blockHeader;
  const special = block + saveLayout.location + LOCATION.special * LOCATION.size;
  [to.map, NO_DOOR, to.x, to.y, to.facing].forEach((n, i) => dv.setInt32(special + i * 4, n, true));
  const flags = block + varsFlags.at + varsFlags.vars * 2;
  const beaten = trainerFlagBase + to.trainer;
  out[flags + (to.flag >> 3)] |= 1 << (to.flag & 7);
  out[flags + (beaten >> 3)] &= ~(1 << (beaten & 7));
  const end = half + cartridgeSize - footer.size;
  dv.setUint16(end + footer.crc, crc16(out.subarray(half, end)), true);
  return out;
}
