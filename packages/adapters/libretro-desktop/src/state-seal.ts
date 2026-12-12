// Sello de los estados (ADR 0024): melonDS DS no comprueba el contenido de un estado. Con uno dañado del tamaño correcto
// lo acepta o se queda colgado dentro de retro_unserialize, así que se comprueba antes de dárselo.
import { crc32 } from 'node:zlib';

const SEAL = 4;

/** Los datos con su suma CRC-32 al final (el byte menos significativo primero). */
export function seal(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + SEAL);
  out.set(data);
  new DataView(out.buffer).setUint32(data.length, crc32(data), true);
  return out;
}

/** Los datos sellados, o null si están dañados o cortados. */
export function unseal(sealed: Uint8Array): Uint8Array | null {
  if (sealed.length <= SEAL) return null;
  const data = sealed.subarray(0, sealed.length - SEAL);
  const sum = new DataView(sealed.buffer, sealed.byteOffset + data.length, SEAL).getUint32(0, true);
  return crc32(data) === sum ? data : null;
}
