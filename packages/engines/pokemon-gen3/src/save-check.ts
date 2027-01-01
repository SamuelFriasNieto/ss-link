// Reconocer una partida de Esmeralda (ADR 0081). El cartucho lleva dos guardados de 14 sectores, y el juego escribe cada vez
// en el que no es el último. Cada sector acaba en un pie: qué trozo es (u16), la suma de sus datos (u16), una marca y cuántas
// veces se ha guardado (u32). Los trozos van rotando, así que el 0 puede estar en cualquiera.
import type { SaveCheck } from '@ss-link/core';
import { saveFile } from './game';

const { sector, sectors, footer, mark, sizes, key, otherGames } = saveFile;

/** ¿Hay en esa mitad un guardado entero, y es de Esmeralda? */
function slotIsValid(v: DataView, slot: number): boolean {
  const from = slot * sectors * sector;
  if (from + sectors * sector > v.byteLength) return false;
  const count = v.getUint32(from + footer.count, true);
  const seen = new Set<number>();
  for (let at = from; at < from + sectors * sector; at += sector) {
    const id = v.getUint16(at + footer.id, true);
    const size = sizes[id];
    if (size === undefined || v.getUint32(at + footer.mark, true) !== mark || v.getUint32(at + footer.count, true) !== count) return false;
    let sum = 0;
    for (let i = 0; i < size; i += 4) sum = (sum + v.getUint32(at + i, true)) >>> 0;
    if ((((sum >>> 16) + sum) & 0xffff) !== v.getUint16(at + footer.sum, true)) return false;
    // Los demás juegos de la generación dejan a cero lo que no usan, y sus sumas también cuadran.
    if (id === 0 && otherGames.includes(v.getUint32(at + key, true))) return false;
    seen.add(id);
  }
  return seen.size === sectors;
}

export const saveCheck: SaveCheck = {
  accepts(save) {
    const v = new DataView(save.buffer, save.byteOffset, save.byteLength);
    return [0, 1].some((slot) => slotIsValid(v, slot));
  },
};
