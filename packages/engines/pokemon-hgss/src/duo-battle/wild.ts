// El segundo salvaje de los salvajes en pareja (ADR 0048, decisión de #61): como LinkCable, de la tabla de encuentros del
// mapa que el juego tiene cargada, del grupo del primero y con sus probabilidades. No sigue Sincronía, Gran Encanto, Imán,
// Electricidad Estática, los enjambres ni los sonidos de la radio. Los nombres son los de github.com/pret/pokeheartgold.

/** `EncounterData`: la tabla de encuentros del mapa, tal como la carga el juego. */
export const ENCOUNTERS = { levels: 0x08, morning: 0x14, day: 0x2c, night: 0x44, surf: 0x64, size: 0xc4 } as const;
/** Lo que sale cada hueco, en centésimas (`EncounterSlot_WildMonSlotRoll_Land` y `…_Surfing`). */
const LAND_RATES = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
const SURF_RATES = [60, 30, 5, 4, 1];
const LAND_SLOTS = LAND_RATES.length;
const MAX_SPECIES = 493;

export interface Wild {
  species: number;
  level: number;
}

/** El hueco que sale con `roll` (de 0 a 99). */
const slotFor = (rates: readonly number[], roll: number): number => {
  let sum = 0;
  return rates.findIndex((r) => roll < (sum += r));
};

/** La lista de andar de esa hora: mañana de 4 a 9, día de 10 a 19 y noche el resto (`GF_RTC_GetTimeOfDay`). */
const listOf = (hour: number): number => (hour >= 4 && hour < 10 ? ENCOUNTERS.morning : hour >= 10 && hour < 20 ? ENCOUNTERS.day : ENCOUNTERS.night);

/**
 * El segundo salvaje para un primero que ha salido de esta tabla, o null si no está en ella. `hour`: la de la consola, que
 * dice qué lista de andar usa el juego; `random`, de 0 a 1.
 */
export function secondWild(table: Uint8Array, first: Wild, hour: number, random: () => number): Wild | null {
  if (table.length < ENCOUNTERS.size) return null;
  const dv = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const species = (at: number, i: number) => dv.getUint16(at + i * 2, true);
  const fits = (at: number) => Array.from({ length: LAND_SLOTS }, (_, i) => i).some((i) => species(at, i) === first.species && table[ENCOUNTERS.levels + i] === first.level);
  const lists = [listOf(hour), ENCOUNTERS.morning, ENCOUNTERS.day, ENCOUNTERS.night];
  const land = lists.find(fits);
  let out: Wild;
  if (land !== undefined) {
    const slot = slotFor(LAND_RATES, Math.floor(random() * 100));
    out = { species: species(land, slot), level: table[ENCOUNTERS.levels + slot] };
  } else {
    const surf = (i: number) => ({ min: table[ENCOUNTERS.surf + i * 4], max: table[ENCOUNTERS.surf + i * 4 + 1], species: dv.getUint16(ENCOUNTERS.surf + i * 4 + 2, true) });
    const surfs = SURF_RATES.map((_, i) => surf(i));
    if (!surfs.some((s) => s.species === first.species && first.level >= s.min && first.level <= s.max)) return null;
    const chosen = surfs[slotFor(SURF_RATES, Math.floor(random() * 100))];
    if (chosen.max < chosen.min) return null;
    out = { species: chosen.species, level: chosen.min + Math.floor(random() * (chosen.max - chosen.min + 1)) };
  }
  return out.species > 0 && out.species <= MAX_SPECIES && out.level > 0 && out.level <= 100 ? out : null;
}
