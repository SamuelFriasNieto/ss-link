import { expect, it } from 'vitest';
import * as hgss from '../games/hgss/difficulty';
import { bossSources, extras } from './difficulty';
import type { TrainerTeam } from './trainers';

const sources = bossSources(hgss);

it('recorre el círculo desde cada chica kimono y respeta el límite por entrenador', () => {
  const ids = [162, 160, 164, 161, 163];
  const teams: TrainerTeam[] = [];
  ids.forEach((id, i) => { teams[id] = { trainerClass: 1, mons: [{ species: i + 1, level: 38 }] }; });
  ids.forEach((id, i) => {
    const order = [1, 2, 3, 4].map(step => ({ species: (i + step) % 5 + 1, level: 38 }));
    expect(extras(sources, teams, new Map(), id, 'Harder', 6)).toEqual(order);
    expect(extras(sources, teams, new Map(), id, 'Hard', 6)).toEqual(order.slice(0, 2));
    expect(extras(sources, teams, new Map(), id, 'Harder', 3)).toEqual(order.slice(0, 2));
    expect(extras(sources, teams, new Map(), id, 'Normal', 6)).toEqual([]);
  });
});

it('filtra después de bajar cada paso y cuenta las especies añadidas', () => {
  const teams: TrainerTeam[] = [];
  teams[486] = { trainerClass: 1, mons: [{ species: 41, level: 20 }] };
  teams[706] = { trainerClass: 1, mons: [169, 42, 109, 109].map(species => ({ species, level: 40 })) };
  const previous = new Map([[169, { species: 42, level: 30 }], [42, { species: 41, level: 22 }]]);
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
