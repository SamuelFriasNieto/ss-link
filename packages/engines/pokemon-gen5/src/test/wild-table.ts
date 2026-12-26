// Una tabla de salvajes de mentira, con la forma de las del juego: cada método, los primeros huecos que se digan.
import { METHODS, TABLE } from '../wild/table';

export type FakeSlot = [species: number, min: number, max: number, form?: number];

export function wildTable(groups: Record<string, FakeSlot[]>): Uint8Array {
  const table = new Uint8Array(TABLE.size);
  const view = new DataView(table.buffer);
  let at = TABLE.slots;
  for (const [i, [method, chances]] of METHODS.entries()) {
    const slots = groups[method ?? ''];
    if (slots) table[i] = 10;
    slots?.forEach(([species, min, max, form = 0], n) => {
      view.setUint16(at + n * 4, species | (form << 11), true);
      table.set([min, max], at + n * 4 + 2);
    });
    at += chances.length * 4;
  }
  return table;
}
