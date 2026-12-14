import { expect, test } from 'vitest';
import { devVersion } from '../../src/build/dev-version';

test.each([
  ['v0.3.24-0-g247e5bf', 'Desarrollo: 0.3.24 (247e5bf)'],
  ['v0.3.24-1-g51e92be', 'Desarrollo: 0.3.24 más 1 commit (51e92be)'],
  ['v0.3.24-12-g51e92be\n', 'Desarrollo: 0.3.24 más 12 commits (51e92be)'],
  ['v0.3.24-2-g51e92be-dirty', 'Desarrollo: 0.3.24 más 2 commits (51e92be, con cambios sin commit)'],
])('lo que dice git (%s), para una persona', (described, text) => {
  expect(devVersion(described)).toBe(text);
});

test.each([[null], ['']])('sin git o sin etiquetas, no se inventa un número', (described) => {
  expect(devVersion(described)).toBe('Desarrollo');
});
