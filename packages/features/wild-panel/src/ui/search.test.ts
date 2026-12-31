import type { WildMon } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import type { NamedArea } from '../messages';
import { bySpecies, searchAreas } from './search';

const mon = (species: number, chance: number, more: Partial<WildMon> = {}): WildMon => ({ species, min: 3, max: 3, chance, items: [], ...more });
const [PIDGEY, HOOTHOOT, CLEFAIRY, MR_MIME, SEEL, ARIADOS] = [16, 163, 35, 122, 86, 168];
const MOON_STONE = 81;
const itemName = (id: number) => (id === MOON_STONE ? 'Piedra Lunar' : null);
const search = (areas: NamedArea[], query: string) => searchAreas(areas, query, itemName, 'es');

const ROUTE: NamedArea = {
  place: 'Ruta 29',
  groups: [
    { method: 'grass', period: 'morning', mons: [mon(PIDGEY, 30)] },
    { method: 'grass', period: 'day', mons: [mon(PIDGEY, 40, { max: 5 })] },
    { method: 'grass', period: 'night', mons: [mon(HOOTHOOT, 100)] },
    { method: 'surf', mons: [mon(PIDGEY, 5)] },
  ],
};
const cave = (chance: number, min: number): NamedArea => ({
  place: 'Mt. Moon',
  groups: [{ method: 'grass', mons: [mon(CLEFAIRY, chance, { min, max: min, items: [{ item: MOON_STONE, chance: 5 }] })] }],
});

describe('searchAreas', () => {
  test('por especie: cada método una vez, con las franjas en que sale y el margen de niveles y probabilidad', () => {
    expect(search([ROUTE, cave(10, 8)], 'pidgey')).toEqual([
      {
        place: 'Ruta 29',
        hits: [
          { species: PIDGEY, method: 'grass', variant: undefined, periods: ['morning', 'day'], min: 3, max: 5, chance: [30, 40], items: [] },
          { species: PIDGEY, method: 'surf', variant: undefined, periods: null, min: 3, max: 3, chance: [5, 5], items: [] },
        ],
      },
    ]);
  });

  test('en francés, por su nombre en francés; si así no sale ninguna, por el inglés', () => {
    const sea: NamedArea = { place: 'Îles Écume', groups: [{ method: 'surf', mons: [mon(SEEL, 60), mon(ARIADOS, 10)] }] };
    const inFrench = (query: string) => searchAreas([ROUTE, sea], query, itemName, 'fr').flatMap((p) => p.hits.map((h) => h.species));
    expect(inFrench('Roucool')).toEqual([PIDGEY, PIDGEY]);
    expect(inFrench('hoothoot')).toEqual([HOOTHOOT]);
    expect(inFrench('pidgey')).toEqual([PIDGEY, PIDGEY]);
    expect(inFrench('aria')).toEqual([SEEL]); // Otaria; Ariados, que en francés es Migalos, no se mezcla
  });

  test('la «œ» de un objeto se encuentra escrita «oe», y al revés', () => {
    const found = (item: string, query: string) => searchAreas([cave(10, 8)], query, () => item, 'fr').flatMap((p) => p.hits.map((h) => h.species));
    expect(found('Œuf Chance', 'oeuf chance')).toEqual([CLEFAIRY]);
    expect(found('Oeuf Chance', 'œuf')).toEqual([CLEFAIRY]);
  });

  test('si sale en todas las franjas del mapa, no se dice ninguna', () => {
    const always: NamedArea = {
      place: 'Ruta 1',
      groups: (['morning', 'day', 'night'] as const).map((period) => ({ method: 'grass', period, mons: [mon(PIDGEY, 20)] })),
    };
    expect(search([always], 'pidgey')[0].hits[0].periods).toBeNull();
  });

  test('los mapas del mismo sitio van juntos, y los sitios, del más al menos probable', () => {
    const found = search([cave(10, 8), ROUTE, cave(25, 12), { ...cave(50, 20), place: 'Safari' }], 'clefairy');
    expect(found.map((p) => [p.place, p.hits.map((h) => [h.min, h.max, h.chance])])).toEqual([
      ['Safari', [[20, 20, [50, 50]]]],
      ['Mt. Moon', [[8, 12, [10, 25]]]],
    ]);
  });

  test('una horda dice cuántas veces sale, y cuenta para el orden: un 60 % de pocas es menos que un 10 % de siempre', () => {
    const hordes: NamedArea = { place: 'Ruta 5', groups: [{ method: 'horde', rate: 10, mons: [mon(PIDGEY, 60)] }] };
    const grass: NamedArea = { place: 'Ruta 2', groups: [{ method: 'grass', mons: [mon(PIDGEY, 10)] }] };
    const found = search([hordes, grass], 'pidgey');
    expect(found.map((p) => [p.place, p.hits[0].rate])).toEqual([
      ['Ruta 2', undefined],
      ['Ruta 5', 10],
    ]);
    expect(bySpecies(found, null)[0].places.map((p) => p.place)).toEqual(['Ruta 2', 'Ruta 5']);
  });

  test('lo que solo sale un día va aparte de lo de siempre, y dice cuál', () => {
    const cans: NamedArea = {
      place: 'Aldea',
      groups: [
        { method: 'trash-can', rate: 40, mons: [mon(PIDGEY, 100)] },
        { method: 'trash-can', rate: 40, weekday: 4, mons: [mon(PIDGEY, 50)] },
      ],
    };
    expect(search([cans], 'pidgey')[0].hits.map((h) => [h.weekday, h.chance, h.periods])).toEqual([
      [undefined, [100, 100], null],
      [4, [50, 50], null],
    ]);
  });

  test('por objeto, los que lo llevan', () => {
    expect(search([ROUTE, cave(10, 8)], 'piedra lun').map((p) => p.hits.map((h) => h.species))).toEqual([[CLEFAIRY]]);
  });

  test('sin distinguir tildes, mayúsculas, espacios ni signos', () => {
    const areas: NamedArea[] = [{ place: null, groups: [{ method: 'grass', mons: [mon(MR_MIME, 10)] }] }];
    for (const query of ['mr mime', 'MR. MIME', ' mrmíme ']) expect(search(areas, query)).toHaveLength(1);
  });

  test('con menos de dos letras no busca', () => {
    expect(search([ROUTE], 'p')).toEqual([]);
    expect(search([ROUTE], ' . ')).toEqual([]);
  });
});
