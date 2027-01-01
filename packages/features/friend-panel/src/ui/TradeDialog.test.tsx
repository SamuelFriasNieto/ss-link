// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { FriendPanelMessage, FriendView, TradePanel } from '../messages';
import { FriendPanel } from './FriendPanel';

afterEach(cleanup);

const mon = (species: number, nickname: string) => partyMon({ pid: species, species, nickname, level: 12, hp: 20, maxHp: 30 });
const pablo: FriendView = { id: 'p1', name: 'Pablo', game: 'SoulSilver', party: [], trade: { reason: null } };

function panel() {
  const listeners = new Set<(m: FriendPanelMessage) => void>();
  const asked: unknown[] = [];
  const ch: UiChannel<FriendPanelMessage> = { post: (m) => void asked.push(m), on: (c) => (listeners.add(c), { dispose: () => void listeners.delete(c) }) };
  render(<FriendPanel locale="es" channel={ch} people={[{ id: 'p1', name: 'Pablo', game: 'SoulSilver' }]} />);
  const show = (trade?: TradePanel, friend = pablo) => act(() => listeners.forEach((cb) => cb({ friends: [friend], trade })));
  return { show, asked };
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const base = { peer: 'p1', token: 'k' };
const choosing: TradePanel = {
  ...base,
  step: 'choosing',
  party: [
    { mon: mon(152, 'Hoja'), blocked: null },
    { mon: mon(16, 'Pío'), blocked: 'Lleva una carta' },
  ],
  chosen: null,
  theirs: null,
  confirmed: false,
  theyConfirmed: false,
  waiting: false,
  busy: null,
};

test('el botón pide, y apagado dice por qué', () => {
  const { show, asked } = panel();
  show();
  fireEvent.click(button('Pablo'));
  fireEvent.click(button('Intercambiar'));
  expect(asked.at(-1)).toEqual({ t: 'trade-ask', id: 'p1' });
  show(undefined, { ...pablo, trade: { reason: 'Pablo: En combate' } });
  expect(button('Intercambiar').disabled).toBe(true);
  expect(screen.getByText('Intercambiar: Pablo: En combate')).toBeTruthy();
});

test('la petición: contestarla o retirarla', () => {
  const { show, asked } = panel();
  show({ ...base, step: 'incoming' });
  expect(screen.getByRole('dialog', { name: 'Pablo quiere intercambiar Pokémon' })).toBeTruthy();
  fireEvent.click(button('Aceptar'));
  expect(asked.at(-1)).toEqual({ t: 'trade-answer', token: 'k', yes: true });
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(asked.at(-1)).toEqual({ t: 'trade-answer', token: 'k', yes: false });
  show({ ...base, step: 'outgoing' });
  fireEvent.click(button('Cancelar petición'));
  expect(asked.at(-1)).toEqual({ t: 'trade-close', token: 'k' });
});

test('elegir uno propio, ver el suyo y aceptar o echarse atrás', () => {
  const { show, asked } = panel();
  show(choosing);
  expect(screen.getByText('Pablo está eligiendo')).toBeTruthy();
  expect(button(/Pío/).disabled).toBe(true);
  expect(screen.getByText('Lleva una carta')).toBeTruthy();
  fireEvent.click(button(/Hoja/));
  expect(asked.at(-1)).toEqual({ t: 'trade-choose', token: 'k', slot: 0 });
  expect(button('Aceptar el cambio').disabled).toBe(true);

  const both: TradePanel = { ...choosing, chosen: 0, theirs: { mon: mon(155, '<b>Brasita</b>'), refused: null } };
  show(both);
  expect(button(/Hoja/).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('<b>Brasita</b>')).toBeTruthy();
  fireEvent.click(button(/Hoja/));
  expect(asked.at(-1)).toEqual({ t: 'trade-choose', token: 'k', slot: null });
  fireEvent.click(button('Aceptar el cambio'));
  expect(asked.at(-1)).toEqual({ t: 'trade-confirm', token: 'k', on: true });

  show({ ...both, confirmed: true });
  expect(screen.getByText('Falta que Pablo acepte')).toBeTruthy();
  fireEvent.click(button('Echarme atrás'));
  expect(asked.at(-1)).toEqual({ t: 'trade-confirm', token: 'k', on: false });
  show({ ...both, theyConfirmed: true });
  expect(screen.getByText('Pablo ha aceptado')).toBeTruthy();
});

test('lo que impide aceptar se dice', () => {
  const { show } = panel();
  const both = { ...choosing, chosen: 0, theirs: { mon: mon(155, 'Brasita'), refused: 'Lleva una carta' } } as TradePanel;
  show(both);
  expect(screen.getByRole('alert').textContent).toBe('Lleva una carta');
  expect(button('Aceptar el cambio').disabled).toBe(true);
  show({ ...both, theirs: null, busy: 'Cierra el menú', waiting: true } as TradePanel);
  expect(screen.getByText('Cierra el menú')).toBeTruthy();
  expect(screen.getByText('Pablo aún está con el cambio anterior')).toBeTruthy();
});

test('mientras se preparan no se puede cerrar; en marcha no hay diálogo, que pararía las teclas', () => {
  const { show, asked } = panel();
  show({ ...base, step: 'preparing' });
  const before = asked.length;
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(asked.length).toBe(before);
  show({ ...base, step: 'trading' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('Intercambiando con Pablo')).toBeTruthy();
});
