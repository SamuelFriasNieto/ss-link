// El segundo salvaje de los salvajes en pareja (ADR 0050, decisión de #61): como LinkCable, de la tabla de encuentros del
// mapa que el juego tiene cargada, del grupo del primero y con sus probabilidades. No sigue Sincronía, Gran Encanto, Imán,
// Electricidad Estática ni los sonidos de la radio. La forma de la tabla es de cada juego (`encounters.ts` y
// `sinnoh-table.ts`): aquí llegan ya sus huecos.
import type { Slot } from '../wild/encounters';

const MAX_SPECIES = 493;

export interface Wild {
  species: number;
  level: number;
}

/** Los huecos de los que sale un salvaje al andar. */
export interface WildSlots {
  /** La lista de hierba de ahora y, detrás, las de otras horas. Vacía si no hay. */
  land: Slot[][];
  surf: Slot[];
}

/** El hueco que sale con `roll` (de 0 a 99). */
const slotFor = (slots: readonly Slot[], roll: number): Slot | undefined => {
  let sum = 0;
  return slots.find((s) => roll < (sum += s.chance));
};

/** El segundo salvaje para un primero que ha salido de estos huecos, o null si no está en ellos. `random`, de 0 a 1. */
export function secondWild({ land, surf }: WildSlots, first: Wild, random: () => number): Wild | null {
  const list = [...land, surf].find((slots) => slots.some((s) => s.species === first.species && first.level >= s.min && first.level <= s.max));
  const slot = list && slotFor(list, Math.floor(random() * 100));
  if (!slot || slot.max < slot.min) return null;
  const { species, min, max } = slot;
  const level = min === max ? min : min + Math.floor(random() * (max - min + 1));
  return species > 0 && species <= MAX_SPECIES && level > 0 && level <= 100 ? { species, level } : null;
}
