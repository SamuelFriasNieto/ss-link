// @vitest-environment jsdom
import type { Locale } from '@ss-link/core';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { resetGameNamesForTests } from './testing';
import { useGameNames } from './useGameNames';

beforeEach(resetGameNamesForTests);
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

const withSintesis = () => {
  const moves = Array.from({ length: 300 }, () => '');
  moves[235] = 'Síntesis';
  return { t: 'names', moves, abilities: null, items: ['', 'Master Ball'] };
};

describe('useGameNames', () => {
  test('pide los nombres una vez, y hasta que llegan usa los de la app', () => {
    const { ch, asked } = channel();
    const { result, rerender } = renderHook(() => useGameNames(ch as never, 'es'));
    rerender();
    expect(asked).toEqual([{ t: 'names' }]);
    expect(result.current.move(235)).toBe('Fotosíntesis');
  });

  test('sin los de la ROM, siguen al idioma de la app, que cambia con el juego abierto', () => {
    const { ch } = channel();
    const { result, rerender } = renderHook(({ locale }) => useGameNames(ch as never, locale), { initialProps: { locale: 'es' as Locale } });
    rerender({ locale: 'fr' });
    expect(result.current.move(235)).toBe('Synthèse');
  });

  test('tras la respuesta usa los de la ROM', () => {
    const { ch, answer } = channel();
    const { result } = renderHook(() => useGameNames(ch as never, 'es'));
    answer(withSintesis());
    expect(result.current.move(235)).toBe('Síntesis');
    expect(result.current.item(1)).toBe('Master Ball');
  });

  test('la generación de la ROM llega con los nombres, y si solo cambia ella también se nota', () => {
    const { ch, answer } = channel();
    const { result } = renderHook(() => useGameNames(ch as never, 'es'));
    const items = Array.from({ length: 200 }, (_, i) => `ROM ${i}`);
    answer({ t: 'names', moves: null, abilities: null, items });
    expect(result.current.item(137, 5)).toBe('Carta Inicial');
    answer({ t: 'names', moves: null, abilities: null, items, generation: 5 });
    expect(result.current.item(137, 5)).toBe('ROM 137');
    answer({ t: 'names', moves: null, abilities: null, items: null, generation: 'x' }); // mal formado
    expect(result.current.item(137, 5)).toBe('ROM 137');
  });

  test('acepta los nombres de una ROM de cada generación', () => {
    const { ch, answer } = channel();
    const { result } = renderHook(() => useGameNames(ch as never, 'es'));
    for (const generation of [3, 4, 5, 6] as const) {
      answer({ t: 'names', moves: null, abilities: null, items: ['', `ROM ${generation}`], generation });
      expect(result.current.item(1)).toBe(`ROM ${generation}`);
    }
  });

  test('el eco de su petición y los mensajes mal formados no borran lo bueno', () => {
    const { ch, answer } = channel();
    const { result } = renderHook(() => useGameNames(ch as never, 'es'));
    answer(withSintesis());
    for (const bad of [
      { t: 'names' },
      null,
      'x',
      { t: 'names', moves: 'x' },
      { t: 'names', moves: [1], abilities: null },
      { t: 'names', abilities: [1, 2], items: { a: 1 } },
    ]) {
      answer(bad);
      expect(result.current.move(235)).toBe('Síntesis');
    }
  });

  test('dos a la vez en el mismo canal piden una sola vez', () => {
    const { ch, asked } = channel();
    renderHook(() => [useGameNames(ch as never, 'es'), useGameNames(ch as never, 'es')]);
    renderHook(() => useGameNames(ch as never, 'es'));
    expect(asked).toEqual([{ t: 'names' }]);
  });

  test('un objeto de canal nuevo con los mismos post y on no vuelve a pedir', () => {
    const { ch, asked, answer } = channel();
    const { result, rerender } = renderHook(({ c }) => useGameNames(c as never, 'es'), { initialProps: { c: ch } });
    rerender({ c: { ...ch } });
    rerender({ c: { ...ch } });
    expect(asked).toEqual([{ t: 'names' }]);
    answer(withSintesis()); // escucha en el canal de ahora
    expect(result.current.move(235)).toBe('Síntesis');
  });

  test('al cambiar de canal escucha en el nuevo', () => {
    const a = channel();
    const b = channel();
    const { result, rerender } = renderHook(({ c }) => useGameNames(c as never, 'es'), { initialProps: { c: a.ch } });
    rerender({ c: b.ch });
    a.answer(withSintesis()); // el viejo ya no se escucha
    expect(result.current.move(235)).toBe('Fotosíntesis');
    b.answer(withSintesis());
    expect(result.current.move(235)).toBe('Síntesis');
  });

  test('si quien pidió se desmonta sin respuesta, el siguiente que se monta vuelve a pedir', () => {
    const { ch, asked } = channel();
    renderHook(() => useGameNames(ch as never, 'es')).unmount();
    renderHook(() => useGameNames(ch as never, 'es'));
    expect(asked).toEqual([{ t: 'names' }, { t: 'names' }]);
  });

  test('desmontar y volver a montar mantiene los nombres, sin parpadeo', () => {
    const { ch, answer } = channel();
    const first = renderHook(() => useGameNames(ch as never, 'es'));
    answer(withSintesis());
    first.unmount();
    const second = renderHook(() => useGameNames(ch as never, 'es'));
    expect(second.result.current.move(235)).toBe('Síntesis');
  });

  test('una respuesta igual no repinta; una distinta, sin pedirla, sustituye', () => {
    const { ch, answer } = channel();
    let renders = 0;
    const { result } = renderHook(() => (renders++, useGameNames(ch as never, 'es')));
    answer(withSintesis());
    const [names, count] = [result.current, renders];
    answer(withSintesis());
    expect(renders).toBe(count);
    expect(result.current).toBe(names);
    const other = withSintesis();
    other.moves[235] = 'Otra';
    answer(other);
    expect(result.current.move(235)).toBe('Otra');
  });
});
