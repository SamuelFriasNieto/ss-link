import { MemoryView } from '@ss-link/core';
import { CodeFinder } from '@ss-link/system-nds';
import { expect, test } from 'vitest';
import { findAlternative, patches } from './patterns';

const view = new MemoryView({ name: 'main', base: 100, size: 6 }, Uint8Array.of(1, 0, 1, 0, 2, 0));
const finder = new CodeFinder(view);

test('descarta ausentes y ambiguas y conserva las lecturas de la alternativa única', () => {
  const options = [
    { print: '0003', reads: 4 },
    { print: '0001', reads: 8 },
  ];
  expect(findAlternative(finder, options)).toBeNull();
  expect(findAlternative(finder, [...options, { print: '0002', reads: 6 }])).toEqual({ at: 104, reads: 6 });
});

test('la Frontera cambia entera o se queda intacta', () => {
  const bytes = Uint8Array.of(0, 0);
  const first = { print: '0001 0001', bytes };
  expect(patches(finder, [first, { print: '0001', bytes }])).toBeNull();
  expect(patches(finder, [first, { print: '0002', bytes }])).toEqual([
    { address: 100, bytes },
    { address: 104, bytes },
  ]);
});
