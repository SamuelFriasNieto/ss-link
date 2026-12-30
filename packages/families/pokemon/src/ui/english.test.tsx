// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { partyMon } from '../testing';
import { MonFieldsPicker } from './MonFieldsPicker';
import { MonSheet } from './MonSheet';
import { PartyList } from './PartyList';
import { Person } from './Person';
import { PokeBallMark } from './PokeBallMark';
import { resetGameNamesForTests } from './testing';

beforeEach(resetGameNamesForTests);
afterEach(cleanup);

/** Un canal al que se le puede contestar. */
function channel() {
  const listeners = new Set<(m: unknown) => void>();
  return {
    post: () => {},
    on: (cb: (m: unknown) => void) => (listeners.add(cb), { dispose: () => void listeners.delete(cb) }),
    send: (m: unknown) => act(() => listeners.forEach((cb) => cb(m))),
  };
}
const mon = partyMon({ pid: 1, species: 156, nickname: 'Brasa', level: 22, hp: 50, maxHp: 58, nature: 3 });
const egg = partyMon({ pid: 2, species: 74, nickname: 'HUEVO', level: 1, hp: 0, maxHp: 0, egg: true });
const learned = { id: 33, level: 30, type: 'water', category: 'special', power: 40, accuracy: 100, pp: 35, description: '' };
/** Letras que solo salen en español. */
const SPANISH = /[áéíóúñ¿¡]|Nv\.|\bPS\b/i;

test('un equipo y sus tarjetas, en inglés', () => {
  const ch = channel();
  render(<PartyList locale="en" mons={[mon, egg]} channel={ch} learnsets={ch} evYield />);
  expect(screen.getByRole('meter', { name: 'HP 50 of 58' })).toBeTruthy();
  expect(screen.getByText('Egg')).toBeTruthy();
  const row = screen.getByText('Brasa').closest('li')!;
  fireEvent.mouseEnter(row);
  const tip = screen.getByRole('tooltip');
  for (const text of ['Nature', 'Adamant', 'EV yield', 'Speed', 'Click: see moves', 'Fire']) expect(within(tip).getAllByText(text).length).toBeGreaterThan(0);
  expect(tip.textContent).not.toMatch(SPANISH);

  fireEvent.click(row, { detail: 1 });
  const card = screen.getByRole('dialog');
  expect(within(card).getByText('Reading the moves…')).toBeTruthy();
  ch.send({ t: 'learnset', species: 156, form: mon.form, moves: [learned, { ...learned, level: 5 }] });
  for (const text of ['Moves', 'Lv. 30', 'Water', 'Category', 'Special', 'Show earlier ones (1)']) expect(within(card).getByText(text)).toBeTruthy();
  expect(within(card).getByRole('button', { name: 'Close' })).toBeTruthy();
  expect(card.textContent).not.toMatch(SPANISH);
});

test('la ficha del salvaje, en inglés', () => {
  render(<MonSheet locale="en" mon={mon} level={22} learnsets={channel()} evYield />);
  expect(screen.getByRole('meter', { name: 'Sp. Atk IV' })).toBeTruthy();
  expect(screen.getByText('All stats')).toBeTruthy();
  expect(screen.getByText('Moves it learns')).toBeTruthy();
  expect(document.body.textContent).not.toMatch(SPANISH);
});

test('una persona, las casillas y la marca de la Pokédex, en inglés', () => {
  render(
    <>
      <Person locale="en" name="Ana" mons={[mon, egg]} />
      <MonFieldsPicker locale="en" hidden={[]} onChange={() => {}} />
      <PokeBallMark locale="en" dex="caught" />
    </>,
  );
  expect(screen.getByTitle('Brasa, Lv. 22')).toBeTruthy();
  expect(screen.getByTitle('Egg')).toBeTruthy();
  expect(screen.getAllByRole('checkbox').map((b) => b.parentElement!.textContent)).toEqual([
    'Level',
    'Item',
    'HP',
    'Types',
    'Nature',
    'Ability',
    'Stats',
    'IVs',
    'EVs',
    'Moves',
  ]);
  expect(screen.getByRole('img', { name: 'Caught' })).toBeTruthy();
});
