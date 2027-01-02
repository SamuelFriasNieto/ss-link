import { expect, test } from 'vitest';
import { openMapFile } from '../map-file';
import { mapFile } from '../test/fake-rom';
import { TABLES } from '../wild/table';
import { secondWild } from './wild';

/** `random` de esos valores, uno detrás de otro. */
const rolls =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0;
const tableOf = (groups: Parameters<typeof mapFile>[0]) => openMapFile(mapFile(groups))!.wild;
const times = <T>(n: number, value: T) => Array.from({ length: n }, () => value);
/** Bunnelby en nueve huecos de 10, y uno de cada en los de 5, 4 y 1: el último es Scatterbug, cuyo dibujo depende del país. */
const LAND = [...times(9, [659, 2, 4] as const), [16, 3] as const, [25, 3, 5] as const, [664, 2, 2, 30] as const];
const table = tableOf({
  grass: { kind: 1, slots: LAND },
  yellow: { kind: 1, slots: times(12, [669, 5, 6, 2] as const) },
  oldRod: { kind: 1, slots: [[129, 5]] },
  horde: { kind: 5, slots: times(15, [316, 5] as const) },
});
const bunnelby = { species: 659, level: 3, form: 0 };

test('sale del grupo del primero, con sus probabilidades y sus niveles', () => {
  expect(secondWild(TABLES.xy, table, bunnelby, rolls(0, 0.99))).toEqual({ species: 659, level: 4, form: 0 });
  expect(secondWild(TABLES.xy, table, bunnelby, rolls(0.96, 0.5))).toEqual({ species: 25, level: 4, form: 0 });
});

test('de las flores, los de esas flores, con su forma', () => {
  expect(secondWild(TABLES.xy, table, { species: 669, level: 6, form: 2 }, rolls(0.5, 0))).toEqual({ species: 669, level: 5, form: 2 });
});

test('el dibujo que pone el país solo se sabe si es de la especie del primero: si no, sale otro', () => {
  expect(secondWild(TABLES.xy, table, { species: 664, level: 2, form: 7 }, rolls(0.999, 0))).toEqual({ species: 664, level: 2, form: 7 });
  expect(secondWild(TABLES.xy, table, bunnelby, rolls(0.999, 0))).toEqual({ species: 25, level: 3, form: 0 });
});

test('uno que no está en la tabla, como uno del Safari Amistad, o de una horda, se queda sin segundo', () => {
  expect(secondWild(TABLES.xy, table, { species: 150, level: 70, form: 0 }, rolls(0))).toBeNull();
  expect(secondWild(TABLES.xy, table, { ...bunnelby, level: 40 }, rolls(0))).toBeNull();
  expect(secondWild(TABLES.xy, table, { species: 316, level: 5, form: 0 }, rolls(0))).toBeNull();
});

test('un hueco vacío no da ninguno, y sin tabla no hay segundo', () => {
  expect(secondWild(TABLES.xy, table, { species: 129, level: 5, form: 0 }, rolls(0.7))).toBeNull();
  expect(secondWild(TABLES.xy, new Uint8Array(0), bunnelby, rolls(0))).toBeNull();
});
