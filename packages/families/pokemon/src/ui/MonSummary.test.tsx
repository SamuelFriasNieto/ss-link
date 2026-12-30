// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { MonField } from '../mon-fields';
import { gameNames } from '../names';
import { STAT_ORDER } from '../mon';
import { type MonCard, MonSummary } from './MonSummary';

afterEach(cleanup);

const card: MonCard = {
  species: 163,
  nature: 0,
  form: 0,
  stats: { hp: 14, atk: 6, def: 6, spa: 5, spd: 7, spe: 6 },
  ivs: { hp: 31, atk: 0, def: 10, spa: 20, spd: 5, spe: 31 },
  evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 8 },
};
const draw = (mon: MonCard, hidden?: MonField[], more: { evYield?: boolean } = {}) =>
  render(<MonSummary locale="es" mon={mon} name="Ulu" level={9} sprite={null} id="c" hidden={hidden} {...more} />);
/** Un dato de la lista: su valor, o null si no sale. */
const fact = (name: string) => screen.queryByText(name, { selector: 'dt' })?.nextElementSibling?.textContent ?? null;
const headers = () => screen.queryAllByRole('columnheader').map((h) => h.textContent);
const cells = (stat: string) => Array.from(screen.getByRole('rowheader', { name: stat }).closest('tr')!.querySelectorAll('td'), (td) => td.textContent);

describe('la cabecera', () => {
  const colors = (root: HTMLElement) => Array.from(root.querySelectorAll('.mon-banner-color'), (e) => e.className.split(' ').at(-1));

  test('mote, especie y nivel, y sus tipos con su nombre y su color', () => {
    const { container } = draw(card);
    expect(screen.getByText('Ulu')).toBeTruthy();
    expect(screen.getByText('Hoothoot, Nv. 9')).toBeTruthy();
    expect(screen.getByText('Normal')).toBeTruthy();
    expect(screen.getByText('Volador')).toBeTruthy();
    expect(colors(container)).toEqual(['type-normal', 'type-flying']);
  });

  test('con un solo tipo, un solo color', () => {
    expect(colors(draw({ ...card, species: 25 }).container)).toEqual(['type-electric']);
  });

  test('los tipos son los de su forma', () => {
    draw({ ...card, species: 413, form: 2 }); // Wormadam Basura
    expect(screen.getByText('Acero')).toBeTruthy();
  });

  test('uno de Teselia: nombre, tipos y stats base', () => {
    draw({ ...card, generation: 5, species: 643 });
    expect(screen.getByText('Reshiram, Nv. 9')).toBeTruthy();
    expect(screen.getByText('Dragón')).toBeTruthy();
    expect(screen.getByText('Fuego')).toBeTruthy();
    expect(cells('At. Esp.')).toContain('150');
  });

  test('los tipos y el objeto son los de su generación', () => {
    const { rerender } = draw({ ...card, species: 479, form: 1, item: 137 }); // Rotom Calor
    expect(screen.getByText('Fantasma')).toBeTruthy();
    expect(fact('Lleva')).toBe('Carta Hierba');
    rerender(<MonSummary locale="es" mon={{ ...card, generation: 5, species: 479, form: 1, item: 137 }} name="Ulu" level={9} sprite={null} id="c" />);
    expect(screen.queryByText('Fantasma')).toBeNull();
    expect(screen.getByText('Fuego')).toBeTruthy();
    expect(fact('Lleva')).toBe('Carta Inicial');
  });

  test('con una ROM de la 5.ª, el objeto de uno de la 4.ª sigue siendo el suyo', () => {
    render(<MonSummary locale="es" mon={{ ...card, item: 137 }} name="Ulu" level={9} sprite={null} id="c" names={gameNames({ generation: 5 })} />);
    expect(fact('Lleva')).toBe('Carta Hierba');
  });

  test('con los tipos ocultos, ni nombre ni color', () => {
    const { container } = draw(card, ['types']);
    expect(screen.queryByText('Volador')).toBeNull();
    expect(container.querySelector('[class*="type-"]')).toBeNull();
  });

  test('con el nivel oculto, solo la especie', () => {
    draw(card, ['level']);
    expect(screen.getByText('Hoothoot')).toBeTruthy();
  });
});

describe('los datos', () => {
  test('la naturaleza, con la que sube y la que baja; una neutra lo dice', () => {
    draw({ ...card, nature: 1 });
    expect(fact('Naturaleza')).toBe('Huraña +Ataque −Defensa');
    cleanup();
    draw(card);
    expect(fact('Naturaleza')).toBe('Fuerte neutra');
  });

  test('la habilidad y el objeto, si se saben, con los nombres de la app o los de la ROM', () => {
    draw({ ...card, ability: 51, item: 249 });
    expect([fact('Habilidad'), fact('Lleva')]).toEqual(['Vista Lince', 'Carbón']);
    cleanup();
    const names = { generation: 6 as const, move: (id: number) => `Mov${id}`, ability: (id: number) => `Hab${id}`, item: () => null };
    render(<MonSummary locale="es" mon={{ ...card, ability: 51, moves: [{ id: 33, pp: 35 }] }} name="Ulu" level={9} sprite={null} id="c" names={names} />);
    expect(fact('Habilidad')).toBe('Hab51');
    expect(screen.getByText('Mov33')).toBeTruthy();
    cleanup();
    draw(card); // sin habilidad (la de un amigo con una versión anterior de la app) y sin objeto
    expect([fact('Habilidad'), fact('Lleva')]).toEqual([null, null]);
  });

  test('con `evYield`, los puntos de esfuerzo que da su especie y su forma; sin él, o sin datos, no', () => {
    draw({ ...card, species: 386, form: 3 }, [], { evYield: true });
    expect(fact('Al derrotarlo')).toBe('3 PE de Velocidad');
    cleanup();
    draw(card);
    expect(fact('Al derrotarlo')).toBeNull();
    cleanup();
    draw({ ...card, species: 650 }, [], { evYield: true });
    expect(fact('Al derrotarlo')).toBeNull();
  });
});

describe('la tabla', () => {
  test('valor, stat base, IV y EV de cada estadística, y su total', () => {
    draw(card);
    expect(headers()).toEqual(['Valor', 'Base', 'IV', 'EV']);
    expect(cells('Velocidad')).toEqual(['6', '50', '31', '8']);
    expect(cells('Total')).toEqual(['', '262', '97', '8']);
  });

  test('la barra de cada fila es la de su IV, sobre 31; con los IVs ocultos no hay barras', () => {
    const { container } = draw(card);
    const bars = () => Array.from(container.querySelectorAll('meter'));
    expect(bars().map((m) => [m.max, m.value])).toEqual(STAT_ORDER.map((stat) => [31, card.ivs[stat]]));
    expect(bars().map((m) => m.closest('td')!.textContent)).toEqual(STAT_ORDER.map((stat) => String(card.ivs[stat])));
    cleanup();
    expect(draw(card, ['ivs']).container.querySelector('meter')).toBeNull();
  });

  test('la que sube la naturaleza y la que baja, marcadas', () => {
    const { container } = draw({ ...card, nature: 1 });
    expect(Array.from(container.querySelectorAll('tr.nat-up th, tr.nat-down th'), (e) => e.textContent)).toEqual(['Ataque', 'Defensa']);
  });

  test('un IV perfecto se distingue', () => {
    const { container } = draw(card);
    expect(Array.from(container.querySelectorAll('.iv-best'), (e) => e.closest('tr')!.querySelector('th')!.textContent)).toEqual(['PS', 'Velocidad']);
  });
});

describe('movimientos', () => {
  const moves = () => screen.queryByRole('list', { name: 'Movimientos' });

  test('con su nombre y sus PP, en su orden; uno desconocido, como número', () => {
    draw({
      ...card,
      moves: [
        { id: 33, pp: 35 },
        { id: 999, pp: 5 },
      ],
    });
    expect(
      within(moves()!)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Placaje35 PP', '#9995 PP']);
  });

  test('sin movimientos (lo que llega de un amigo), no hay sección', () => {
    draw(card);
    expect(moves()).toBeNull();
  });
});

describe('qué datos se ocultan', () => {
  const full: MonCard = { ...card, ability: 51, item: 249, nature: 1, moves: [{ id: 33, pp: 35 }] };

  test('cada uno quita lo suyo', () => {
    const { container } = draw(full, ['nature', 'ability', 'item', 'moves']);
    expect(container.querySelector('dt, .nat-up, .nat-down')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Movimientos' })).toBeNull();
  });

  test.each<[MonField[], string[]]>([
    [['stats'], ['IV', 'EV']],
    [['ivs'], ['Valor', 'Base', 'EV']],
    [['evs'], ['Valor', 'Base', 'IV']],
    [['stats', 'evs'], ['IV']],
  ])('sin %j, sus columnas no están en ninguna fila', (hidden, left) => {
    draw(full, hidden);
    expect(headers()).toEqual(left);
    for (const row of screen.getAllByRole<HTMLTableRowElement>('row')) expect(row.cells).toHaveLength(left.length + 1);
  });

  test('sin estadísticas, IVs ni EVs no hay tabla', () => {
    draw(full, ['stats', 'ivs', 'evs']);
    expect(screen.queryByRole('table')).toBeNull();
  });
});

test('Sylveon muestra el color de Hada, su nombre y sus estadísticas de Kalos', () => {
  draw({ ...card, generation: 6, species: 700 }, [], { evYield: true });
  expect(screen.getByText('Sylveon, Nv. 9')).toBeTruthy();
  expect(screen.getByText('Hada')).toBeTruthy();
  expect(document.querySelector('.mon-banner-color.type-fairy')).toBeTruthy();
  expect(cells('At. Esp.')).toContain('110');
  expect(fact('Al derrotarlo')).toBe('2 PE de Def. Esp.');
});

test('Mega-Charizard X tiene tipo Dragón, Ataque 130 y Garra Dura', () => {
  draw({ ...card, generation: 6, species: 6, form: 1, ability: 181 });
  expect(screen.getByText('Dragón')).toBeTruthy();
  expect(cells('Ataque')).toContain('130');
  expect(fact('Habilidad')).toBe('Garra Dura');
});

test('un Pokémon de Hoenn de la 3.ª generación, con sus tipos, su objeto y sus stats base', () => {
  draw({ ...card, generation: 3, species: 260, item: 200 });
  expect(screen.getByText('Swampert, Nv. 9')).toBeTruthy();
  expect(screen.getByText('Agua')).toBeTruthy();
  expect(screen.getByText('Tierra')).toBeTruthy();
  expect(screen.getByText('Restos')).toBeTruthy();
  expect(cells('Ataque')).toContain('110');
});
