import { unavailable } from '@ss-link/core';
import { expect, test, vi } from 'vitest';
import type { LearnedMove, Learnsets } from './capabilities';
import { serveLearnset } from './learnsets';

const ember: LearnedMove = { id: 52, level: 10, type: 'fire', category: 'special', power: 40, accuracy: 100, pp: 25, description: 'Fuego.' };

test('contesta con la lista de esa especie y esa forma', async () => {
  const post = vi.fn();
  const of = vi.fn(async () => [ember]);
  await serveLearnset({ of }, { t: 'learnset', species: 156, form: 0 }, post);
  expect(of).toHaveBeenCalledWith(156, 0);
  expect(post).toHaveBeenCalledExactlyOnceWith({ t: 'learnset', species: 156, form: 0, moves: [ember] });
});

test('lo que no hay o falla se contesta también: nadie se queda esperando', async () => {
  const broken: Learnsets = { of: () => Promise.reject(new Error('disco')) };
  for (const reader of [unavailable('no'), broken]) {
    const post = vi.fn();
    await serveLearnset(reader, { t: 'learnset', species: 1, form: 0 }, post);
    expect(post).toHaveBeenCalledExactlyOnceWith({ t: 'learnset', species: 1, form: 0, moves: null });
  }
});

test.each([
  { species: 0, form: 0 },
  { species: 722, form: 0 },
  { species: 1.5, form: 0 },
  { species: 1, form: -1 },
  { species: 1, form: 'x' },
])('una petición que no es de un Pokémon se contesta con null, sin leer nada: %o', async (bad) => {
  const post = vi.fn();
  const of = vi.fn(async () => [ember]);
  await serveLearnset({ of }, { t: 'learnset', ...bad } as never, post);
  expect(of).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledExactlyOnceWith({ t: 'learnset', ...bad, moves: null });
});

test('una especie de Kalos puede aprender movimientos de tipo Hada', async () => {
  const post = vi.fn();
  const move: LearnedMove = { ...ember, id: 584, type: 'fairy', description: 'Voz Cautivadora' };
  await serveLearnset({ of: async () => [move] }, { t: 'learnset', species: 700, form: 0 }, post);
  expect(post).toHaveBeenCalledWith({ t: 'learnset', species: 700, form: 0, moves: [move] });
});
