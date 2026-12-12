// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { EV_MAX_STAT, IV_MAX, STAR_AXES, StatStar, starPoints } from './StatStar';

afterEach(cleanup);

const evs = { hp: 252, atk: 126, def: 0, spa: 255, spd: 63, spe: 4 };
const R = 100;

/** Distancia al centro de cada pico, en el orden de los ejes. */
const lengths = (points: [number, number][]) => points.map(([x, y]) => Math.round(Math.hypot(x, y) * 100) / 100);
const byStat = (points: [number, number][]) => Object.fromEntries(STAR_AXES.map((a, i) => [a.stat, lengths(points)[i]]));

describe('estrella de stats', () => {
  test('EVs con escala absoluta: 252 llega al extremo, 126 a la mitad y 0 se queda en el centro', () => {
    expect(EV_MAX_STAT).toBe(252);
    expect(byStat(starPoints(evs, EV_MAX_STAT, R))).toEqual({ hp: 100, atk: 50, def: 0, spa: 100, spd: 25, spe: 1.59 });
  });

  test('IVs sobre 31', () => {
    expect(IV_MAX).toBe(31);
    const ivs = { hp: 31, atk: 0, def: 15.5, spa: 31, spd: 31, spe: 31 };
    expect(byStat(starPoints(ivs, IV_MAX, R))).toMatchObject({ hp: 100, atk: 0, def: 50 });
  });

  test('lo que pasa del máximo no se sale del extremo', () => {
    expect(lengths(starPoints({ ...evs, spa: 255 }, EV_MAX_STAT, R))[STAR_AXES.findIndex((a) => a.stat === 'spa')]).toBe(R);
  });

  test('los PS apuntan hacia arriba', () => {
    const [x, y] = starPoints({ hp: 252, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, EV_MAX_STAT, R)[0];
    expect(STAR_AXES[0].stat).toBe('hp');
    expect([Math.round(x), Math.round(y)]).toEqual([0, -R]);
  });

  test('las etiquetas llevan el color de la naturaleza y debajo va el título', () => {
    const { container, getByText } = render(<StatStar title="EVs" values={evs} max={EV_MAX_STAT} up="atk" down="spa" />);
    expect(container.querySelector('.nat-up')?.textContent).toBe('Ata');
    expect(container.querySelector('.nat-down')?.textContent).toBe('AEs');
    expect(getByText('EVs')).toBeTruthy();
  });

  test('con naturaleza neutra ninguna etiqueta lleva color', () => {
    const { container } = render(<StatStar title="EVs" values={evs} max={EV_MAX_STAT} up={null} down={null} />);
    expect(container.querySelector('.nat-up, .nat-down')).toBeNull();
  });
});
