// Una partida de X e Y de mentira: relleno, con el sitio del jugador, los personajes del mapa y la tabla de sus sumas.
import { crc16 } from '@ss-link/family-pokemon';

export const SAVE_SIZE = 0x65600;
/** El bloque con el sitio del jugador. */
export const PLACE = 0x1400;
const TABLE = SAVE_SIZE - 0x200 + 0x10;
const BLOCKS = [
  { id: 4, at: PLACE, size: 0x150 },
  { id: 10, at: 0x2000, size: 0x2100 },
];

/** Vuelve a hacer las sumas de los dos bloques. */
export function seal(save: Uint8Array): void {
  const v = new DataView(save.buffer);
  save.set(
    [...'FEEB'].map((c) => c.charCodeAt(0)),
    TABLE,
  );
  for (const { id, at, size } of BLOCKS) {
    const entry = TABLE + 4 + id * 8;
    v.setUint32(entry, size, true);
    v.setUint16(entry + 4, id, true);
    v.setUint16(entry + 6, crc16(save.subarray(at, at + size)), true);
  }
}

/** Guardada en ese mapa, sobre raíles, como en las calles de Luminalia. */
export function putPlace(save: Uint8Array, map: number): void {
  const v = new DataView(save.buffer);
  for (const [mapAt, rails] of [
    [0x02, 0x0c],
    [0xf4, 0x100],
  ]) {
    v.setUint16(PLACE + mapAt, map, true);
    v.setUint32(PLACE + rails, 1, true);
  }
  seal(save);
}

export function fakeSave(map: number): Uint8Array {
  const save = Uint8Array.from({ length: SAVE_SIZE }, (_, i) => (i * 31 + 7) & 0xff);
  putPlace(save, map);
  return save;
}
