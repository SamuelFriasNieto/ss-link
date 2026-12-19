// La mochila de la partida en los salvajes en pareja (ADR 0048): las Balls que el juego del retado ha gastado de la suya
// pero eran del compañero, o que se han devuelto sin lanzarse, y las que el compañero ha lanzado y su juego no ha restado.

/** En el bloque de la partida: la mochila entera (como la copia el juego al combate) y su bolsillo de Balls. */
export const BAG = { at: 0x654, size: 0x798, balls: 0xd14 } as const;
export const BALL_SLOTS = 24;
const MAX_COUNT = 999;
const SLOT = 4;

/**
 * El bolsillo de Balls con `delta` más de `item` (o menos, si es negativo), como lo deja el juego: los huecos seguidos, sin
 * ninguno vacío entre medias. Lo que no cabe o no hay, no cambia nada.
 */
export function addBalls(pocket: Uint8Array, item: number, delta: number): Uint8Array {
  const slots = Array.from({ length: BALL_SLOTS }, (_, i) => {
    const dv = new DataView(pocket.buffer, pocket.byteOffset + i * SLOT, SLOT);
    return { item: dv.getUint16(0, true), count: dv.getUint16(2, true) };
  }).filter((s) => s.item !== 0 && s.count > 0);
  const slot = slots.find((s) => s.item === item);
  if (slot) slot.count = Math.max(0, Math.min(MAX_COUNT, slot.count + delta));
  else if (delta > 0 && slots.length < BALL_SLOTS) slots.push({ item, count: Math.min(MAX_COUNT, delta) });
  const out = new Uint8Array(BALL_SLOTS * SLOT);
  const dv = new DataView(out.buffer);
  slots
    .filter((s) => s.count > 0)
    .forEach((s, i) => {
      dv.setUint16(i * SLOT, s.item, true);
      dv.setUint16(i * SLOT + 2, s.count, true);
    });
  return out;
}
