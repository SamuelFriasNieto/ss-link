import { cartridge } from '@ss-link/system-3ds/testing';
import * as files from '../apps/desktop/src/engine/rom-file';
import { romBytes } from '@ss-link/core';
import { expect, test, vi } from 'vitest';
import { game, requireSameProgram, missingRole, required, UnavailableTest, partnerPath } from './game';

test('battle identifica la ROM por fragmentos aunque no quepa en un buffer de Node', async () => {
  const file = vi.spyOn(files, 'romFile').mockReturnValue(romBytes(cartridge({ productCode: 'CTR-P-EKJA' })));
  try {
    await expect(game('x.3ds', 'testCommands')).rejects.toThrow(/combate.*X e Y/);
    expect(file).toHaveBeenCalledWith('x.3ds');
  } finally {
    file.mockRestore();
  }
});

test('admite versiones del mismo programa y explica las mezclas', () => {
  expect(() => requireSameProgram('a', 'a')).not.toThrow();
  expect(() => requireSameProgram('a', 'b')).toThrow(/mismo programa/);
});

test('solo omite un caso por un papel que usa y conserva su motivo', () => {
  const absent = { ausente: 'sin Liga' };
  expect(missingRole([{ trainer: 1 }, absent])).toBe('sin Liga');
  expect(missingRole([{ trainer: 1 }])).toBeUndefined();
});

test('un papel ausente se distingue de un fallo de la prueba', () => {
  expect(() => required({ ausente: 'sin acompañante' })).toThrow(UnavailableTest);
  expect(required({ trainer: 1 })).toEqual({ trainer: 1 });
});

test('la segunda ROM se valida antes de arrancar la prueba', () => {
  const args = ['a', '--rom-b', 'b', 'c'];
  expect(partnerPath(args)).toBe('b');
  expect(args).toEqual(['a', 'c']);
  expect(partnerPath(args)).toBeUndefined();
  expect(() => partnerPath(['a', '--rom-b'])).toThrow(/Falta la ROM/);
});
