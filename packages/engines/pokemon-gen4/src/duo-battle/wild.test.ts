import { describe, expect, test } from 'vitest';
import { ENCOUNTERS, johtoSlots } from '../wild/encounters';
import { secondWild as second, type Wild } from './wild';

/** Una tabla de encuentros del mapa como la carga el juego (`EncounterData`): andar (mañana, día, noche) y Surf. */
function table({
  levels = [3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8],
  morning = [] as number[],
  day = [] as number[],
  night = [] as number[],
  surf = [] as [number, number, number][],
} = {}): Uint8Array {
  const out = new Uint8Array(ENCOUNTERS.size);
  const dv = new DataView(out.buffer);
  levels.forEach((l, i) => (out[ENCOUNTERS.levels + i] = l));
  for (const [at, list] of [
    [ENCOUNTERS.morning, morning],
    [ENCOUNTERS.day, day],
    [ENCOUNTERS.night, night],
  ] as const)
    list.forEach((s, i) => dv.setUint16(at + i * 2, s, true));
  surf.forEach(([min, max, species], i) => {
    out[ENCOUNTERS.surf + i * 4] = min;
    out[ENCOUNTERS.surf + i * 4 + 1] = max;
    dv.setUint16(ENCOUNTERS.surf + i * 4 + 2, species, true);
  });
  return out;
}
const secondWild = (t: Uint8Array, first: Wild, hour: number, random: () => number) => second(johtoSlots(t, hour)!, first, random);
const RATTATA = 19;
const PIDGEY = 16;
const SENTRET = 161;
const twelve = (...species: number[]) => Array.from({ length: 12 }, (_, i) => species[i] ?? species.at(-1)!);
const DAY_HOUR = 12;

describe('andando', () => {
  test('sale de la lista del primero, según las probabilidades del juego, con el nivel de su hueco', () => {
    const t = table({ day: twelve(RATTATA, PIDGEY, SENTRET) });
    // El primer hueco tiene un 20 %; el segundo, otro 20 %; el resto, el último.
    expect(secondWild(t, { species: RATTATA, level: 3 }, DAY_HOUR, () => 0)).toEqual({ species: RATTATA, level: 3 });
    expect(secondWild(t, { species: RATTATA, level: 3 }, DAY_HOUR, () => 0.25)).toEqual({ species: PIDGEY, level: 3 });
    expect(secondWild(t, { species: RATTATA, level: 3 }, DAY_HOUR, () => 0.999)).toEqual({ species: SENTRET, level: 8 });
  });

  test('con listas distintas de mañana, día y noche, la de esa hora si el primero está en ella', () => {
    const t = table({ morning: twelve(PIDGEY), day: twelve(PIDGEY), night: twelve(RATTATA) });
    expect(secondWild(t, { species: PIDGEY, level: 3 }, 6, () => 0)?.species).toBe(PIDGEY);
    // De noche no hay Pidgey: si el primero lo es, sale de una lista que sí lo tiene.
    expect(secondWild(t, { species: PIDGEY, level: 3 }, 22, () => 0)?.species).toBe(PIDGEY);
    expect(secondWild(t, { species: RATTATA, level: 3 }, 22, () => 0)?.species).toBe(RATTATA);
  });
});

test('haciendo Surf: de la lista de Surf, con un nivel de su intervalo', () => {
  const t = table({
    day: twelve(RATTATA),
    surf: [
      [10, 20, 60],
      [15, 15, 72],
      [15, 15, 72],
      [15, 15, 72],
      [15, 15, 72],
    ],
  });
  expect(secondWild(t, { species: 72, level: 15 }, DAY_HOUR, () => 0)).toEqual({ species: 60, level: 10 });
  expect(secondWild(t, { species: 72, level: 15 }, DAY_HOUR, () => 0.59)).toEqual({ species: 60, level: 16 });
});

test('si el primero no está en la tabla, no hay segundo', () => {
  expect(secondWild(table({ day: twelve(RATTATA) }), { species: PIDGEY, level: 3 }, DAY_HOUR, () => 0)).toBeNull();
  expect(secondWild(table({ day: twelve(RATTATA) }), { species: RATTATA, level: 50 }, DAY_HOUR, () => 0)).toBeNull();
});

test('una tabla que no cuadra (especies imposibles) no da nada', () => {
  expect(secondWild(table({ day: [RATTATA, 0xffff, ...twelve(RATTATA)].slice(0, 12) }), { species: RATTATA, level: 3 }, DAY_HOUR, () => 0.25)).toBeNull();
});
