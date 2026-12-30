// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { resetGameNamesForTests } from '@ss-link/family-pokemon/ui/testing';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { DuoPanel, FriendPanelMessage, FriendPanelMsg, FriendView } from '../messages';
import { BattleSettings, FriendPanel } from './FriendPanel';

beforeEach(resetGameNamesForTests);
afterEach(cleanup);

function start(settings = false) {
  const listeners = new Set<(m: FriendPanelMessage) => void>();
  const ch: UiChannel<FriendPanelMessage> = { post: () => {}, on: (c) => (listeners.add(c), { dispose: () => void listeners.delete(c) }) };
  const view = render(
    settings ? <BattleSettings locale="en" channel={ch} /> : <FriendPanel locale="en" channel={ch} people={[{ id: 'p1', name: 'Pablo', game: null }]} />,
  );
  return { ...view, send: (m: FriendPanelMessage) => act(() => listeners.forEach((cb) => cb(m))) };
}
/** Lo que solo sale en español. «Pokémon» lleva tilde en los dos. */
const SPANISH = /[áíóúñ¿¡]|\b(de|la|el|los|tu|con|sin|un|una|pareja|combate)\b/i;
const all = () => document.body.textContent + Array.from(document.querySelectorAll('[aria-label]'), (e) => e.getAttribute('aria-label')).join(' ');
const options = { wager: 12500, exp: true, double: false };
const pablo: FriendView = {
  id: 'p1',
  name: 'Pablo',
  game: 'SoulSilver',
  party: [],
  duo: { state: 'none' },
  challenge: { reason: null, max: 12500, double: false },
};
const panel = (duo: Partial<DuoPanel> = {}, friend: Partial<FriendView> = {}): FriendPanelMsg => ({
  friends: [{ ...pablo, ...friend }],
  duo: { asked: null, partner: { name: 'Pablo', here: true }, ...duo },
});

test('un amigo abierto, con todo lo que se puede hacer con él, en inglés', () => {
  const { send } = start();
  expect(screen.getByText('No game')).toBeTruthy();
  send(
    panel(
      { partner: { name: 'Pablo', here: true, always: true, noBattles: 'Because.' }, pending: ['Violet City'], awaits: { names: [], join: true } },
      { duo: { state: 'partner' }, place: 'Route 31' },
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Pablo' }));
  for (const text of [
    'your partner',
    'Challenge',
    'End partnership',
    'No duo battles. Because.',
    'Playing SoulSilver',
    'No Pokémon on the team',
    'Join from here',
    'To continue the story, go into Violet City and come back out.',
  ])
    expect(screen.getByText(text)).toBeTruthy();
  expect(all()).not.toMatch(SPANISH);
  fireEvent.click(screen.getByText('End partnership'));
  expect(screen.getByRole('dialog', { name: 'End your partnership with Pablo?' })).toBeTruthy();
  expect(all()).not.toMatch(SPANISH);
});

test.each<[string, FriendPanelMsg]>([
  ['Play the story together?', panel({ asked: { id: 'p1', name: 'Pablo' } })],
  ['Duo battle!', panel({ battle: { state: 'asked', names: ['Falkner', 'Bugsy'] } })],
  ['Waiting for Pablo', panel({ battle: { state: 'waiting', coming: false, later: true } })],
  ['Waiting for Pablo', panel({ battle: { state: 'waiting', coming: true } })],
  ['Challenge Pablo', { ...panel(), dialog: { peer: 'p1', step: 'options' } }],
  ['Pablo wants to battle', { ...panel(), dialog: { peer: 'p1', step: 'incoming', options, token: 't' } }],
  ['Waiting for Pablo', { ...panel(), dialog: { peer: 'p1', step: 'outgoing', options, token: 't' } }],
])('el diálogo «%s», en inglés', (title, msg) => {
  const { send } = start();
  send(msg);
  expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
  expect(all()).not.toMatch(SPANISH);
});

test('la explicación antes de pedir la historia en pareja, en inglés', () => {
  const { send } = start();
  send({ friends: [pablo] });
  fireEvent.click(screen.getByRole('button', { name: 'Pablo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Story together' }));
  expect(screen.getByRole('dialog', { name: 'Play the story together with Pablo?' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ask' })).toBeTruthy();
  expect(screen.getByLabelText("Don't show this again")).toBeTruthy();
  expect(all()).not.toMatch(SPANISH);
});

test('el dinero se escribe como en cada idioma', () => {
  const { send } = start();
  send({ ...panel(), dialog: { peer: 'p1', step: 'incoming', options, token: 't' } });
  expect(screen.getByText('For ₽12,500 · With Exp. Points · Single battle')).toBeTruthy();
});

test('los movimientos que puede olvidar se llaman como en la ROM', () => {
  const { send } = start();
  const moves = Object.assign(
    Array.from({ length: 236 }, () => ''),
    { 33: 'Tackle', 75: 'Razor Leaf', 77: 'PoisonPowder', 115: 'Reflect', 235: 'Synthesis' },
  );
  send({ t: 'names', moves, abilities: null, items: null });
  send(panel({ battle: { state: 'move', pokemon: 'BAYLEEF', move: 115, knows: [33, 235, 75, 77] } }));
  expect(screen.getByRole('dialog', { name: 'BAYLEEF wants to learn Reflect' })).toBeTruthy();
  for (const name of ['Tackle', 'Synthesis', 'Razor Leaf', 'PoisonPowder', "Don't learn Reflect"]) expect(screen.getByRole('button', { name })).toBeTruthy();
  expect(all()).not.toMatch(SPANISH);
});

test('los ajustes de los combates, en inglés', () => {
  const settings = { difficulty: 'Hard', bosses: 2, trainers: null } as const;
  const { send } = start(true);
  send({ friends: [], solo: settings });
  expect(screen.getByText('Solo battles')).toBeTruthy();
  expect(screen.getByLabelText('Explain what is shared before asking')).toBeTruthy();
  expect(all()).not.toMatch(SPANISH);
  send(panel({ partner: { name: 'Pablo', here: true, settings } }));
  expect(screen.getByText('Duo battles')).toBeTruthy();
  expect(all()).not.toMatch(SPANISH);
});
