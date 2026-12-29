import { expect, test } from 'vitest';
import { COLUMN, IN_HERE } from '../../src/renderer/features';
import { PARTS } from '../../src/renderer/layout';

test('todo lo que se puede quitar de la columna sale en Ajustes → Aspecto', () => {
  expect(Object.keys(PARTS)).toEqual(COLUMN);
  expect(Object.values(PARTS).flat()).toEqual(expect.arrayContaining(Object.keys(IN_HERE)));
});
