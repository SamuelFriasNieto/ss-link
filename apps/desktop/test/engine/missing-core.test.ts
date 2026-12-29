import { expect, test } from 'vitest';
import { missingCoreMessage } from '../../src/engine/missing-core';

test('en la app instalada, dice qué puede hacer quien juega, sin órdenes de desarrollo', () => {
  const text = missingCoreMessage('C:/app/resources/cores/nucleo.dll', { release: true, locale: 'es' });
  expect(text).toContain('C:/app/resources/cores/nucleo.dll');
  expect(text).toMatch(/antivirus/);
  expect(text).toMatch(/vuelve a instalar/i);
  expect(text).not.toContain('pnpm');
});

test('en desarrollo, dice cómo descargarlo', () => {
  expect(missingCoreMessage('C:/repo/cores/nucleo.dll', { release: false, locale: 'es' })).toContain('pnpm fetch-core');
});
