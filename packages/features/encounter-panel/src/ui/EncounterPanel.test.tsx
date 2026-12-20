// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { resetGameNamesForTests } from '@ss-link/family-pokemon/ui/testing';
import type { PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { EncounterPanelMessage } from '../messages';
import { EncounterPanel } from './EncounterPanel';

beforeEach(resetGameNamesForTests);
afterEach(cleanup);

function channel() {
  const listeners = new Set<(m: EncounterPanelMessage) => void>();
  const asked: EncounterPanelMessage[] = [];
  const ch: UiChannel<EncounterPanelMessage> = { post: (m) => void asked.push(m), on: (f) => (listeners.add(f), { dispose: () => void listeners.delete(f) }) };
  return { ch, asked, send: (m: EncounterPanelMessage) => act(() => listeners.forEach((cb) => cb(m))) };
}

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });
/** Un combate contra ese salvaje, como lo manda la lógica. */
const wild = (mon: PartyMon): EncounterPanelMessage => ({ kind: 'wild', foes: [{ trainer: null, mons: [mon], active: [0], seen: [0] }] });

describe('panel del rival en combate', () => {
  test('contra un entrenador, de momento, no enseña nada (llegará con sus ajustes, #116)', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    send({ kind: 'trainer', foes: [{ trainer: 'NICO', mons: [hoothoot], active: [0], seen: [0] }] });
    expect(container.textContent).toBe('');
  });

  test('unos salvajes en pareja: los dos', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} />);
    const sentret = partyMon({ pid: 3, species: 161, nickname: 'SENTRET', level: 3, hp: 15, maxHp: 15 });
    send({ kind: 'wild', foes: [{ trainer: null, mons: [hoothoot], active: [0], seen: [0] }, { trainer: null, mons: [sentret], active: [0], seen: [0] }] });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Hoothoot salvaje', 'Sentret salvaje']);
  });

  test('sin combate no enseña nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    expect(container.textContent).toBe('');
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });

  test('con un salvaje, su nombre, nivel y tarjeta con la habilidad', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} />);
    send(wild(hoothoot));
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
    expect(screen.getByText('Nv. 2 · PS 14/14')).toBeTruthy();
    expect(screen.getByText('Habilidad Vista Lince')).toBeTruthy();
  });

  test('la tarjeta cabe en la columna: las gráficas van debajo de la tabla, no a su lado', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    send(wild(hoothoot));
    expect(container.querySelectorAll('.mon-card-table .stat-star, .mon-card-table .stat-bars-svg')).toHaveLength(0);
    expect(container.querySelector('.mon-card-charts')).not.toBeNull();
  });

  test('al terminar el combate, desaparece', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    send(wild(hoothoot));
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });

  test('pide los nombres del juego, y con ellos la tarjeta usa el nombre de movimiento de la ROM', () => {
    const { ch, asked, send } = channel();
    render(<EncounterPanel channel={ch} />);
    expect(asked).toEqual([{ t: 'names' }]);
    const moves = Array.from({ length: 40 }, () => '');
    moves[33] = 'Embestida ROM';
    send(wild({ ...hoothoot, moves: [{ id: 33, pp: 35 }] }));
    send({ t: 'names', moves, abilities: null, items: null });
    expect(screen.getByText('Embestida ROM')).toBeTruthy();
  });

  test('unos nombres que llegan no borran al rival ni rompen el panel', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} />);
    send(wild(hoothoot));
    send({ t: 'names', moves: null, abilities: null, items: null });
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
  });

  test('unos nombres antes que ningún mensaje del combate no enseñan nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    send({ t: 'names', moves: null, abilities: null, items: null });
    expect(container.textContent).toBe('');
  });
});
