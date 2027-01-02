import type { TrainerTeam } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { BOSSES, extrasFor } from './difficulty';

const team = (...mons: [species: number, level: number][]): TrainerTeam => ({
  trainerClass: 1,
  moves: true,
  mons: mons.map(([species, level]) => ({ species, level, form: 0 })),
});
const from = (teams: Record<number, TrainerTeam>) => Object.assign([], teams) as (TrainerTeam | null)[];
/** Machoke y Machamp; Roselia y Roserade; Budew y Roselia; Fletchinder y Talonflame; Fletchling y Fletchinder. */
const PREVIOUS = new Map([
  [68, { species: 67, level: 30 }],
  [67, { species: 66, level: 28 }],
  [407, { species: 315, level: 30 }],
  [315, { species: 406, level: 30 }],
  [663, { species: 662, level: 35 }],
  [662, { species: 661, level: 17 }],
]);

describe('los Pokémon de más de X e Y', () => {
  test('un líder, de sus equipos del Castillo de Batalla', () => {
    const teams = from({ 21: team([619, 29], [67, 28], [701, 32]), 255: team([701, 40], [68, 40]), 263: team([701, 50], [448, 50]) });
    expect(extrasFor('xy', teams, PREVIOUS, 21, 'Hard', 6)).toEqual([
      { species: 68, level: 32 },
      { species: 448, level: 32 },
    ]);
  });

  test('un amigo, de sus combates siguientes, con la forma que toca a ese nivel', () => {
    const teams = from({ 573: team([341, 12]), 438: team([341, 16]), 324: team([663, 48], [407, 49], [342, 52]) });
    expect(extrasFor('xy', teams, PREVIOUS, 573, 'Hard', 6).map(({ species }) => species)).toEqual([661, 406]);
  });

  test('el rival, siempre de los combates con su mismo inicial', () => {
    expect(BOSSES.xy.get(330)).toEqual([185, 333, 605, 336, 339, 342, 520]);
    expect(BOSSES.xy.get(581)).toEqual([578, 584, 607, 587, 590, 593, 599]);
  });

  test('nadie está dos veces, ni sale de sí mismo', () => {
    for (const bosses of Object.values(BOSSES))
      for (const [id, order] of bosses) expect([order.includes(id), new Set(order).size], `${id}`).toEqual([false, order.length]);
  });

  test('un entrenador corriente no es un jefe', () => {
    expect([36, 49, 174, 188].map((id) => BOSSES.xy.get(id)?.length)).toEqual([undefined, undefined, undefined, 0]);
  });
});

describe('los de Rubí Omega y Zafiro Alfa', () => {
  const { oras } = BOSSES;
  test('un líder, con un solo equipo, no tiene de quién sacarlos; el rival, el Alto Mando y los jefes de los equipos, de sus combates siguientes', () => {
    expect([561, 552, 290, 553, 236, 695].map((id) => oras.get(id))).toEqual([[], [], [675, 293, 528, 700], [909], [235], [696, 697, 698]]);
  });
  test('los números de X e Y son aquí de otros', () => {
    expect([573, 21, 269].map((id) => oras.get(id))).toEqual([undefined, undefined, undefined]);
  });
});
