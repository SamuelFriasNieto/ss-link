// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { StatusMsg } from '../messages';
import { StatusPanel } from './StatusPanel';

afterEach(cleanup);

/** Canal falso: `send` simula un mensaje que llega de la lógica del motor. */
function channel() {
  let cb: (m: StatusMsg) => void = () => {};
  const ch: UiChannel<StatusMsg> = { post: () => {}, on: (f) => ((cb = f), { dispose: () => (cb = () => {}) }) };
  return { ch, send: (m: StatusMsg) => act(() => cb(m)) };
}

const mon = (nickname: string, species: number) => ({ pid: 1, species, nickname, level: 5, hp: 18, maxHp: 20 });

test('muestra mapa, posición y equipo como en la fase 1', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} />);
  send({ position: { world: 'johto', mapId: 60, x: 695, y: 399 }, party: { mons: [mon('CHIKORITA', 152)], source: 'engine' } });
  expect(screen.getByText('Mapa 60 · X 695 · Y 399')).toBeTruthy();
  expect(screen.getByText('CHIKORITA (Chikorita) Nv. 5 — PS 18/20')).toBeTruthy();
  expect(screen.queryByText(/automáticamente/)).toBeNull();
});

test('marca el equipo encontrado buscando en la memoria', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} />);
  send({ position: { world: 'johto', mapId: 1, x: 1, y: 1 }, party: { mons: [mon('Fuego', 155)], source: 'scan' } });
  expect(screen.getByText('equipo encontrado automáticamente')).toBeTruthy();
});

test('muestra los motivos cuando algo no está disponible', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} />);
  send({ position: { reason: 'No hay datos para esta versión (IPGE)' }, party: { reason: 'Todavía no hay equipo' } });
  expect(screen.getByText('No hay datos para esta versión (IPGE)')).toBeTruthy();
  expect(screen.getByText('Todavía no hay equipo')).toBeTruthy();
});

test('no interpreta HTML en los motes', () => {
  const { ch, send } = channel();
  const { container } = render(<StatusPanel channel={ch} />);
  send({ position: { world: 'johto', mapId: 1, x: 1, y: 1 }, party: { mons: [mon('<b>x</b>', 1)], source: 'engine' } });
  expect(container.querySelector('b')).toBeNull();
});

test('antes del primer mensaje, espera sin errores', () => {
  const { ch } = channel();
  render(<StatusPanel channel={ch} />);
  expect(screen.getByText(/Esperando/)).toBeTruthy();
});
