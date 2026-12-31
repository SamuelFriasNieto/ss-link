// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { useEvYields } from '@ss-link/family-pokemon/ui';
import { resetEvYieldsForTests, resetGameNamesForTests } from '@ss-link/family-pokemon/ui/testing';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { WildPanelMessage } from '../messages';
import { WildPanel } from './WildPanel';

beforeEach(resetGameNamesForTests);
beforeEach(() => (localStorage.clear(), resetEvYieldsForTests()));
afterEach(cleanup);

function channel() {
  const listeners = new Set<(m: WildPanelMessage) => void>();
  const asked: WildPanelMessage[] = [];
  const ch: UiChannel<WildPanelMessage> = { post: (m) => void asked.push(m), on: (f) => (listeners.add(f), { dispose: () => void listeners.delete(f) }) };
  return { ch, asked, send: (m: WildPanelMessage) => act(() => listeners.forEach((cb) => cb(m))) };
}

const ROUTE: Extract<WildPanelMessage, { groups: unknown }> = {
  place: 'Ruta 29',
  dex: null,
  period: 'morning',
  groups: [
    {
      method: 'grass',
      mons: [
        { species: 16, min: 2, max: 3, chance: 55, items: [] },
        { species: 161, min: 2, max: 2, chance: 45, items: [{ item: 155, chance: 5 }] },
      ],
    },
    { method: 'old-rod', mons: [{ species: 129, min: 10, max: 10, chance: 100, items: [] }] },
  ],
};

test('el sitio y la franja, y cada especie del primer método con sus tipos, sus niveles y su probabilidad; los demás métodos, plegados', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  send(ROUTE);
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Ruta 29');
  expect(screen.getByText('Mañana')).toBeTruthy();
  const grass = screen.getByRole('list', { name: 'Hierba' });
  const rows = within(grass).getAllByRole('listitem');
  expect(rows.map((r) => r.textContent)).toEqual(['PidgeyNormalVoladorNv. 2–355 %', 'SentretNormalNv. 245 %']);
  expect(screen.queryByRole('list', { name: 'Caña Vieja' })).toBeNull();
  const rod = screen.getByRole('button', { name: 'Caña Vieja' });
  expect(rod.querySelectorAll('.mon-sprite')).toHaveLength(1); // plegado ya se ve qué sale
  fireEvent.click(rod);
  expect(
    within(screen.getByRole('list', { name: 'Caña Vieja' }))
      .getAllByRole('listitem')
      .map((r) => r.textContent),
  ).toEqual(['MagikarpAguaNv. 10100 %']);
});

test('los tipos y los puntos de esfuerzo, los de la generación del juego', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  send({ ...ROUTE, groups: [{ method: 'grass', mons: [183, 684].map((species) => ({ species, min: 5, max: 5, chance: 50, items: [] })) }] });
  const rows = () =>
    within(screen.getByRole('list', { name: 'Hierba' }))
      .getAllByRole('listitem')
      .map((r) => r.textContent);
  expect(rows()[0]).toBe('MarillAguaNv. 550 %');
  send({ t: 'names', moves: null, abilities: null, items: null, generation: 6 });
  expect(rows()).toEqual(['MarillAguaHadaNv. 550 %', 'SwirlixHadaNv. 550 %']);
});

test('las hordas dicen cuántas veces salen en lugar de uno solo', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  const mons = [{ species: 316, min: 5, max: 5, chance: 60, items: [] }];
  send({ ...ROUTE, groups: [...ROUTE.groups, { method: 'horde', rate: 5, mons }, { method: 'yellow-flowers', mons }] });
  expect(screen.getAllByRole('button').map((h) => h.textContent)).toEqual(['Caña Vieja', 'Hordas (5 %)', 'Flores amarillas']);
});

test('los cubos de basura dicen cuántas veces traen un Pokémon y, si solo es un día, cuál', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  const mons = [{ species: 569, min: 46, max: 50, chance: 100, items: [] }];
  send({ ...ROUTE, groups: [...ROUTE.groups, { method: 'trash-can', rate: 40, mons }, { method: 'trash-can', rate: 40, weekday: 4, mons }] });
  expect(screen.getAllByRole('button').map((h) => h.textContent)).toEqual(['Caña Vieja', 'Cubos de basura (40 %)', 'Cubos de basura · Los jueves (40 %)']);
});

test('lo que cambia unos huecos (enjambre, Pokéradar…) va aparte, y dice si es hoy', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  const mons = [{ species: 104, min: 4, max: 4, chance: 40, items: [] }];
  send({
    ...ROUTE,
    groups: [
      ...ROUTE.groups,
      { method: 'grass', variant: 'swarm', active: true, mons },
      { method: 'grass', variant: 'swarm', active: false, mons },
      { method: 'grass', variant: 'poke-radar', mons },
      { method: 'grass', variant: 'daily', active: true, mons },
      { method: 'grass', variant: 'del-futuro' as 'swarm', mons },
    ],
  });
  expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Hierba');
  expect(screen.getAllByRole('button').map((h) => h.textContent)).toEqual([
    'Caña Vieja',
    'Hierba · Enjambre (hoy)',
    'Hierba · Enjambre (hoy no)',
    'Hierba · Pokéradar',
    'Hierba · Pokémon del día (hoy)',
    'Hierba · Otros',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Hierba · Pokéradar' }));
  expect(within(screen.getByRole('list', { name: 'Hierba · Pokéradar' })).getAllByRole('listitem')).toHaveLength(1);
});

test('la Poké Ball de cada especie: llena si está capturada, hueca si solo se ha visto, y nada si ni eso o sin Pokédex', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  const marks = () =>
    within(screen.getByRole('list', { name: 'Hierba' }))
      .getAllByRole('listitem')
      .map(
        (r) =>
          within(r)
            .queryByRole('img', { name: /Capturado|Visto/ })
            ?.getAttribute('aria-label') ?? null,
      );
  send({ ...ROUTE, dex: { caught: [16], seen: [16, 161] } });
  expect(marks()).toEqual(['Capturado', 'Visto']);
  send({ ...ROUTE, dex: { caught: [], seen: [16] } });
  expect(marks()).toEqual(['Visto', null]);
  send(ROUTE);
  expect(marks()).toEqual([null, null]);
});

test('pide los sprites de las especies', () => {
  const { ch, asked, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  send(ROUTE);
  expect(asked).toContainEqual({
    t: 'sprites',
    looks: [
      { species: 16, form: 0, egg: false },
      { species: 161, form: 0, egg: false },
      { species: 129, form: 0, egg: false },
    ],
  });
});

test('sin sitio ni franja, solo el título', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  send({ ...ROUTE, place: null, period: null });
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Salvajes');
});

test('un mapa sin salvajes lo dice', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  send({ place: 'Pueblo Primavera', period: null, groups: [], dex: null });
  expect(screen.getByText('Aquí no salen Pokémon salvajes.')).toBeTruthy();
});

test('los métodos y las estaciones de Blanco y Negro, y una probabilidad con decimales', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  send({
    place: 'Ruta 6',
    period: 'winter',
    dex: null,
    groups: (['dark-grass', 'shaking-grass', 'dust-cloud', 'bridge-shadow', 'rippling-surf', 'rippling-rod'] as const).map((method) => ({
      method,
      mons: [{ species: 585, min: 22, max: 24, chance: 0.6, items: [] }],
    })),
  });
  for (const name of [
    'Invierno',
    'Hierba oscura',
    'Hierba que se mueve',
    'Nube de polvo',
    'Sombra en el puente',
    'Surf en las ondas',
    'Supercaña en las ondas',
  ])
    expect(screen.getByText(name)).toBeTruthy();
  expect(screen.getAllByText('0,6 %').length).toBeGreaterThan(0);
});

test('un método que no conoce sale como «Otros»', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  send({ place: null, period: null, dex: null, groups: [{ method: 'honey-tree' as never, mons: [{ species: 16, min: 2, max: 2, chance: 100, items: [] }] }] });
  expect(screen.getByRole('list', { name: 'Otros' })).toBeTruthy();
});

test('sin salvajes que enseñar (aún no hay mapa), no enseña nada', () => {
  const { ch, send } = channel();
  const { container } = render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
  expect(container.textContent).toBe('');
  send({ reason: 'No hay mapa en marcha' });
  expect(container.textContent).toBe('');
});

/** La fila de una especie, en el mapa o en lo buscado. */
const row = (name: string) =>
  screen
    .getAllByText(name)
    .map((e) => e.closest<HTMLElement>('.wild-mon, .wild-species'))
    .find(Boolean)!;
const click = (e: Element) => (fireEvent.pointerDown(e), fireEvent.click(e));

describe('los datos de una especie, al pulsarla', () => {
  beforeEach(resetEvYieldsForTests);
  const open = (name: string) => {
    const c = channel();
    render(<WildPanel locale="es" channel={c.ch} shows={() => undefined} />);
    c.send(ROUTE);
    click(row(name));
    return c;
  };
  const more = () => document.querySelector('.mon-more');

  test('se abren debajo de su fila: qué puede llevar y qué puntos de esfuerzo da', () => {
    open('Sentret');
    expect(row('Sentret').contains(more())).toBe(true);
    expect(Array.from(more()!.querySelectorAll('.fact'), (f) => f.textContent)).toEqual(['Puede llevarBaya Aranja, 5 %', 'Al derrotarlo1 PE de Ataque']);
  });

  test('sin los puntos de esfuerzo, si se han apagado', () => {
    open('Pidgey');
    expect(more()!.textContent).toContain('Al derrotarlo');
    const set = renderHook(() => useEvYields()).result.current[1];
    act(() => set(false));
    expect(more()!.textContent).not.toContain('Al derrotarlo');
  });

  test('siguen a la vista al volver a jugar; otro clic los cierra, y pulsar otra especie los cambia', () => {
    open('Pidgey');
    fireEvent.pointerDown(document.body);
    expect(more()).not.toBeNull();
    click(row('Sentret'));
    expect(document.querySelectorAll('.mon-more')).toHaveLength(1);
    expect(row('Sentret').contains(more())).toBe(true);
    click(row('Sentret'));
    expect(more()).toBeNull();
  });
});

describe('el buscador', () => {
  const AREAS: WildPanelMessage = {
    t: 'areas',
    areas: [
      {
        place: 'Ruta 45',
        groups: [
          { method: 'grass', period: 'night', mons: [{ species: 207, min: 23, max: 25, chance: 30, items: [] }] },
          { method: 'grass', period: 'day', mons: [{ species: 74, min: 23, max: 23, chance: 100, items: [] }] },
        ],
      },
      { place: null, groups: [{ method: 'grass', variant: 'swarm', mons: [{ species: 207, min: 9, max: 9, chance: 40, items: [{ item: 155, chance: 5 }] }] }] },
    ],
  };
  const open = () => {
    const c = channel();
    render(<WildPanel locale="es" channel={c.ch} shows={() => undefined} />);
    c.send({ ...ROUTE, search: true } as WildPanelMessage);
    const type = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en todos los mapas' }), { target: { value } });
    return { ...c, type };
  };

  const rowsOf = (species: string) =>
    within(screen.getByRole('list', { name: species }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);

  test('el sitio donde estás va el primero, y lo dice', () => {
    const { send, type } = open();
    type('gligar');
    const groups = (chance: number) => [{ method: 'grass' as const, mons: [{ species: 207, min: 2, max: 2, chance, items: [] }] }];
    send({
      t: 'areas',
      areas: [
        { place: 'Ruta 45', groups: groups(30) },
        { place: 'Ruta 29', groups: groups(5) },
      ],
    });
    expect(rowsOf('Gligar')).toEqual(['Ruta 29Estás aquíHierbaNv. 25 %', 'Ruta 45HierbaNv. 230 %']);
  });

  test('dice en cuántos sitios sale: con dos métodos en el mismo, uno', () => {
    const { send, type } = open();
    type('gligar');
    const mons = [{ species: 207, min: 2, max: 2, chance: 30, items: [] }];
    send({
      t: 'areas',
      areas: [
        {
          place: 'Ruta 45',
          groups: [
            { method: 'grass', mons },
            { method: 'surf', mons },
          ],
        },
      ],
    });
    expect(rowsOf('Gligar')).toHaveLength(2);
    expect(screen.getByText('En 1 sitio')).toBeTruthy();
  });

  test('lo encontrado también lleva su Poké Ball', () => {
    const { send, type } = open();
    type('gligar');
    send(AREAS);
    send({ ...ROUTE, search: true, dex: { caught: [], seen: [207] } });
    expect(within(row('Gligar')).getByRole('img', { name: 'Visto' })).toBeTruthy();
  });

  test('el sitio donde estás sale aunque haya más de los que caben', () => {
    const { send, type } = open();
    type('gligar');
    const groups = (chance: number) => [{ method: 'grass' as const, mons: [{ species: 207, min: 2, max: 2, chance, items: [] }] }];
    send({
      t: 'areas',
      areas: [...Array.from({ length: 50 }, (_, i) => ({ place: `Sitio ${i}`, groups: groups(30) })), { place: 'Ruta 29', groups: groups(5) }],
    });
    expect(rowsOf('Gligar')).toHaveLength(40);
    expect(rowsOf('Gligar')[0]).toContain('Ruta 29Estás aquí');
  });

  test('mientras se busca, solo se ve lo encontrado; al borrarlo vuelve lo demás', () => {
    const shown: string[] = [];
    const { ch, send } = channel();
    render(<WildPanel locale="es" channel={ch} shows={(what) => void shown.push(what)} />);
    send({ ...ROUTE, search: true });
    const type = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
    expect(shown.at(-1)).toBe('some');
    type('gl');
    expect(shown.at(-1)).toBe('all');
    type('');
    expect(shown.at(-1)).toBe('some');
  });

  test('solo si el motor sabe buscar', () => {
    const { ch, send } = channel();
    render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
    send(ROUTE);
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  test('al escribir pide los mapas una vez, y sus resultados sustituyen a los del mapa', () => {
    const { asked, send, type } = open();
    const requests = () => asked.filter((m) => 't' in m && m.t === 'areas');
    expect(requests()).toEqual([]);
    type('gl');
    expect(screen.getByText('Leyendo los mapas…')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Hierba' })).toBeNull();
    send(AREAS);
    type('gligar');
    expect(requests()).toHaveLength(1);
    // Una vez cada especie, con sus sitios debajo.
    expect(rowsOf('Gligar')).toEqual(['Sitio sin nombreHierba · Enjambre · Baya Aranja, 5 %Nv. 940 %', 'Ruta 45Hierba · NocheNv. 23–2530 %']);
    expect(asked).toContainEqual({ t: 'sprites', looks: [{ species: 207, form: 0, egg: false }] });
    type('');
    expect(screen.getByRole('list', { name: 'Hierba' })).toBeTruthy();
  });

  test('con una letra pide otra; sin resultados dice qué no mira', () => {
    const { send, type } = open();
    type('g');
    send(AREAS);
    expect(screen.getByText('Escribe al menos dos letras.')).toBeTruthy();
    type('heracross');
    expect(screen.getByText(/No sale en ninguna tabla de encuentros/)).toBeTruthy();
  });

  test('si no se pueden leer lo dice, y al volver a buscar los pide otra vez', () => {
    const { asked, send, type } = open();
    type('gligar');
    send({ t: 'areas', areas: null });
    expect(screen.getByText('No se pueden leer los salvajes de la ROM.')).toBeTruthy();
    type('');
    type('gl');
    expect(asked.filter((m) => 't' in m && m.t === 'areas')).toHaveLength(2);
  });
});

describe('lo que aprende cada especie', () => {
  const learned = (level: number, id: number) => ({
    id,
    level,
    type: 'normal' as const,
    category: 'status' as const,
    power: null,
    accuracy: null,
    pp: 40,
    description: `Descripción ${id}.`,
  });
  const moves = () => screen.getByRole('button', { name: 'Movimientos que aprende' });
  const open = () => {
    const c = channel();
    render(<WildPanel locale="es" channel={c.ch} shows={() => undefined} />);
    c.send(ROUTE);
    click(row('Pidgey'));
    return c;
  };
  const asks = (asked: WildPanelMessage[]) => asked.filter((m) => 't' in m && m.t === 'learnset');

  test('plegado entre sus datos, y se pide al abrirlo; marca los que aprende desde su nivel mínimo', () => {
    const { asked, send } = open();
    expect(asks(asked)).toEqual([]);
    click(moves());
    expect(asks(asked)).toEqual([{ t: 'learnset', species: 16, form: 0 }]);
    send({ t: 'learnset', species: 16, form: 0, moves: [learned(1, 33), learned(3, 28)] });
    expect(screen.getByText('Marcados, los que aprende después del Nv. 2.')).toBeTruthy();
    expect(screen.getByText('Descripción 28.')).toBeTruthy();
  });

  test('con el teclado, Intro abre la especie sin que llegue al juego', () => {
    const { ch, send } = channel();
    render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
    send(ROUTE);
    act(() => row('Pidgey').focus());
    expect(fireEvent.keyDown(row('Pidgey'), { key: 'Enter' })).toBe(false);
    expect(moves()).toBeTruthy();
  });

  test('sigue abierta al refrescarse el mapa, y se cierra al cambiar de sitio', () => {
    const { send } = open();
    send({ ...ROUTE });
    expect(moves()).toBeTruthy();
    send({ ...ROUTE, place: 'Ruta 30' });
    expect(screen.queryByRole('button', { name: 'Movimientos que aprende' })).toBeNull();
  });

  test('también en los resultados del buscador', () => {
    const { ch, send } = channel();
    render(<WildPanel locale="es" channel={ch} shows={() => undefined} />);
    send({ ...ROUTE, search: true });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pidgey' } });
    send({ t: 'areas', areas: [{ place: 'Ruta 30', groups: ROUTE.groups }] });
    click(row('Pidgey'));
    expect(moves()).toBeTruthy();
  });
});

test('en francés, las especies salen y se buscan por su nombre en francés', () => {
  const { ch, send } = channel();
  render(<WildPanel locale="fr" channel={ch} shows={() => undefined} />);
  send({ ...ROUTE, search: true, groups: [{ method: 'grass', mons: [{ species: 16, min: 2, max: 3, chance: 12.5, items: [{ item: 234, chance: 5 }] }] }] });
  expect(row('Roucool').querySelector('.mon-level')!.textContent).toBe('N.\u00a02–3');
  expect(row('Roucool').querySelector('.wild-chance')!.textContent).toBe('12,5\u00a0%');
  click(row('Roucool'));
  expect(document.querySelector('.mon-more .fact')!.textContent).toBe('Peut tenirRestes, 5\u00a0%');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher sur toutes les cartes' }), { target: { value: 'roucool' } });
  send({ t: 'areas', areas: [{ place: 'Route 30', groups: ROUTE.groups }] });
  expect(screen.getByRole('heading', { name: 'Roucool' })).toBeTruthy();
  expect(screen.getByRole('list', { name: 'Roucool' })).toBeTruthy();
});

describe('en inglés', () => {
  const open = () => {
    const c = channel();
    render(<WildPanel locale="en" channel={c.ch} shows={() => undefined} />);
    return c;
  };

  test('los métodos, la franja, los niveles y las probabilidades salen en inglés', () => {
    const { send } = open();
    const mons = [{ species: 16, min: 2, max: 3, chance: 12.5, items: [{ item: 155, chance: 5 }] }];
    send({
      ...ROUTE,
      place: null,
      groups: [
        { method: 'grass', mons },
        { method: 'old-rod', mons },
        { method: 'grass', variant: 'swarm', active: true, mons },
        { method: 'grass', variant: 'poke-radar', active: false, mons },
        { method: 'honey-tree' as never, mons },
      ],
    });
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Wild Pokémon');
    expect(screen.getByText('Morning')).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Old Rod', 'Grass · Swarm (today)', 'Grass · Poké Radar (not today)', 'Other']);
    expect([row('Pidgey').querySelector('.mon-level')!.textContent, row('Pidgey').querySelector('.wild-chance')!.textContent]).toEqual(['Lv. 2–3', '12.5%']);
    expect(row('Pidgey').title).toBe('Click to see its details');
    click(row('Pidgey'));
    expect(document.querySelector('.mon-more .fact')!.textContent).toMatch(/^May hold.*, 5%$/);
    expect(screen.getByRole('button', { name: 'Moves it learns' })).toBeTruthy();
    send({ ...ROUTE, groups: [] });
    expect(screen.getByText('No wild Pokémon appear here.')).toBeTruthy();
  });

  test('el buscador sale en inglés', () => {
    const { send } = open();
    send({ ...ROUTE, search: true });
    const box = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search every map' });
    expect([box.placeholder, box.title]).toEqual(['Search for a Pokémon or item', 'Searches every map in the game']);
    const type = (value: string) => fireEvent.change(box, { target: { value } });
    type('p');
    expect(screen.getByText('Type at least two letters.')).toBeTruthy();
    type('pidgey');
    expect(screen.getByText('Reading the maps…')).toBeTruthy();
    const area = (place: string | null, chance: number) => ({
      place,
      groups: [{ method: 'surf' as const, mons: [{ species: 16, min: 2, max: 2, chance, items: [] }] }],
    });
    send({ t: 'areas', areas: [area('Ruta 29', 5), area(null, 5), area(null, 7.5)] });
    expect(screen.getByText('In 2 places')).toBeTruthy();
    expect(
      within(screen.getByRole('list', { name: 'Pidgey' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Ruta 29You are hereSurfLv. 25%', 'Unnamed placeSurfLv. 25–7.5%']);
    send({ t: 'areas', areas: [area('Ruta 29', 5)] });
    expect(screen.getByText('In 1 place')).toBeTruthy();
    send({ t: 'areas', areas: Array.from({ length: 42 }, (_, i) => area(`Route ${i}`, 5)) });
    expect(screen.getByText('And 2 more places: type more to narrow it down.')).toBeTruthy();
    type('mewtwo');
    expect(screen.getByText(/^Not in any encounter table/)).toBeTruthy();
    send({ t: 'areas', areas: null });
    expect(screen.getByText("Can't read the wild Pokémon from the ROM.")).toBeTruthy();
  });
});

describe('lo que hay que pedir', () => {
  const mon = (species: number) => ({ species, min: 40, max: 40, chance: 100, items: [] });
  const EXTRAS: typeof ROUTE = {
    ...ROUTE,
    period: null,
    extras: ['tiles', 'roaming', 'event'],
    at: { x: 10, y: 10 },
    groups: [
      ROUTE.groups[0],
      {
        method: 'any-rod',
        variant: 'special-tiles',
        tiles: [
          { x: 10, y: 30 },
          { x: 10, y: 10 },
          { x: 13, y: 9 },
        ],
        mons: [mon(349)],
      },
      { method: 'grass', variant: 'roaming', extra: 'roaming', rate: 25, active: true, mons: [mon(381)] },
      { method: 'grass', variant: 'event', extra: 'event', mons: [mon(179)] },
    ],
  };
  const titles = () => screen.getAllByRole('button').map((b) => b.textContent);
  const show = (msg: typeof ROUTE = EXTRAS, locale: 'es' | 'en' = 'es') => {
    const { ch, send } = channel();
    const view = render(<WildPanel locale={locale} channel={ch} shows={() => undefined} />);
    send(msg);
    return { send, ...view };
  };
  const options = () => fireEvent.click(screen.getByRole('button', { name: 'Enseñar también' }));
  const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });

  test('de fábrica no sale nada de eso, ni las casillas', () => {
    show();
    expect(titles()).toEqual(['Cualquier caña · En unas casillas', 'Enseñar también']);
    fireEvent.click(screen.getByRole('button', { name: /Cualquier caña/ }));
    expect(screen.queryByRole('list', { name: 'Casillas' })).toBeNull();
  });

  test('cada cosa se pide por separado, y se recuerda', () => {
    const { unmount } = show();
    options();
    expect(screen.getAllByRole('checkbox').map((c) => c.parentElement!.textContent)).toEqual([
      'Todo',
      'Casillas exactas',
      'Pokémon errantes',
      'Pokémon de eventos',
    ]);
    fireEvent.click(box('Pokémon errantes'));
    expect(titles()).toEqual(['Cualquier caña · En unas casillas', 'Hierba · Errante (está aquí) (25 %)', 'Enseñar también']);
    expect(box('Todo').checked).toBe(false);
    unmount();
    show();
    expect(titles()).toContain('Hierba · Errante (está aquí) (25 %)');
  });

  test('las casillas, de la más cercana a la más lejana', () => {
    show();
    options();
    fireEvent.click(box('Casillas exactas'));
    fireEvent.click(screen.getByRole('button', { name: /Cualquier caña/ }));
    expect(
      within(screen.getByRole('list', { name: 'Casillas' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['aquí', '1 paso arriba, 3 pasos a la derecha', '20 pasos abajo']);
  });

  test('«Todo» pide y quita lo de este juego, sin tocar lo de otro', () => {
    localStorage.setItem('sslink.wildExtras', '["battle-facility"]');
    show();
    options();
    fireEvent.click(box('Todo'));
    expect(['Casillas exactas', 'Pokémon errantes', 'Pokémon de eventos'].map((n) => box(n).checked)).toEqual([true, true, true]);
    expect(titles()).toContain('Hierba · Evento');
    fireEvent.click(box('Todo'));
    expect(localStorage.getItem('sslink.wildExtras')).toBe('["battle-facility"]');
  });

  test('si en el mapa solo hay de eso, lo dice en vez de que no sale nada', () => {
    show({ ...EXTRAS, groups: [EXTRAS.groups[2]] });
    expect(screen.queryByText('Aquí no salen Pokémon salvajes.')).toBeNull();
    expect(screen.getByText('Aquí solo salen Pokémon de los que tienes ocultos.')).toBeTruthy();
  });

  test('un juego que no tiene nada de eso no ofrece la elección', () => {
    show(ROUTE);
    expect(titles()).toEqual(['Caña Vieja']);
  });

  test('algo guardado que no se entiende vale como nada', () => {
    localStorage.setItem('sslink.wildExtras', '{"tiles":');
    show();
    expect(titles()).toEqual(['Cualquier caña · En unas casillas', 'Enseñar también']);
  });

  test('el buscador también lo calla, y dice que está oculto', () => {
    const { send } = show({ ...EXTRAS, search: true });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'latios' } });
    send({ t: 'areas', areas: [{ place: 'Ruta 110', groups: [{ method: 'grass', variant: 'roaming', extra: 'roaming', rate: 25, mons: [mon(381)] }] }] });
    expect(screen.getByText('Solo sale en lo que tienes oculto: mira en «Enseñar también».')).toBeTruthy();
    options();
    fireEvent.click(box('Pokémon errantes'));
    expect(within(screen.getByRole('list', { name: 'Latios' })).getByText(/Hierba · Errante \(25 %\)/)).toBeTruthy();
  });

  test('en inglés', () => {
    show(EXTRAS, 'en');
    fireEvent.click(screen.getByRole('button', { name: 'Also show' }));
    fireEvent.click(box('Roaming Pokémon'));
    expect(titles()).toContain('Grass · Roaming (here now) (25%)');
  });
});
