// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { MonField } from '../mon-fields';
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
const draw = (mon: MonCard, hidden?: MonField[], layout?: 'beside' | 'inline') =>
  render(<MonSummary mon={mon} id="c" chart="star" onChart={() => {}} hidden={hidden} layout={layout} />);

describe('tarjeta de un Pokémon', () => {
  test('con los nombres de la ROM, la habilidad y los movimientos salen con ellos', () => {
    const names = { move: (id: number) => `Mov${id}`, ability: (id: number) => `Hab${id}`, item: () => null };
    render(<MonSummary mon={{ ...card, ability: 51, moves: [{ id: 33, pp: 35 }] }} id="c" chart="star" onChart={() => {}} names={names} />);
    expect(screen.getByText('Habilidad Hab51')).toBeTruthy();
    expect(screen.getByText('Mov33')).toBeTruthy();
  });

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

describe('tarjeta en su sitio (layout inline), para una columna estrecha', () => {
  const drawInline = (chart: 'star' | 'bars') =>
    render(<MonSummary mon={card} id="c" chart={chart} onChart={() => {}} layout="inline" />);

  test('por defecto, las estrellas van en la tabla, al lado de las estadísticas', () => {
    const { container } = draw(card);
    expect(container.querySelectorAll('table .stat-star')).toHaveLength(2);
  });

  test('las estrellas van debajo de la tabla, no en ella, cada una con su título', () => {
    const { container } = drawInline('star');
    expect(container.querySelectorAll('.mon-card-table .stat-star')).toHaveLength(0);
    const charts = container.querySelector('.mon-card-charts')!;
    expect(charts.querySelectorAll('.stat-star')).toHaveLength(2);
    expect(Array.from(charts.querySelectorAll('figcaption'), (c) => c.textContent)).toEqual(['EVs', 'IVs']);
  });

  test('las barras van debajo de la tabla, una fila por estadística', () => {
    const { container } = drawInline('bars');
    expect(container.querySelectorAll('.mon-card-table .stat-bars-svg')).toHaveLength(0);
    const charts = container.querySelector('.mon-card-charts')!;
    expect(charts.querySelectorAll('.stat-bars-svg')).toHaveLength(6);
    expect(Array.from(charts.querySelectorAll('th[scope="row"]'), (c) => c.textContent)).toEqual([
      'PS',
      'Ataque',
      'Defensa',
      'At. Esp.',
      'Def. Esp.',
      'Velocidad',
    ]);
  });

  test('la tabla solo tiene sus cinco columnas de números y nombres', () => {
    const { container } = drawInline('bars');
    const header = container.querySelectorAll('.mon-card-table thead tr:last-child th');
    expect(Array.from(header, (h) => h.textContent)).toEqual(['Est.', 'Base', 'Valor', 'IV', 'EV']);
  });
});

describe('movimientos', () => {
  test('salen con su nombre en español y sus PP, en su orden', () => {
    draw({ ...card, moves: [{ id: 33, pp: 35 }, { id: 45, pp: 40 }] });
    const list = screen.getByRole('list', { name: 'Movimientos' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Placaje PP 35', 'Gruñido PP 40']);
  });

  test('un movimiento desconocido se dice como número', () => {
    draw({ ...card, moves: [{ id: 999, pp: 5 }] });
    expect(screen.getByRole('list', { name: 'Movimientos' }).textContent).toContain('#999');
  });

  test('sin movimientos (lo que llega de un amigo), no hay sección', () => {
    draw(card);
    expect(screen.queryByRole('list', { name: 'Movimientos' })).toBeNull();
  });
});

describe('qué datos se ocultan', () => {
  const full: MonCard = { ...card, ability: 51, nature: 1, moves: [{ id: 33, pp: 35 }] }; // 1: Huraña, sube Ataque y baja Defensa
  const headers = () => screen.queryAllByRole('columnheader').map((h) => h.textContent);

  test('sin `hidden`, todo, como hasta ahora', () => {
    draw(full);
    expect(headers()).toEqual(expect.arrayContaining(['Est.', 'Base', 'Valor', 'IV', 'EV']));
    expect(screen.getByText(/^Naturaleza/)).toBeTruthy();
    expect(screen.getByText(/^Habilidad/)).toBeTruthy();
  });

  test('sin naturaleza no se dice ni se colorea', () => {
    const { container } = draw(full, ['nature']);
    expect(screen.queryByText(/^Naturaleza/)).toBeNull();
    expect(container.querySelector('.nat-up, .nat-down')).toBeNull();
  });

  test('sin naturaleza ni gráficas no queda la fila vacía; con gráficas, sí (lleva el interruptor)', () => {
    const sin = draw(full, ['nature', 'ivs', 'evs']);
    expect(sin.container.querySelector('.chart-row')).toBeNull();
    cleanup();
    const con = draw(full, ['nature']);
    expect(con.container.querySelector('.chart-row')).not.toBeNull();
  });

  test('sin habilidad no hay línea', () => {
    draw(full, ['ability']);
    expect(screen.queryByText(/^Habilidad/)).toBeNull();
  });

  test('sin estadísticas se van Base y Valor', () => {
    draw(full, ['stats']);
    expect(headers()).not.toContain('Base');
    expect(headers()).not.toContain('Valor');
    expect(headers()).toContain('IV');
  });

  test('sin IVs se van su columna y su estrella; con la otra, el interruptor sigue', () => {
    const { container } = draw(full, ['ivs']);
    expect(headers()).not.toContain('IV');
    expect(headers()).toContain('EV');
    expect(container.querySelector('.star-ivs')).toBeNull();
    expect(container.querySelector('.star-evs')).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Gráfica de IVs y EVs' })).toBeTruthy();
  });

  test('sin IVs ni EVs no hay gráficas ni interruptor', () => {
    const { container } = draw(full, ['ivs', 'evs'], 'inline');
    expect(screen.queryByRole('group', { name: 'Gráfica de IVs y EVs' })).toBeNull();
    expect(container.querySelector('.star-ivs, .star-evs, .stat-bars-svg')).toBeNull();
  });

  test('sin estadísticas, IVs ni EVs no hay tabla', () => {
    draw(full, ['stats', 'ivs', 'evs']);
    expect(screen.queryByRole('table')).toBeNull();
  });

  test('sin movimientos no hay sección', () => {
    draw(full, ['moves']);
    expect(screen.queryByRole('list', { name: 'Movimientos' })).toBeNull();
  });

  test('con una sola de IV y EV, la leyenda de las barras dice solo esa', () => {
    for (const layout of ['beside', 'inline'] as const) {
      const { container } = render(<MonSummary mon={full} id="c" chart="bars" onChart={() => {}} hidden={['ivs']} layout={layout} />);
      expect(Array.from(container.querySelectorAll('.bars-legend')).map((l) => l.textContent)).toEqual(['EV']);
      cleanup();
      const ivs = render(<MonSummary mon={full} id="c" chart="bars" onChart={() => {}} hidden={['evs']} layout={layout} />);
      expect(Array.from(ivs.container.querySelectorAll('.bars-legend')).map((l) => l.textContent)).toEqual(['IV']);
      cleanup();
    }
  });

  test('sin estadísticas, la naturaleza va en su línea, sobre la tabla: en la columna de los nombres la ensancharía', () => {
    const { container } = draw(full, ['stats']);
    expect(container.querySelector('p.mon-card-nature')?.textContent).toMatch(/^Naturaleza/);
    expect(container.querySelector('td.mon-card-nature')?.textContent ?? '').toBe('');
  });

  /** El ancho de cada fila de la tabla en columnas, contando los `colSpan` y las celdas que bajan de filas anteriores (`rowSpan`). */
  function rowWidths(table: HTMLTableElement): number[] {
    const carried: number[] = []; // por cada fila futura, las columnas que ya ocupa una celda de arriba
    return Array.from(table.rows).map((row, r) => {
      let width = carried[r] ?? 0;
      for (const cell of Array.from(row.cells)) {
        width += cell.colSpan;
        for (let k = 1; k < cell.rowSpan; k++) carried[r + k] = (carried[r + k] ?? 0) + cell.colSpan;
      }
      return width;
    });
  }

  test('las filas de la tabla tienen todas el mismo número de columnas, se oculte lo que se oculte', () => {
    const optional: MonField[] = ['nature', 'stats', 'ivs', 'evs'];
    for (let mask = 0; mask < 1 << optional.length; mask++) {
      const hidden = optional.filter((_, i) => mask & (1 << i));
      for (const layout of ['beside', 'inline'] as const) {
        for (const chart of ['star', 'bars'] as const) {
          const { container } = render(<MonSummary mon={full} id="c" chart={chart} onChart={() => {}} hidden={hidden} layout={layout} />);
          for (const table of Array.from(container.querySelectorAll('table'))) {
            const widths = rowWidths(table);
            expect(new Set(widths), `${hidden.join(',') || 'nada'} · ${layout} · ${chart}: ${widths.join(' ')}`).toHaveLength(1);
          }
          cleanup();
        }
      }
    }
  });
});

describe('los puntos de esfuerzo que da al derrotarlo', () => {
  const feraligatr: MonCard = { ...card, species: 160 };
  const line = () => screen.queryByText(/^PE al derrotarlo/);

  test('con `evYield`, una línea con los de su especie', () => {
    render(<MonSummary mon={feraligatr} id="c" chart="star" onChart={() => {}} evYield />);
    expect(line()?.textContent).toBe('PE al derrotarlo: 2 Ataque · 1 Defensa');
  });

  test('salen los de su forma', () => {
    render(<MonSummary mon={{ ...card, species: 386, form: 3 }} id="c" chart="star" onChart={() => {}} evYield />);
    expect(line()?.textContent).toBe('PE al derrotarlo: 3 Velocidad');
  });

  test('sin `evYield` (tu equipo, el de un amigo) no hay línea', () => {
    draw(feraligatr);
    expect(line()).toBeNull();
  });

  test('una especie sin datos no pone línea', () => {
    render(<MonSummary mon={{ ...card, species: 600 }} id="c" chart="star" onChart={() => {}} evYield />);
    expect(line()).toBeNull();
  });
});
