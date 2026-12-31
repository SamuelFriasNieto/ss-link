// @vitest-environment jsdom
import type { Locale, UiChannel } from '@ss-link/core';
import type { MapItem } from '@ss-link/family-pokemon';
import { resetGameNamesForTests } from '@ss-link/family-pokemon/ui/testing';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { ItemPanelMessage } from '../messages';
import { ItemPanel } from './ItemPanel';

beforeEach(resetGameNamesForTests);
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const at = (x: number, y: number) => ({ x, y });
const item = (over: Partial<MapItem>): MapItem => ({ kind: 'ball', item: 17, count: 1, taken: false, x: 10, y: 10, ...over });

function show(items: MapItem[], player: { x: number; y: number } | null = at(10, 10), place: string | null = 'Ruta 32', unfold = true, locale: Locale = 'es') {
  const listeners = new Set<(m: ItemPanelMessage) => void>();
  const channel: UiChannel<ItemPanelMessage> = { post: () => undefined, on: (cb) => (listeners.add(cb), { dispose: () => void listeners.delete(cb) }) };
  const { container } = render(<ItemPanel locale={locale} channel={channel} shows={() => undefined} />);
  const send = (m: ItemPanelMessage) => act(() => listeners.forEach((l) => l(m)));
  send({ items, place, at: player });
  const all = screen.queryByRole('button', { name: /Todos los objetos|All items/ });
  const near = () => Array.from(container.querySelectorAll('.near-item'), (e) => e.textContent);
  if (all && unfold) fireEvent.click(all);
  return { send, container, near };
}
const rows = (group: string) =>
  within(screen.getByRole('list', { name: group }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

test('un grupo por clase con los que quedan, el nombre del juego y a cuántos pasos', () => {
  show([
    item({ x: 14, y: 7 }), // 4 a la derecha y 3 arriba
    item({ item: 332, x: 0, y: 10 }),
    item({ item: 4, taken: true }),
    item({ kind: 'gift', item: 81, count: 2, x: null, y: null }),
  ]);
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['En el suelo · quedan 2 de 3', 'Regalos · quedan 1 de 1']);
  expect(rows('En el suelo')).toEqual(['Poción7 pasos arriba a la derecha', 'MT05: Rugido10 pasos a la izquierda', 'Poké Ballcogido']);
  expect(rows('Regalos')).toEqual(['Piedra Lunar ×2regalo']);
});

test('el movimiento de una MT es el de su generación', () => {
  const { send } = show([item({ item: 336 })]); // la MT09
  expect(rows('En el suelo')).toEqual(['MT09: Semilladoraaquí']);
  send({ t: 'names', moves: null, abilities: null, items: null, generation: 6 });
  expect(rows('En el suelo')).toEqual(['MT09: Carga Tóxicaaquí']);
});

test('primero los que quedan y, de ellos, el más cercano; los que no se sabe dónde están, al final', () => {
  show([item({ item: 1, taken: true }), item({ item: 2, x: null, y: null }), item({ item: 3, x: 30 }), item({ item: 4, x: 11 })]);
  expect(rows('En el suelo').map((r) => r?.replace(/\d+ pasos?.*/, ''))).toEqual(['Poké Ball', 'Super Ball', 'Ultra Ball', 'Master Ballcogido']);
});

test.each([
  [at(10, 9), '1 paso arriba'],
  [at(11, 11), '2 pasos abajo a la derecha'],
  [at(10, 14), '4 pasos abajo'],
  [at(5, 15), '10 pasos abajo a la izquierda'],
  [at(2, 3), '15 pasos arriba a la izquierda'],
  [at(40, 11), '31 pasos a la derecha'],
  [at(10, 10), 'aquí'],
])('hacia dónde queda lo que está en %o: %s', ({ x, y }, text) => {
  show([item({ x, y })]);
  expect(rows('En el suelo')).toEqual([`Poción${text}`]);
});

test('sin saber dónde está el jugador no dice hacia dónde', () => {
  show([item({})], null);
  expect(rows('En el suelo')).toEqual(['Poción']);
});

test('los ocultos no dicen qué son hasta que se cogen, salvo que se quiera; y se recuerda', () => {
  const hidden = [item({ kind: 'hidden', x: 10, y: 13 }), item({ kind: 'hidden', item: 4, taken: true })];
  const { container } = show(hidden);
  expect(rows('Ocultos')).toEqual(['???3 pasos abajo', 'Poké Ballcogido']);
  expect(container.innerHTML).not.toContain('Poción');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Nombrar ocultos' }));
  expect(rows('Ocultos')[0]).toBe('Poción3 pasos abajo');
  cleanup();
  show(hidden);
  expect(rows('Ocultos')[0]).toBe('Poción3 pasos abajo');
});

test('sin ocultos no hay casilla; una clase que no conoce sale como «Otros»', () => {
  show([item({ kind: 'trade' as never })]);
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Otros · quedan 1 de 1');
});

test('sin objetos en el mapa, o sin mapa aún, no pinta nada', () => {
  const { container, send } = show([]);
  expect(container.textContent).toBe('');
  send({ reason: 'No hay mapa en marcha' });
  expect(container.textContent).toBe('');
});

test('a la vista, los dos más cercanos de los que quedan, sin decir qué es un oculto; los demás, plegados', () => {
  const items = [item({ x: 30 }), item({ kind: 'hidden', x: 10, y: 13 }), item({ x: 11 }), item({ taken: true })];
  const { near, send } = show(items, at(10, 10), 'Pueblo', false);
  expect(near()).toEqual(['Poción1 paso a la derecha', 'Objeto oculto3 pasos abajo']);
  expect(screen.queryByRole('list')).toBeNull();
  expect(screen.getByRole('button', { name: 'Todos los objetos: quedan 3 de 4' })).toBeTruthy();
  send({ items: [item({ taken: true })], place: 'Pueblo', at: at(10, 10) });
  expect(near()).toEqual([]);
  expect(screen.getByRole('button', { name: 'Todos los objetos: quedan 0 de 1' })).toBeTruthy();
});

test('en francés, una MT dice su movimiento con el espacio que llevan sus dos puntos', () => {
  const { near } = show([item({ item: 328, x: 11 })], at(10, 10), 'Route 32', true, 'fr');
  expect(near()).toEqual(['CT01\u00a0: Mitra-Poing1 pas à droite']);
});

test('en inglés, los grupos, lo que queda y hacia dónde salen en inglés', () => {
  const { near } = show(
    [
      item({ x: 14, y: 7 }),
      item({ x: 11 }),
      item({ taken: true }),
      item({ kind: 'hidden', x: 10, y: 10 }),
      item({ kind: 'gift', x: null, y: null }),
      item({ kind: 'trade' as never, x: null, y: null }),
    ],
    at(10, 10),
    'Route 32',
    true,
    'en',
  );
  expect(near()).toEqual(['Hidden itemhere', expect.stringMatching(/1 step to the right$/)]);
  expect(screen.getByRole('button', { name: 'All items: 5 of 6 left' })).toBeTruthy();
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'On the ground · 2 of 3 left',
    'Hidden · 1 of 1 left',
    'Gifts · 1 of 1 left',
    'Other · 1 of 1 left',
  ]);
  expect(rows('On the ground').slice(1)).toEqual([expect.stringMatching(/7 steps up and to the right$/), expect.stringMatching(/taken$/)]);
  expect(rows('Gifts')[0]).toMatch(/gift$/);
  expect(screen.getByRole('checkbox', { name: 'Name hidden items' })).toBeTruthy();
});

test('las bayas van en su grupo, dicen si no hay y no salen entre los más cercanos', () => {
  const { near } = show([item({ kind: 'berry', item: 149, count: 2, x: 10, y: 11 }), item({ kind: 'berry', item: 150, taken: true }), item({ x: 30 })]);
  expect(rows('Bayas')).toEqual(['Baya Zreza ×21 paso abajo', 'Baya Ataniasin bayas']);
  expect(near()).toHaveLength(1);
  expect(near()[0]).toContain('Poción');
});
