import { expect, test } from 'vitest';
import { generationOf } from './generation';

test.each([
  ['3ds', 'EKJA', 6],
  ['3ds', 'EK2A', 6],
  ['nds', 'EK2A', 4],
  ['nds', 'IRBS', 5],
  ['nds', 'IPGS', 4],
] as const)('generación de %s con código %s', (systemId, gameCode, expected) => {
  expect(generationOf({ systemId, header: { gameCode, title: '' }, sha1: '' })).toBe(expected);
});
