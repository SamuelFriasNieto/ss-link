// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import type { MapItem } from '@ss-link/family-pokemon';
import { resetGameNamesForTests, testSlot } from '@ss-link/family-pokemon/ui/testing';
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

function show(items: MapItem[], player: { x: number; y: number } | null = at(10, 10), place: string | null = 'Ruta 32', open = true) {
  const listeners = new Set<(m: ItemPanelMessage) => void>();
  const channel: UiChannel<ItemPanelMessage> = { post: () => undefined, on: (cb) => (listeners.add(cb), { dispose: () => void listeners.delete(cb) }) };
  const { container } = render(<ItemPanel channel={channel} slot={testSlot(open).slot} />);
  const send = (m: ItemPanelMessage) => act(() => listeners.forEach((l) => l(m)));
  send({ items, place, at: player });
  return { send, container };
}
const rows = (group: string) => within(screen.getByRole('list', { name: group })).getAllByRole('listitem').map((li) => li.textContent);

test('un grupo por clase con los que quedan, el nombre del juego y a cuántos pasos', () => {
  show([
    item({ x: 14, y: 7 }), // 4 a la derecha y 3 arriba
    item({ item: 332, x: 0, y: 10 }),
    item({ item: 4, taken: true }),
    item({ kind: 'gift', item: 81, count: 2, x: null, y: null }),
  ]);
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Objetos · Ruta 32');
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['En el suelo · quedan 2 de 3', 'Regalos · quedan 1 de 1']);
  expect(rows('En el suelo')).toEqual(['Poción↗ 7 pasos', 'MT05: Rugido← 10 pasos', 'Poké Ballcogido']);
  expect(rows('Regalos')).toEqual(['Piedra Lunar ×2regalo']);
});

test('primero los que quedan y, de ellos, el más cercano; los que no se sabe dónde están, al final', () => {
  show([item({ item: 1, taken: true }), item({ item: 2, x: null, y: null }), item({ item: 3, x: 30 }), item({ item: 4, x: 11 })]);
  expect(rows('En el suelo').map((r) => r?.replace(/ ?[↗→].*/, ''))).toEqual(['Poké Ball', 'Super Ball', 'Ultra Ball', 'Master Ballcogido']);
});

test.each([
  [at(10, 9), '↑ 1 paso'],
  [at(11, 11), '↘ 2 pasos'],
  [at(10, 14), '↓ 4 pasos'],
  [at(5, 15), '↙ 10 pasos'],
  [at(2, 3), '↖ 15 pasos'],
  [at(40, 11), '→ 31 pasos'],
  [at(10, 10), 'aquí'],
])('la flecha hacia %o: %s', ({ x, y }, text) => {
  show([item({ x, y })]);
  expect(rows('En el suelo')).toEqual([`Poción${text}`]);
});

test('sin saber dónde está el jugador no hay flecha', () => {
  show([item({})], null);
  expect(rows('En el suelo')).toEqual(['Poción']);
});

test('los ocultos no dicen qué son hasta que se cogen, salvo que se quiera; y se recuerda', () => {
  const hidden = [item({ kind: 'hidden', x: 10, y: 13 }), item({ kind: 'hidden', item: 4, taken: true })];
  const { container } = show(hidden);
  expect(rows('Ocultos')).toEqual(['???↓ 3 pasos', 'Poké Ballcogido']);
  expect(container.innerHTML).not.toContain('Poción');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Nombrar ocultos' }));
  expect(rows('Ocultos')[0]).toBe('Poción↓ 3 pasos');
  cleanup();
  show(hidden);
  expect(rows('Ocultos')[0]).toBe('Poción↓ 3 pasos');
});

test('sin ocultos no hay casilla; una clase que no conoce sale como «Otros»', () => {
  show([item({ kind: 'trade' as never })]);
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Otros · quedan 1 de 1');
});

test('un mapa sin objetos lo dice; sin mapa aún, no pinta nada', () => {
  const { container } = show([]);
  expect(container.textContent).toBe('Objetos · Ruta 32Aquí no hay objetos.');
  cleanup();
  const other = show([]);
  other.send({ reason: 'No hay mapa en marcha' });
  expect(other.container.textContent).toBe('');
});

test('en la tira, solo el más cercano de los que quedan, sin decir qué es un oculto', () => {
  const { container, send } = show([item({ x: 30 }), item({ kind: 'hidden', x: 10, y: 13 }), item({ taken: true })], at(10, 10), 'Pueblo', false);
  expect(container.textContent).toBe('Objeto oculto ↓ 3 pasos');
  send({ items: [item({ taken: true })], place: 'Pueblo', at: at(10, 10) });
  expect(container.textContent).toBe('');
});
