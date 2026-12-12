// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { type MonCard, MonSummary } from './MonSummary';

afterEach(cleanup);

const card: MonCard = {
  species: 163,
  nature: 0,
  form: 0,
  stats: { hp: 14, atk: 6, def: 6, spa: 5, spd: 7, spe: 6 },
  ivs: { hp: 31, atk: 0, def: 10, spa: 20, spd: 5, spe: 31 },
  evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
};
const draw = (mon: MonCard) => render(<MonSummary mon={mon} id="c" chart="star" onChart={() => {}} />);

describe('tarjeta de un Pokémon', () => {
  test('con habilidad, la nombra en español', () => {
    draw({ ...card, ability: 51 });
    expect(screen.getByText('Habilidad Vista Lince')).toBeTruthy();
  });

  test('sin habilidad (lo que llega de un amigo) no hay línea de habilidad', () => {
    draw(card);
    expect(screen.queryByText(/^Habilidad/)).toBeNull();
  });

  test('una habilidad desconocida se dice como número', () => {
    draw({ ...card, ability: 200 });
    expect(screen.getByText('Habilidad #200')).toBeTruthy();
  });

  test('la habilidad es una línea sobre la tabla, no una columna a su lado', () => {
    draw({ ...card, ability: 51 });
    const line = screen.getByText('Habilidad Vista Lince');
    expect(line.parentElement).toBe(screen.getByRole('tooltip'));
    expect(line.nextElementSibling?.className).toBe('mon-card-body');
  });
});
