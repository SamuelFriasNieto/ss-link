import { expect, test } from 'vitest';
import { MON_FIELDS, parseHiddenFields } from './mon-fields';
import { texts } from './texts';

test('los datos que se pueden ocultar, en el orden de las casillas y con su nombre', () => {
  expect(MON_FIELDS.map((id) => [id, texts.es.monFields[id]])).toEqual([
    ['level', 'Nivel'],
    ['item', 'Objeto'],
    ['hp', 'PS'],
    ['types', 'Tipos'],
    ['nature', 'Naturaleza'],
    ['ability', 'Habilidad'],
    ['stats', 'Estadísticas'],
    ['ivs', 'IVs'],
    ['evs', 'EVs'],
    ['moves', 'Movimientos'],
  ]);
});

test('lo guardado vale si es una lista; se queda con los que existen, sin repetir y en el orden de las casillas', () => {
  expect(parseHiddenFields(['moves', 'ivs'])).toEqual(['ivs', 'moves']);
  expect(parseHiddenFields(['ivs', 'shiny', 3, 'ivs'])).toEqual(['ivs']);
  expect(parseHiddenFields([])).toEqual([]);
});

test('lo que no es una lista no vale', () => {
  for (const bad of [null, undefined, 'ivs', 3, { ivs: true }]) expect(parseHiddenFields(bad)).toBeNull();
});
