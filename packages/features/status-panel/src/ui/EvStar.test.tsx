// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { EV_MAX_STAT, EvStar, evStarPoints, STAR_AXES } from './EvStar';

afterEach(cleanup);

const evs = { hp: 252, atk: 126, def: 0, spa: 255, spd: 63, spe: 4 };
const R = 100;

/** Distancia al centro de cada pico, en el orden de los ejes. */
const lengths = (points: [number, number][]) => points.map(([x, y]) => Math.round(Math.hypot(x, y) * 100) / 100);

describe('estrella de EVs', () => {
  test('escala absoluta: 252 llega al extremo, 126 a la mitad y 0 se queda en el centro', () => {
    const byStat = Object.fromEntries(STAR_AXES.map((a, i) => [a.stat, lengths(evStarPoints(evs, R))[i]]));
    expect(EV_MAX_STAT).toBe(252);
    expect(byStat).toEqual({ hp: 100, atk: 50, def: 0, spa: 100, spd: 25, spe: 1.59 });
  });

  test('más de 252 no se sale del extremo', () => {
    expect(lengths(evStarPoints({ ...evs, spa: 255 }, R))[STAR_AXES.findIndex((a) => a.stat === 'spa')]).toBe(R);
  });

  test('los PS apuntan hacia arriba', () => {
    const [x, y] = evStarPoints({ hp: 252, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, R)[0];
    expect(STAR_AXES[0].stat).toBe('hp');
    expect([Math.round(x), Math.round(y)]).toEqual([0, -R]);
  });

  test('las etiquetas llevan el color de la naturaleza y debajo va el total', () => {
    const { container, getByText } = render(<EvStar evs={evs} up="atk" down="spa" />);
    expect(container.querySelector('.nat-up')?.textContent).toBe('Ata');
    expect(container.querySelector('.nat-down')?.textContent).toBe('AEs');
    expect(getByText('EVs 700/510')).toBeTruthy();
  });

  test('con naturaleza neutra ninguna etiqueta lleva color', () => {
    const { container } = render(<EvStar evs={evs} up={null} down={null} />);
    expect(container.querySelector('.nat-up, .nat-down')).toBeNull();
  });
});
