// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { MonCard } from './MonSummary';
import { CHART_STORAGE_KEY, PartyList, type PartyListItem, useChartKind } from './PartyList';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const card: MonCard = {
  species: 160,
  nature: 3,
  form: 0,
  stats: { hp: 231, atk: 185, def: 142, spa: 98, spd: 120, spe: 160 },
  ivs: { hp: 31, atk: 28, def: 20, spa: 15, spd: 31, spe: 31 },
  evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
};

const items: PartyListItem[] = [
  { key: 'a', label: 'Gator (Feraligatr) Nv. 50', card },
  { key: 'b', label: 'Huevo', card: null },
];

describe('lista de un equipo con su tarjeta', () => {
  test('cada Pokémon es su texto; al pasar el ratón sale su tarjeta', () => {
    render(<PartyList items={items} />);
    fireEvent.mouseEnter(screen.getByText('Gator (Feraligatr) Nv. 50').closest('li')!);
    expect(within(screen.getByRole('tooltip')).getByText('Naturaleza Firme')).toBeTruthy();
  });

  test('un Pokémon sin tarjeta (un huevo, o de una versión anterior de la app) no la enseña', () => {
    render(<PartyList items={items} />);
    const egg = screen.getByText('Huevo').closest('li')!;
    fireEvent.mouseEnter(egg);
    fireEvent.focus(egg);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('la elección de estrella o barras es la misma en todas las listas, y se guarda con la clave de siempre', () => {
    render(
      <>
        <PartyList items={[items[0]]} />
        <PartyList items={[{ ...items[0], key: 'c', label: 'De un amigo' }]} />
      </>,
    );
    fireEvent.mouseEnter(screen.getByText('Gator (Feraligatr) Nv. 50').closest('li')!);
    fireEvent.click(within(screen.getByRole('tooltip')).getByRole('button', { name: 'Barras' }));
    expect(CHART_STORAGE_KEY).toBe('status-panel.chart'); // la que ya usa la versión publicada
    expect(localStorage.getItem(CHART_STORAGE_KEY)).toBe('bars');

    fireEvent.mouseLeave(screen.getByText('Gator (Feraligatr) Nv. 50').closest('li')!);
    fireEvent.mouseEnter(screen.getByText('De un amigo').closest('li')!);
    expect(
      within(screen.getByRole('tooltip')).getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  test('si el almacenamiento falla, se usan las estrellas y elegir sigue funcionando', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('sin almacenamiento');
      },
    });
    try {
      vi.resetModules(); // la elección se recuerda en el módulo: uno nuevo, sin lo elegido en otros tests
      const { PartyList: FreshList } = await import('./PartyList');
      render(<FreshList items={[items[0]]} />);
      fireEvent.mouseEnter(screen.getByText('Gator (Feraligatr) Nv. 50').closest('li')!);
      const tooltip = screen.getByRole('tooltip');
      expect(within(tooltip).getByRole('button', { name: 'Estrella' }).getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(within(tooltip).getByRole('button', { name: 'Barras' }));
      expect(
        within(screen.getByRole('tooltip')).getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed'),
      ).toBe('true');
    } finally {
      Object.defineProperty(window, 'localStorage', original);
    }
  });
});

test('useChartKind comparte la elección con las listas', () => {
  function Probe() {
    const [chart, setChart] = useChartKind();
    return <button onClick={() => setChart('bars')}>{'elegida:' + chart}</button>;
  }
  render(
    <>
      <Probe />
      <PartyList items={[items[0]]} />
    </>,
  );
  // La elección de otros tests persiste en el módulo: se parte de estrella para que el cambio a barras se note.
  fireEvent.mouseEnter(screen.getByText('Gator (Feraligatr) Nv. 50').closest('li')!);
  fireEvent.click(within(screen.getByRole('tooltip')).getByRole('button', { name: 'Estrella' }));
  expect(within(screen.getByRole('tooltip')).getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: /^elegida:/ }));
  fireEvent.mouseEnter(screen.getByText('Gator (Feraligatr) Nv. 50').closest('li')!);
  expect(within(screen.getByRole('tooltip')).getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed')).toBe('true');
});
