import { describe, expect, test } from 'vitest';
import { ENCOUNTERS, readEncounters, TABLE } from './encounters';

type Slot = [min: number, max: number, species: number];
/** Una tabla de encuentros del mapa como la carga el juego (`EncounterData` de pret). */
function table({
  rate = 10,
  levels = [2, 2, 3, 3, 2, 3, 2, 3, 2, 3, 2, 3],
  morning = [] as number[],
  day = [] as number[],
  night = [] as number[],
  surf = [] as Slot[],
  rockSmash = [] as Slot[],
  oldRod = [] as Slot[],
  goodRod = [] as Slot[],
  superRod = [] as Slot[],
} = {}): Uint8Array {
  const out = new Uint8Array(ENCOUNTERS.size);
  const dv = new DataView(out.buffer);
  out[0] = rate;
  levels.forEach((l, i) => (out[ENCOUNTERS.levels + i] = l));
  for (const [at, list] of [
    [ENCOUNTERS.morning, morning],
    [ENCOUNTERS.day, day],
    [ENCOUNTERS.night, night],
  ] as const)
    list.forEach((s, i) => dv.setUint16(at + i * 2, s, true));
  for (const [at, slots] of [
    [TABLE.surf, surf],
    [TABLE.rockSmash, rockSmash],
    [TABLE.oldRod, oldRod],
    [TABLE.goodRod, goodRod],
    [TABLE.superRod, superRod],
  ] as const)
    slots.forEach(([min, max, species], i) => {
      out[at + i * 4] = min;
      out[at + i * 4 + 1] = max;
      dv.setUint16(at + i * 4 + 2, species, true);
    });
  return out;
}
const PIDGEY = 16;
const RATTATA = 19;
const SENTRET = 161;
const HOOTHOOT = 163;
const TENTACOOL = 72;
const MAGIKARP = 129;
const GEODUDE = 74;
const twelve = (...species: number[]) => Array.from({ length: 12 }, (_, i) => species[i] ?? species.at(-1)!);
const NOON = 12;

describe('readEncounters', () => {
  test('hierba: cada especie una vez, con sus niveles y la suma de sus huecos, de más a menos probable', () => {
    // Huecos: 20 20 10 10 10 10 5 5 4 4 1 1.
    const all = twelve(PIDGEY, SENTRET, PIDGEY, PIDGEY, PIDGEY, PIDGEY, RATTATA);
    const here = readEncounters(table({ morning: all, day: all, night: all }), NOON);
    expect(here).toEqual({
      period: null,
      groups: [
        {
          method: 'grass',
          mons: [
            { species: PIDGEY, min: 2, max: 3, chance: 60, items: [] },
            { species: SENTRET, min: 2, max: 2, chance: 20, items: [] },
            { species: RATTATA, min: 2, max: 3, chance: 20, items: [] },
          ],
        },
      ],
    });
  });

  test('con listas de mañana, día y noche distintas, la de la hora y la franja', () => {
    const t = table({ morning: twelve(PIDGEY), day: twelve(PIDGEY), night: twelve(HOOTHOOT) });
    expect(readEncounters(t, 6)?.period).toBe('morning');
    expect(readEncounters(t, NOON)?.period).toBe('day');
    expect(readEncounters(t, 22)).toMatchObject({ period: 'night', groups: [{ mons: [{ species: HOOTHOOT }] }] });
    expect(readEncounters(t, 3)?.period).toBe('night');
    expect(readEncounters(t, 4)?.period).toBe('morning');
    expect(readEncounters(t, 10)?.period).toBe('day');
    expect(readEncounters(t, 20)?.period).toBe('night');
  });

  test('sin tasa de hierba no hay hierba, aunque queden especies', () => {
    expect(readEncounters(table({ rate: 0, day: twelve(PIDGEY) }), NOON)).toEqual({ period: null, groups: [] });
  });

  test('agua y roca: Surf, Golpe Roca y las tres cañas, con sus probabilidades y sin huecos vacíos', () => {
    const here = readEncounters(
      table({
        rate: 0,
        surf: [
          [20, 30, TENTACOOL],
          [20, 30, TENTACOOL],
          [25, 35, TENTACOOL],
          [25, 35, TENTACOOL],
          [30, 40, TENTACOOL],
        ],
        rockSmash: [
          [10, 15, GEODUDE],
          [15, 20, GEODUDE],
        ],
        oldRod: [
          [10, 10, MAGIKARP],
          [10, 10, MAGIKARP],
          [10, 10, MAGIKARP],
          [10, 10, MAGIKARP],
          [10, 10, MAGIKARP],
        ],
        goodRod: [
          [20, 20, MAGIKARP],
          [20, 20, MAGIKARP],
          [20, 20, MAGIKARP],
          [20, 20, TENTACOOL],
          [20, 20, TENTACOOL],
        ],
      }),
      NOON,
    );
    expect(here?.groups).toEqual([
      { method: 'surf', mons: [{ species: TENTACOOL, min: 20, max: 40, chance: 100, items: [] }] },
      { method: 'rock-smash', mons: [{ species: GEODUDE, min: 10, max: 20, chance: 100, items: [] }] },
      { method: 'old-rod', mons: [{ species: MAGIKARP, min: 10, max: 10, chance: 100, items: [] }] },
      // 40 30 15 | 10 5
      {
        method: 'good-rod',
        mons: [
          { species: MAGIKARP, min: 20, max: 20, chance: 85, items: [] },
          { species: TENTACOOL, min: 20, max: 20, chance: 15, items: [] },
        ],
      },
    ]);
  });

  test('un mapa sin salvajes: sin grupos', () => {
    expect(readEncounters(table({ rate: 0 }), NOON)).toEqual({ period: null, groups: [] });
  });

  test('lo que no cuadra no se enseña: una tabla corta, o especies o niveles imposibles', () => {
    expect(readEncounters(new Uint8Array(10), NOON)).toBeNull();
    expect(readEncounters(table({ day: twelve(600) }), NOON)).toBeNull();
    expect(readEncounters(table({ day: twelve(PIDGEY), levels: twelve(0) }), NOON)).toBeNull();
    expect(readEncounters(table({ rate: 0, surf: [[30, 20, TENTACOOL]] }), NOON)).toBeNull();
  });
});
