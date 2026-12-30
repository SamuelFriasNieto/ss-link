import { expect, test, vi } from 'vitest';
import { isFailure, toFailure, watchConsole } from '../src/failure';

test('separa lo que se estaba haciendo del error', () => {
  const err = new TypeError('roto');
  expect(toFailure(['No se pudo pintar:', err])).toEqual({ context: 'No se pudo pintar:', type: 'TypeError', message: 'roto', stack: err.stack });
});

test('de un error envuelto en un texto para el jugador cuenta el de dentro, que no depende del idioma', () => {
  const inner = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
  expect(toFailure([new Error('No se pudo copiar', { cause: inner })])).toMatchObject({ type: 'ENOSPC', message: 'ENOSPC: no space left on device' });
});

test('sin un Error, el mensaje es lo que se escribió', () => {
  expect(toFailure(['No se puede poner el filtro:', 'no hay WebGL'])).toEqual({
    context: '',
    type: 'Error',
    message: 'No se puede poner el filtro: no hay WebGL',
    stack: '',
  });
});

test('un valor que no se puede escribir no rompe nada', () => {
  expect(toFailure([Object.create(null)]).message).toBe('(sin texto)');
});

test('console.error sigue escribiendo y además avisa, aunque el aviso falle', () => {
  const error = vi.fn();
  const target = { error };
  const report = vi.fn(() => {
    throw new Error('canal cerrado');
  });
  watchConsole(target, report);
  target.error('algo', 1);
  expect(error).toHaveBeenCalledWith('algo', 1);
  expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'algo 1' }));
});

test('de la ventana solo se acepta un aviso con su forma', () => {
  expect(isFailure(toFailure(['x']))).toBe(true);
  for (const bad of [null, 'x', {}, { context: '', type: 1, message: '', stack: '' }]) expect(isFailure(bad)).toBe(false);
});
