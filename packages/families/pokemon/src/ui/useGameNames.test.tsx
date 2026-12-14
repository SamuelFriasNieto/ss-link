// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { useGameNames } from './useGameNames';

afterEach(cleanup);

function channel() {
  const asked: unknown[] = [];
  const listeners = new Set<(m: unknown) => void>();
  return {
    ch: { post: (m: unknown) => void asked.push(m), on: (cb: (m: unknown) => void) => (listeners.add(cb), { dispose: () => void listeners.delete(cb) }) },
    asked,
    answer: (m: unknown) => act(() => listeners.forEach((cb) => cb(m))),
  };
}

describe('useGameNames', () => {
  test('pide los nombres una vez, y hasta que llegan usa los de la app', () => {
    const { ch, asked } = channel();
    const { result, rerender } = renderHook(() => useGameNames(ch as never));
    rerender();
    expect(asked).toEqual([{ t: 'names' }]);
    expect(result.current.move(235)).toBe('Fotosíntesis');
  });

  test('tras la respuesta usa los de la ROM', () => {
    const { ch, answer } = channel();
    const { result } = renderHook(() => useGameNames(ch as never));
    const moves = Array.from({ length: 300 }, () => '');
    moves[235] = 'Síntesis';
    answer({ t: 'names', moves, abilities: null, items: ['', 'Master Ball'] });
    expect(result.current.move(235)).toBe('Síntesis');
    expect(result.current.item(1)).toBe('Master Ball');
    expect(result.current.ability(1)).toBe(result.current.ability(1));
  });

  test('un mensaje mal formado no rompe nada', () => {
    const { ch, answer } = channel();
    const { result } = renderHook(() => useGameNames(ch as never));
    answer({ t: 'names', moves: 'x', abilities: [1, 2], items: { a: 1 } });
    answer(null);
    answer({ t: 'names' });
    expect(result.current.move(235)).toBe('Fotosíntesis');
    expect(result.current.item(0)).toBeNull();
  });

  test('no confunde su propia petición con la respuesta', () => {
    const { ch, answer } = channel();
    const { result } = renderHook(() => useGameNames(ch as never));
    answer({ t: 'names' });
    expect(result.current.move(33)).toBe('Placaje');
  });
});
