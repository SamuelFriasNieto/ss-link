// @vitest-environment jsdom
// Lo que en francés no es solo otro texto: las especies tienen otro nombre, y las listas de la app también están en francés.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { partyMon } from '../testing';
import { toWirePartyMon } from '../wire';
import { MonSheet } from './MonSheet';
import { PartyList } from './PartyList';
import { resetGameNamesForTests } from './testing';

beforeEach(resetGameNamesForTests);
afterEach(cleanup);

const silent = { post: () => {}, on: () => ({ dispose: () => {} }) };
const mon = partyMon({ pid: 1, species: 156, nickname: 'Brasa', level: 22, hp: 50, maxHp: 58, nature: 3, ability: 66, item: 234, moves: [{ id: 33, pp: 35 }] });

test('un equipo y su tarjeta, antes de que lleguen los nombres de la ROM', () => {
  const { details: _, ...older } = toWirePartyMon({ ...mon, nickname: 'Ceniza' }); // el de una app anterior no trae tarjeta
  render(<PartyList locale="fr" mons={[mon, older]} channel={silent} learnsets={silent} evYield />);
  expect(screen.getByText('Ceniza').closest('li')!.title).toBe('Ceniza (Feurisson) · N.\u00a022 · PV 50/58');
  const row = screen.getByText('Brasa').closest('li')!;
  fireEvent.mouseEnter(row);
  const tip = screen.getByRole('tooltip');
  for (const text of ['Feurisson, N. 22', 'Rigide', 'Brasier', 'Restes', 'Charge', 'Vitesse'])
    expect(within(tip).getAllByText(text).length, text).toBeGreaterThan(0);
  fireEvent.click(row, { detail: 1 });
  expect(within(screen.getByRole('dialog')).getByText('Feurisson, N. 22')).toBeTruthy();
});

test('la ficha del salvaje, sin los nombres de la ROM', () => {
  render(<MonSheet locale="fr" mon={mon} level={22} learnsets={silent} />);
  expect(screen.getByRole('list', { name: 'IV' })).toBeTruthy();
  expect(screen.getByText('Brasier')).toBeTruthy();
  expect(screen.getByText('Charge')).toBeTruthy();
});
