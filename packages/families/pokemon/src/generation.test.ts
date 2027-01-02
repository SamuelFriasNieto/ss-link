import { expect, test } from 'vitest';
import { generationOf } from './generation';

test.each([
  ['3ds', 'EKJA', 6],
  ['3ds', 'EK2A', 6],
  ['3ds', 'ECRA', 6],
  ['3ds', 'ECLA', 6],
  ['nds', 'EK2A', 4],
  ['nds', 'IRBS', 5],
  ['nds', 'IPGS', 4],
  ['gba', 'BPES', 3],
  ['gba', 'BPEE', 3],
  ['gba', 'IRBS', 3],
] as const)('generación de %s con código %s', (systemId, gameCode, expected) => {
  expect(generationOf({ systemId, header: { gameCode, title: '' }, sha1: '' })).toBe(expected);
});
