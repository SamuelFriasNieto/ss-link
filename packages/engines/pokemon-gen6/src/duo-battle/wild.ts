// El segundo salvaje de los salvajes en pareja (ADR 0050): de la tabla del mapa que el juego tiene cargada, del grupo del primero y
// con sus probabilidades. No sigue Sincronía ni las demás habilidades que cambian lo que sale, y no lleva objeto.
import { MAX_SPECIES_GEN6 } from '@ss-link/family-pokemon';
import { groupSlots, type Slot, type WildTable } from '../wild/table';

export interface Wild {
  species: number;
  level: number;
  form: number;
}
/** Desde aquí, la forma no es una: la pone el juego al crearlo, como el dibujo de Scatterbug, que sale del país de la consola. */
const CHOSEN = 30;

/** El segundo para un primero que ha salido de esa tabla, o null si no está en ella. Las hordas no cuentan. `random`, de 0 a 1. */
export function secondWild(layout: WildTable, table: Uint8Array, first: Wild, random: () => number): Wild | null {
  if (table.length < layout.size) return null;
  const isFirst = (s: Slot) => s.species === first.species && first.level >= s.min && first.level <= s.max;
  const group = groupSlots(layout, table).find(({ method, slots }) => method !== 'horde' && slots.some(isFirst));
  if (!group) return null;
  // La de uno que ha hecho el juego vale para otro de su especie; si no, no se sabe cuál le tocaría.
  const known = group.slots.filter((s) => s.form < CHOSEN || s.species === first.species);
  let roll = random() * known.reduce((all, s) => all + s.chance, 0);
  const slot = known.find((s) => (roll -= s.chance) < 0);
  if (!slot || !slot.species || slot.species > MAX_SPECIES_GEN6 || slot.min < 1 || slot.min > slot.max || slot.max > 100) return null;
  const level = slot.min + Math.floor(random() * (slot.max - slot.min + 1));
  return { species: slot.species, level, form: slot.form < CHOSEN ? slot.form : first.form };
}
