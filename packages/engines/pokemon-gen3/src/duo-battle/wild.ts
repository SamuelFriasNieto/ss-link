// El segundo de los salvajes en pareja (ADR 0050): de la tabla del mapa, de la hierba o del agua según de dónde haya salido el primero,
// y con las probabilidades del juego. No sigue Sincronía ni las demás habilidades que cambian lo que sale, y no lleva objeto.
import { cartridge } from '../game';
import { type Game, u32, view } from '../readers';

/** Con el número de la especie en el juego, no el nacional. */
export interface Wild {
  species: number;
  level: number;
}
export interface WildSlot {
  species: number;
  min: number;
  max: number;
  chance: number;
}
const { row, lists } = cartridge.wild;
/** Al andar solo salen los de la hierba (y las cuevas) y los del agua. */
const WALKING = [0, 1];
const SLOT = 4;
/** Más filas que mapas hay en la tabla. */
const MOST = 1024;
const NO_MAP = 0xff;

/** Las listas de ese mapa, tal como están en la ROM. La Cueva Cambiante tiene varias. */
export function wildSlots(game: Game, map: number): WildSlot[][] {
  const table = u32(game, 0x0800_0000 + game.version.namedAt.wild);
  const found: WildSlot[][] = [];
  for (let i = 0; i < MOST; i++) {
    const here = view(game, table + i * row, row)?.raw;
    if (!here || here[0] === NO_MAP) break;
    if (((here[0] << 8) | here[1]) !== map) continue;
    const pointers = new DataView(here.buffer, here.byteOffset, here.byteLength);
    for (const list of WALKING) {
      const chances = lists[list].flatMap(([, each]) => [...each]);
      const info = pointers.getUint32(4 + list * 4, true);
      const raw = info ? view(game, u32(game, info + 4), chances.length * SLOT)?.raw : null;
      if (!raw) continue;
      found.push(
        chances.map((chance, k) => {
          const [a, b, low, high] = raw.subarray(k * SLOT, (k + 1) * SLOT);
          // En algunos huecos del juego el menor y el mayor están al revés.
          return { species: low | (high << 8), min: Math.min(a, b), max: Math.max(a, b), chance };
        }),
      );
    }
  }
  return found;
}

/** El segundo para un primero que ha salido de una de esas listas, o null si no está en ninguna: el de un brote, el errante… `random`, de 0 a 1. */
export function secondWild(slots: readonly WildSlot[][], first: Wild, random: () => number): Wild | null {
  const list = slots.find((all) => all.some((s) => s.species === first.species && first.level >= s.min && first.level <= s.max));
  if (!list) return null;
  let roll = random() * list.reduce((all, s) => all + s.chance, 0);
  const slot = list.find((s) => (roll -= s.chance) < 0) ?? list[0];
  return { species: slot.species, level: slot.min + Math.floor(random() * (slot.max - slot.min + 1)) };
}
