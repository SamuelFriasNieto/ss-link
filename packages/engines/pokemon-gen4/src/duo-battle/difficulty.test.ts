import { describe, expect, it } from 'vitest';
import * as dp from '../games/dp/difficulty';
import * as hgss from '../games/hgss/difficulty';
import * as pt from '../games/pt/difficulty';
import { bossSources, extras as extrasOf, MAX_SPECIES } from '@ss-link/family-pokemon';
import type { TrainerTeam } from './trainers';

const extras = (...args: Parameters<typeof extrasOf> extends [...infer A, unknown] ? A : never) => extrasOf(...args, (species) => species <= MAX_SPECIES);
const sources = bossSources(hgss);

it('recorre el círculo desde cada chica kimono y respeta el límite por entrenador', () => {
  const ids = [162, 160, 164, 161, 163];
  const teams: TrainerTeam[] = [];
  ids.forEach((id, i) => {
    teams[id] = { trainerClass: 1, mons: [{ species: i + 1, level: 38 }] };
  });
  ids.forEach((id, i) => {
    const order = [1, 2, 3, 4].map((step) => ({ species: ((i + step) % 5) + 1, level: 38 }));
    expect(extras(sources, teams, new Map(), id, 'Harder', 6)).toEqual(order);
    expect(extras(sources, teams, new Map(), id, 'Hard', 6)).toEqual(order.slice(0, 2));
    expect(extras(sources, teams, new Map(), id, 'Harder', 3)).toEqual(order.slice(0, 2));
    expect(extras(sources, teams, new Map(), id, 'Normal', 6)).toEqual([]);
  });
});

it('filtra después de bajar cada paso y cuenta las especies añadidas', () => {
  const teams: TrainerTeam[] = [];
  teams[486] = { trainerClass: 1, mons: [{ species: 41, level: 20 }] };
  teams[706] = { trainerClass: 1, mons: [169, 42, 109, 109].map((species) => ({ species, level: 40 })) };
  const previous = new Map([
    [169, { species: 42, level: 30 }],
    [42, { species: 41, level: 22 }],
  ]);
  expect(extras(sources, teams, previous, 486, 'Harder', 6)).toEqual([{ species: 109, level: 20 }]);
  expect(sources.get(488)).toEqual([487]);
  expect(sources.get(712)).toEqual([]);
  expect(sources.has(100)).toBe(false);
});

it('incluye al rival desde el primer combate y en la Guarida del Dragón', () => {
  expect(sources.get(2)).toEqual([266, 267, 289, 268, 286, 490]);
  for (const id of [3, 265, 735, 736, 737]) expect(sources.has(id)).toBe(true);
});

it('incluye a Lance y Débora de la Guarida del Dragón', () => {
  expect(sources.has(733)).toBe(true);
  expect(sources.has(734)).toBe(true);
});

describe('los jefes de Platino', () => {
  const platinum = bossSources(pt);

  it('un líder saca los de su revancha, y Lectro y Fausto pasan antes por la Zona de Combate', () => {
    expect(platinum.get(246)).toEqual([858]);
    expect(platinum.get(858)).toEqual([]);
    expect(platinum.get(320)).toEqual([921, 855]);
    expect(platinum.get(263)).toEqual([922, 868]);
  });

  it('el rival y los jefes del Team Galaxia, los de sus combates siguientes', () => {
    expect(platinum.get(247)).toEqual([470, 473, 476, 479, 837, 871]);
    expect(platinum.get(295)).toEqual([405, 528, 926]);
    expect(platinum.get(913)).toEqual([403, 404]);
  });

  it('están el Alto Mando, Cintia y sus revanchas, y ningún entrenador corriente ni jefe de HG/SS', () => {
    for (const id of [261, 262, 264, 267, 866, 867, 868, 869, 870]) expect(platinum.has(id), String(id)).toBe(true);
    for (const id of [4, 414, 20, 245]) expect(platinum.has(id), String(id)).toBe(false);
  });

  it('Roco baja los suyos hasta la forma que toca a su nivel', () => {
    const teams: TrainerTeam[] = [];
    teams[246] = {
      trainerClass: 62,
      mons: [
        [74, 12],
        [95, 12],
        [408, 14],
      ].map(([species, level]) => ({ species, level })),
    };
    teams[858] = { trainerClass: 62, mons: [142, 476, 76, 409, 248].map((species) => ({ species, level: 62 })) };
    const previous = new Map([
      [476, { species: 299, level: 30 }],
      [76, { species: 75, level: 30 }],
      [75, { species: 74, level: 25 }],
      [409, { species: 408, level: 30 }],
      [248, { species: 247, level: 55 }],
      [247, { species: 246, level: 30 }],
    ]);
    expect(extras(platinum, teams, previous, 246, 'Harder', 6).map((m) => m.species)).toEqual([142, 299, 246]);
    expect(extras(platinum, teams, previous, 246, 'Hard', 6).map((m) => m.species)).toEqual([142, 299]);
  });
});

describe('los jefes de Diamante (#274)', () => {
  const diamond = bossSources(dp);

  it('los líderes, el Alto Mando y Cintia solo tienen un equipo: están, sin fuentes', () => {
    for (const id of [246, 315, 317, 316, 318, 250, 319, 320, 261, 262, 263, 264, 267]) expect(diamond.get(id), String(id)).toEqual([]);
  });

  it('el rival, los comandantes y Helio, los de sus combates siguientes', () => {
    expect(diamond.get(247)).toEqual([470, 473, 476, 479]);
    expect(diamond.get(249)).toEqual([472, 475, 478, 481]);
    expect(diamond.get(295)).toEqual([405, 528]);
    expect(diamond.get(406)).toEqual([407]);
    expect(diamond.get(403)).toEqual([404]);
  });

  it('no están las revanchas de Platino, que aquí no existen', () => {
    // Diamante tiene 850 equipos, del 0 al 849.
    for (const [id, next] of diamond) for (const trainer of [id, ...next]) expect(trainer).toBeLessThan(850);
    for (const id of [4, 414, 837]) expect(diamond.has(id), String(id)).toBe(false);
  });

  it('el rival baja los suyos hasta la forma que toca a su nivel', () => {
    const teams: TrainerTeam[] = [];
    const team = (id: number, ...species: number[]) =>
      (teams[id] = { trainerClass: 63, mons: species.map((s, i) => ({ species: s, level: 9 - (i ? 0 : 2) })) });
    team(247, 396, 387);
    team(470, 396, 418, 77, 388);
    team(473, 396, 418, 77, 388);
    team(476, 397, 418, 214, 77, 388);
    team(479, 398, 419, 214, 78, 143, 389);
    const previous = new Map([
      [388, { species: 387, level: 18 }],
      [397, { species: 396, level: 14 }],
      [398, { species: 397, level: 34 }],
      [419, { species: 418, level: 26 }],
      [78, { species: 77, level: 40 }],
      [143, { species: 446, level: 30 }],
      [389, { species: 388, level: 32 }],
    ]);
    expect(extras(diamond, teams, previous, 247, 'Harder', 6).map((m) => m.species)).toEqual([418, 77, 214, 446]);
    expect(extras(diamond, teams, previous, 247, 'Hard', 6).map((m) => m.species)).toEqual([418, 77]);
  });
});
