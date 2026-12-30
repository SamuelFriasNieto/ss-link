import { describe, expect, test } from 'vitest';
import { secondWild } from '../duo-battle/wild';
import { NOTHING_SPECIAL, readSinnohEncounters, SINNOH, sinnohSlots } from './sinnoh-table';

type Water = [max: number, min: number, species: number];
const STARLY = 396;
const BIDOOF = 399;
const KRICKETOT = 401;
const SHINX = 403;
const ZUBAT = 41;
const ABRA = 63;
const CUBONE = 104;
const PSYDUCK = 54;
const GOLDUCK = 55;
const MAGIKARP = 129;
const GOLDEEN = 118;

/** La tabla de la Ruta 203 como la carga el juego (`WildEncounters` de pret); cada prueba cambia lo suyo. */
function table({
  rate = 30,
  levels = [4, 4, 5, 4, 5, 4, 5, 5, 6, 6, 7, 7],
  land = [STARLY, SHINX, STARLY, KRICKETOT, BIDOOF, ABRA, ABRA, SHINX, STARLY, BIDOOF, STARLY, BIDOOF],
  swarm = [CUBONE, CUBONE],
  day = [STARLY, BIDOOF],
  night = [KRICKETOT, ZUBAT],
  radar = [BIDOOF, ABRA, STARLY, BIDOOF],
  surf = null as Water[] | null,
  surfRate = 10,
  oldRod = null as Water[] | null,
  goodRod = null as Water[] | null,
  superRod = null as Water[] | null,
} = {}): Uint8Array {
  const out = new Uint8Array(SINNOH.size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, rate, true);
  land.forEach((s, i) => {
    out[4 + i * 8] = levels[i];
    dv.setUint32(8 + i * 8, s, true);
  });
  for (const [at, list] of [
    [0x64, swarm],
    [0x6c, day],
    [0x74, night],
    [0x7c, radar],
  ] as const)
    list.forEach((s, i) => dv.setUint32(at + i * 4, s, true));
  for (const [at, slots, r] of [
    [0xcc, surf, surfRate],
    [0x124, oldRod, 25],
    [0x150, goodRod, 50],
    [0x17c, superRod, 75],
  ] as const) {
    if (!slots) continue;
    dv.setUint32(at, r, true);
    slots.forEach(([max, min, species], i) => {
      out[at + 4 + i * 8] = max;
      out[at + 5 + i * 8] = min;
      dv.setUint32(at + 8 + i * 8, species, true);
    });
  }
  return out;
}
const MORNING = 6;
const NOON = 12;
const NIGHT = 22;
const read = (t: Uint8Array, hour = NOON, special = NOTHING_SPECIAL) => readSinnohEncounters(t, hour, special);
const grass = (t: Uint8Array, hour?: number, special?: typeof NOTHING_SPECIAL) => {
  const g = read(t, hour, special)?.groups.find((x) => x.method === 'grass' && !x.variant);
  return Object.fromEntries((g?.mons ?? []).map((m) => [m.species, m.chance]));
};
const variant = (t: Uint8Array, name: string, special?: typeof NOTHING_SPECIAL) => read(t, NOON, special)?.groups.find((x) => x.variant === name);

describe('readSinnohEncounters', () => {
  test('de día y de noche solo cambian los huecos 2 y 3; la lista de base es la de la mañana', () => {
    const t = table();
    // Huecos: 20 20 10 10 10 10 5 5 4 4 1 1.
    expect(grass(t, MORNING)).toEqual({ [STARLY]: 35, [SHINX]: 25, [KRICKETOT]: 10, [BIDOOF]: 15, [ABRA]: 15 });
    expect(grass(t, NOON)).toEqual({ [STARLY]: 35, [SHINX]: 25, [BIDOOF]: 25, [ABRA]: 15 });
    expect(grass(t, NIGHT)).toEqual({ [STARLY]: 25, [SHINX]: 25, [KRICKETOT]: 10, [ZUBAT]: 10, [BIDOOF]: 15, [ABRA]: 15 });
    expect([MORNING, NOON, NIGHT].map((h) => read(t, h)?.period)).toEqual(['morning', 'day', 'night']);
  });

  test('sin franja si la hora no cambia nada', () => {
    expect(read(table({ day: [STARLY, KRICKETOT], night: [STARLY, KRICKETOT] }))?.period).toBeNull();
  });

  test('el enjambre: solo sus huecos; si es hoy, también está en lo que sale ahora', () => {
    const t = table();
    expect(variant(t, 'swarm')).toEqual({
      method: 'grass',
      variant: 'swarm',
      active: false,
      mons: [{ species: CUBONE, min: 4, max: 4, chance: 40, items: [] }],
    });
    expect(grass(t)[CUBONE]).toBeUndefined();
    const today = { swarm: true, daily: null };
    expect(variant(t, 'swarm', today)?.active).toBe(true);
    expect(grass(t, NOON, today)).toEqual({ [CUBONE]: 40, [STARLY]: 15, [BIDOOF]: 25, [ABRA]: 15, [SHINX]: 5 });
  });

  test('el Pokéradar: los huecos 4, 5, 10 y 11, y solo los que cambian de especie', () => {
    const t = table({ radar: [CUBONE, ABRA, ZUBAT, BIDOOF] });
    expect(variant(t, 'poke-radar')).toEqual({
      method: 'grass',
      variant: 'poke-radar',
      mons: [
        { species: CUBONE, min: 5, max: 5, chance: 10, items: [] },
        { species: ZUBAT, min: 7, max: 7, chance: 1, items: [] },
      ],
    });
    expect(grass(t)[CUBONE]).toBeUndefined();
  });

  test('lo que no cambia nada no sale', () => {
    const t = table({ swarm: [STARLY, SHINX] });
    expect(read(t)?.groups.map((g) => g.variant)).toEqual([undefined]);
  });

  test('los Pokémon del día: los huecos 6 y 7, ya contados en lo que sale ahora; puede haber solo uno', () => {
    const t = table({ swarm: [STARLY, SHINX] });
    expect(variant(t, 'daily', { swarm: false, daily: [133, 440] })).toEqual({
      method: 'grass',
      variant: 'daily',
      active: true,
      mons: [
        { species: 133, min: 5, max: 5, chance: 5, items: [] },
        { species: 440, min: 5, max: 5, chance: 5, items: [] },
      ],
    });
    expect(grass(t, NOON, { swarm: false, daily: [133, null] })).toMatchObject({ 133: 5, [SHINX]: 25, [ABRA]: 10 });
  });

  test('agua: el nivel máximo va antes que el mínimo, y cada caña con sus probabilidades', () => {
    const water: Water[] = [
      [30, 20, PSYDUCK],
      [30, 20, PSYDUCK],
      [40, 20, GOLDUCK],
      [40, 20, GOLDUCK],
      [40, 20, GOLDUCK],
    ];
    const rod: Water[] = [
      [20, 15, MAGIKARP],
      [20, 15, GOLDEEN],
      [25, 10, MAGIKARP],
      [25, 10, GOLDEEN],
      [25, 10, GOLDEEN],
    ];
    const groups = read(table({ rate: 0, surf: water, oldRod: rod, goodRod: rod, superRod: rod }))!.groups;
    expect(groups.map((g) => [g.method, g.mons.map((m) => [m.species, m.min, m.max, m.chance])])).toEqual([
      [
        'surf',
        [
          [PSYDUCK, 20, 30, 90],
          [GOLDUCK, 20, 40, 10],
        ],
      ],
      [
        'old-rod',
        [
          [MAGIKARP, 10, 25, 65],
          [GOLDEEN, 10, 25, 35],
        ],
      ],
      [
        'good-rod',
        [
          [MAGIKARP, 10, 25, 55],
          [GOLDEEN, 10, 25, 45],
        ],
      ],
      [
        'super-rod',
        [
          [MAGIKARP, 10, 25, 55],
          [GOLDEEN, 10, 25, 45],
        ],
      ],
    ]);
  });

  test('sin tasa no sale nada, aunque queden especies; ni sus variantes', () => {
    expect(read(table({ rate: 0, surf: [[30, 20, PSYDUCK]], surfRate: 0 }))).toEqual({ period: null, groups: [] });
  });

  test('lo que no cuadra no se enseña: una tabla corta, o especies o niveles imposibles', () => {
    expect(read(new Uint8Array(0xc4))).toBeNull();
    expect(read(table({ land: Array(12).fill(600) }))).toBeNull();
    expect(read(table({ levels: Array(12).fill(0) }))).toBeNull();
    expect(read(table({ swarm: [70000, 70000] }))).toBeNull();
    expect(read(table({ surf: [[20, 30, PSYDUCK]] }))).toBeNull();
  });
});

describe('los huecos para el segundo salvaje en pareja (#226)', () => {
  const species = (t: Uint8Array, hour: number, special = NOTHING_SPECIAL) => sinnohSlots(t, hour, special)!.land[0].map((s) => s.species);

  test('de día y de noche cambian los huecos 2 y 3; el enjambre, el 0 y el 1; los del día, el 6 y el 7; el Pokéradar, ninguno', () => {
    const base = [STARLY, SHINX, STARLY, KRICKETOT, BIDOOF, ABRA, ABRA, SHINX, STARLY, BIDOOF, STARLY, BIDOOF];
    expect(species(table(), MORNING)).toEqual(base);
    expect(species(table(), NOON)).toEqual(base.with(3, BIDOOF));
    expect(species(table(), NIGHT)).toEqual(base.with(2, KRICKETOT).with(3, ZUBAT));
    expect(species(table(), MORNING, { swarm: true, daily: [null, PSYDUCK] })).toEqual(base.with(0, CUBONE).with(1, CUBONE).with(7, PSYDUCK));
  });

  test('el segundo sale con las probabilidades y el nivel de su hueco', () => {
    const first = { species: STARLY, level: 4 };
    expect(secondWild(sinnohSlots(table(), NIGHT)!, first, () => 0.55)).toEqual({ species: ZUBAT, level: 4 });
    expect(secondWild(sinnohSlots(table(), MORNING)!, first, () => 0.999)).toEqual({ species: BIDOOF, level: 7 });
  });

  test('si la hora acaba de cambiar, el primero puede ser de la franja anterior', () => {
    expect(secondWild(sinnohSlots(table(), MORNING)!, { species: ZUBAT, level: 4 }, () => 0.55)).toEqual({ species: ZUBAT, level: 4 });
  });

  test('haciendo Surf, de su lista, con un nivel de su intervalo', () => {
    const t = table({
      surf: [
        [30, 20, PSYDUCK],
        [40, 20, GOLDUCK],
        [40, 20, GOLDUCK],
        [40, 20, GOLDUCK],
        [40, 20, GOLDUCK],
      ],
    });
    expect(secondWild(sinnohSlots(t, NOON)!, { species: GOLDUCK, level: 25 }, () => 0)).toEqual({ species: PSYDUCK, level: 20 });
  });

  test('sin hierba ni agua, o con una tabla corta, no hay segundo', () => {
    expect(secondWild(sinnohSlots(table({ rate: 0 }), NOON)!, { species: STARLY, level: 4 }, () => 0)).toBeNull();
    expect(sinnohSlots(new Uint8Array(4), NOON)).toBeNull();
  });
});
