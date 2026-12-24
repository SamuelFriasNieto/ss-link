import { expect, test } from 'vitest';
import { placeIn } from './index';

test('para la portada: el sitio de un mensaje, que no se sabe o que no habla de eso', () => {
  expect(placeIn({ place: 'Ruta 201', groups: [] })).toBe('Ruta 201');
  expect(placeIn({ place: null, groups: [] })).toBeNull();
  expect(placeIn({ reason: 'Este mapa no se conoce' })).toBeNull();
  for (const m of [{ t: 'areas', areas: null }, null, 'x']) expect(placeIn(m)).toBeUndefined();
});
