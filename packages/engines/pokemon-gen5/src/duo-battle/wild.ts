// El segundo salvaje de los salvajes en pareja (ADR 0050): de la tabla de la zona que el juego tiene cargada, del grupo del
// primero y con sus probabilidades. No sigue Sincronía ni las demás habilidades que cambian lo que sale, y no lleva objeto.
import { isSpecies } from '../species';
import { METHODS, readSlot, TABLE } from '../wild/table';

export interface Wild {
  species: number;
  level: number;
}

/** El segundo para un primero que ha salido de esa tabla, o null si no está en ella. `random`, de 0 a 1. */
export function secondWild(table: Uint8Array, first: Wild, random: () => number): (Wild & { form: number }) | null {
  const view = new DataView(table.buffer, table.byteOffset, table.byteLength);
  let from = TABLE.slots;
  for (const [, chances] of METHODS) {
    const slots = chances.map((chance, i) => ({ chance, ...readSlot(view, from + i * 4) }));
    from += chances.length * 4;
    if (!slots.some((s) => s.species === first.species && first.level >= s.min && first.level <= s.max)) continue;
    let roll = Math.floor(random() * 100);
    const slot = slots.find((s) => (roll -= s.chance) < 0);
    if (!slot || !isSpecies(slot.species) || slot.min < 1 || slot.max > 100 || slot.min > slot.max) return null;
    return { species: slot.species, level: slot.min + Math.floor(random() * (slot.max - slot.min + 1)), form: slot.form };
  }
  return null;
}
