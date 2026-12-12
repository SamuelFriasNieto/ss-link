// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { EncounterMsg } from '../messages';
import { EncounterPanel } from './EncounterPanel';

afterEach(cleanup);

function channel() {
  let cb: (m: EncounterMsg) => void = () => {};
  const ch: UiChannel<EncounterMsg> = { post: () => {}, on: (f) => ((cb = f), { dispose: () => (cb = () => {}) }) };
  return { ch, send: (m: EncounterMsg) => act(() => cb(m)) };
}

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });

describe('panel del rival en combate', () => {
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
    send({ opponents: [hoothoot] });
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
    expect(screen.getByText('Nv. 2 · PS 14/14')).toBeTruthy();
    expect(screen.getByText('Habilidad Vista Lince')).toBeTruthy();
  });

  test('la tarjeta cabe en la columna: las gráficas van debajo de la tabla, no a su lado', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    send({ opponents: [hoothoot] });
    expect(container.querySelectorAll('.mon-card-table .stat-star, .mon-card-table .stat-bars-svg')).toHaveLength(0);
    expect(container.querySelector('.mon-card-charts')).not.toBeNull();
  });

  test('al terminar el combate, desaparece', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    send({ opponents: [hoothoot] });
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });
});
