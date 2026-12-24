// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { useEvYields } from '@ss-link/family-pokemon/ui';
import { resetEvYieldsForTests, resetGameNamesForTests, testSlot } from '@ss-link/family-pokemon/ui/testing';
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

test('el sitio y la franja, y un grupo por método con cada especie, niveles, probabilidad y objeto', () => {
  const { ch, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
  send(ROUTE);
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Ruta 29 · Mañana');
  const grass = screen.getByRole('list', { name: 'Hierba' });
  const rows = within(grass).getAllByRole('listitem');
  expect(rows.map((r) => r.textContent)).toEqual(['Pidgey1 Vel.Nv. 2–355 %', 'Sentret1 At.Baya Aranja 5 %Nv. 245 %']);
  expect(screen.getByRole('list', { name: 'Caña Vieja' })).toBeTruthy();
});

test('lo que cambia unos huecos (enjambre, Pokéradar…) va aparte, y dice si es hoy', () => {
  const { ch, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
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
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'Hierba', 'Caña Vieja', 'Hierba · Enjambre (hoy)', 'Hierba · Enjambre (hoy no)', 'Hierba · Pokéradar', 'Hierba · Pokémon del día (hoy)', 'Hierba · Otros',
  ]);
  expect(within(screen.getByRole('list', { name: 'Hierba · Pokéradar' })).getAllByRole('listitem')).toHaveLength(1);
});

test('la Pokédex junto a cada especie: llena si está capturada, hueca si solo vista, nada si ni vista', () => {
  const { ch, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
  send({ ...ROUTE, dex: { caught: [16], seen: [16, 161] } });
  const [pidgey, sentret] = within(screen.getByRole('list', { name: 'Hierba' })).getAllByRole('listitem');
  expect(within(screen.getByRole('list', { name: 'Salvajes: Hierba' })).getAllByRole('img').map((m) => m.getAttribute('aria-label'))).toEqual(['Capturado', 'Visto']);
  expect(within(pidgey).getByRole('img', { name: 'Capturado' })).toBeTruthy();
  expect(within(sentret).getByRole('img', { name: 'Visto' })).toBeTruthy();
  const magikarp = within(screen.getByRole('list', { name: 'Caña Vieja' })).getByRole('listitem');
  expect(within(magikarp).queryByRole('img', { name: /Capturado|Visto/ })).toBeNull();
});

test('sin Pokédex, ninguna marca', () => {
  const { ch, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
  send(ROUTE);
  expect(screen.queryAllByRole('img', { name: /Capturado|Visto/ })).toEqual([]);
});

test('pide los sprites de las especies', () => {
  const { ch, asked, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
  send(ROUTE);
  expect(asked).toContainEqual({ t: 'sprites', looks: [{ species: 16, form: 0, egg: false }, { species: 161, form: 0, egg: false }, { species: 129, form: 0, egg: false }] });
});

test('en la tira, el sitio y lo que sale en la hierba con su probabilidad; los detalles, solo con la tarjeta abierta', () => {
  const { ch, send } = channel();
  const { container } = render(<WildPanel channel={ch} slot={testSlot(false).slot} />);
  send(ROUTE);
  expect(container.querySelector('.strip-title')!.textContent).toBe('Ruta 29 · Mañana');
  expect(within(screen.getByRole('list', { name: 'Salvajes: Hierba' })).getAllByRole('listitem').map((l) => [l.title, l.textContent])).toEqual([
    ['Pidgey · Nv. 2–3', '55 %'],
    ['Sentret · Nv. 2', '45 %'],
  ]);
  expect(screen.queryByRole('heading')).toBeNull();
});

test('donde no salen salvajes, la tira solo dice el sitio', () => {
  const { ch, send } = channel();
  const { container } = render(<WildPanel channel={ch} slot={testSlot(false).slot} />);
  send({ place: 'Pueblo Primavera', period: null, groups: [], dex: null });
  expect(container.textContent).toBe('Pueblo Primavera');
});

test('sin sitio ni franja, solo el título', () => {
  const { ch, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
  send({ ...ROUTE, place: null, period: null });
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Salvajes');
});

test('un mapa sin salvajes lo dice', () => {
  const { ch, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
  send({ place: 'Pueblo Primavera', period: null, groups: [], dex: null });
  expect(screen.getByText('Aquí no salen Pokémon salvajes.')).toBeTruthy();
});

test('un método que no conoce sale como «Otros»', () => {
  const { ch, send } = channel();
  render(<WildPanel channel={ch} slot={testSlot().slot} />);
  send({ place: null, period: null, dex: null, groups: [{ method: 'dark-grass' as never, mons: [{ species: 16, min: 2, max: 2, chance: 100, items: [] }] }] });
  expect(screen.getByRole('list', { name: 'Otros' })).toBeTruthy();
});

test('sin salvajes que enseñar (aún no hay mapa), no enseña nada', () => {
  const { ch, send } = channel();
  const { container } = render(<WildPanel channel={ch} slot={testSlot().slot} />);
  expect(container.textContent).toBe('');
  send({ reason: 'No hay mapa en marcha' });
  expect(container.textContent).toBe('');
});

describe('los puntos de esfuerzo que da cada especie', () => {
  beforeEach(resetEvYieldsForTests);
  const ev = (row: HTMLElement) => row.querySelector('.mon-ev');

  test('de fábrica, junto al nombre en corto, y en largo al pasar el ratón', () => {
    const { ch, send } = channel();
    render(<WildPanel channel={ch} slot={testSlot().slot} />);
    send(ROUTE);
    const [pidgey, sentret] = within(screen.getByRole('list', { name: 'Hierba' })).getAllByRole('listitem');
    expect(ev(pidgey)?.textContent).toBe('1 Vel.');
    expect(ev(pidgey)?.getAttribute('title')).toBe('PE al derrotarlo: 1 Velocidad');
    expect(ev(sentret)?.textContent).toBe('1 At.');
  });

  test('si se han apagado, no', () => {
    const { ch, send } = channel();
    render(<WildPanel channel={ch} slot={testSlot().slot} />);
    send(ROUTE);
    const set = renderHook(() => useEvYields()).result.current[1];
    act(() => set(false));
    expect(document.querySelector('.mon-ev')).toBeNull();
  });
});

describe('el buscador', () => {
  const AREAS: WildPanelMessage = {
    t: 'areas',
    areas: [
      { place: 'Ruta 45', groups: [{ method: 'grass', period: 'night', mons: [{ species: 207, min: 23, max: 25, chance: 30, items: [] }] }, { method: 'grass', period: 'day', mons: [{ species: 74, min: 23, max: 23, chance: 100, items: [] }] }] },
      { place: null, groups: [{ method: 'grass', variant: 'swarm', mons: [{ species: 207, min: 9, max: 9, chance: 40, items: [{ item: 155, chance: 5 }] }] }] },
    ],
  };
  const open = () => {
    const c = channel();
    render(<WildPanel channel={c.ch} slot={testSlot().slot} />);
    c.send({ ...ROUTE, search: true } as WildPanelMessage);
    const type = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en todos los mapas' }), { target: { value } });
    return { ...c, type };
  };

  const rowsOf = (species: string) => within(screen.getByRole('list', { name: species })).getAllByRole('listitem').map((li) => li.textContent);

  test('el sitio donde estás va el primero, y lo dice', () => {
    const { send, type } = open();
    type('gligar');
    const groups = (chance: number) => [{ method: 'grass' as const, mons: [{ species: 207, min: 2, max: 2, chance, items: [] }] }];
    send({ t: 'areas', areas: [{ place: 'Ruta 45', groups: groups(30) }, { place: 'Ruta 29', groups: groups(5) }] });
    expect(rowsOf('Gligar')).toEqual(['Ruta 29Estás aquíHierbaNv. 25 %', 'Ruta 45HierbaNv. 230 %']);
  });

  test('el sitio donde estás sale aunque haya más de los que caben', () => {
    const { send, type } = open();
    type('gligar');
    const groups = (chance: number) => [{ method: 'grass' as const, mons: [{ species: 207, min: 2, max: 2, chance, items: [] }] }];
    send({ t: 'areas', areas: [...Array.from({ length: 50 }, (_, i) => ({ place: `Sitio ${i}`, groups: groups(30) })), { place: 'Ruta 29', groups: groups(5) }] });
    expect(rowsOf('Gligar')).toHaveLength(40);
    expect(rowsOf('Gligar')[0]).toContain('Ruta 29Estás aquí');
  });

  test('abre la tarjeta al empezar a escribir y la cierra al borrarlo; mientras, es solo suya', () => {
    const { slot, opened, shown } = testSlot();
    const { ch, send } = channel();
    render(<WildPanel channel={ch} slot={slot} />);
    send({ ...ROUTE, search: true });
    const type = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
    type('gl');
    type('gli');
    expect(opened).toEqual([true]);
    expect(shown.at(-1)).toBe('card');
    type('');
    expect(opened).toEqual([true, false]);
    expect(shown.at(-1)).toBe('some');
  });

  test('si se cierra la tarjeta, se acaba la búsqueda', () => {
    const { ch, send } = channel();
    const { rerender } = render(<WildPanel channel={ch} slot={testSlot().slot} />);
    send({ ...ROUTE, search: true });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'gligar' } });
    rerender(<WildPanel channel={ch} slot={testSlot(false).slot} />);
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
  });

  test('solo si el motor sabe buscar', () => {
    const { ch, send } = channel();
    render(<WildPanel channel={ch} slot={testSlot().slot} />);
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
    expect(rowsOf('Gligar')).toEqual(['Sitio sin nombreHierba · Enjambre · Baya Aranja 5 %Nv. 940 %', 'Ruta 45Hierba · NocheNv. 23–2530 %']);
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
  const learned = (level: number, id: number) => ({ id, level, type: 'normal' as const, category: 'status' as const, power: null, accuracy: null, pp: 40, description: `Descripción ${id}.` });
  const row = (name: string) => screen.getAllByText(name).map((e) => e.closest<HTMLElement>('.wild-mon, .wild-species')).find(Boolean)!;
  const dialog = () => screen.queryByRole('dialog');
  const click = (e: Element) => (fireEvent.pointerDown(e), fireEvent.click(e));
  const open = () => {
    const c = channel();
    render(<WildPanel channel={c.ch} slot={testSlot().slot} />);
    c.send(ROUTE);
    click(row('Pidgey'));
    return c;
  };

  test('un clic abre su tarjeta, solo con los movimientos, contados desde su nivel mínimo', () => {
    const { asked, send } = open();
    expect(asked.filter((m) => 't' in m && m.t === 'learnset')).toEqual([{ t: 'learnset', species: 16, form: 0 }]);
    send({ t: 'learnset', species: 16, form: 0, moves: [learned(1, 33), learned(3, 28)] });
    const card = within(dialog()!);
    expect(card.getByText('Marcados, los que aprende después del Nv. 2.')).toBeTruthy();
    expect(card.getAllByText(/^Nv\. \d+$/).map((e) => e.textContent)).toEqual(['Nv. 1', 'Nv. 3']);
    expect(card.getByText('Descripción 28.')).toBeTruthy();
    expect(card.queryByRole('button', { name: 'Datos' })).toBeNull();
  });

  test('al cerrarse la tarjeta de los detalles se suelta: no vuelve a salir sola', () => {
    const { ch, send } = channel();
    const { rerender } = render(<WildPanel channel={ch} slot={testSlot().slot} />);
    send(ROUTE);
    click(row('Pidgey'));
    expect(document.querySelector('.mon-card')).not.toBeNull();
    rerender(<WildPanel channel={ch} slot={testSlot(false).slot} />);
    rerender(<WildPanel channel={ch} slot={testSlot().slot} />);
    expect(document.querySelector('.mon-card')).toBeNull();
  });

  test('otro clic en la misma la cierra, y en otra, aunque sea de otro grupo, la cambia', () => {
    open();
    click(row('Magikarp'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(within(dialog()!).getByText('Magikarp · Nv. 10')).toBeTruthy();
    click(row('Magikarp'));
    expect(dialog()).toBeNull();
  });

  test('con el teclado, Intro la abre sin que llegue al juego', () => {
    const { ch, send } = channel();
    render(<WildPanel channel={ch} slot={testSlot().slot} />);
    send(ROUTE);
    act(() => row('Pidgey').focus());
    expect(document.activeElement).toBe(row('Pidgey'));
    expect(fireEvent.keyDown(row('Pidgey'), { key: 'Enter' })).toBe(false);
    expect(dialog()).toBeTruthy();
  });

  test('sigue abierta al refrescarse el mapa, y se cierra al cambiar de sitio', () => {
    const { send } = open();
    send({ ...ROUTE });
    expect(dialog()).toBeTruthy();
    send({ ...ROUTE, place: 'Ruta 30' });
    expect(dialog()).toBeNull();
  });

  test('también en los resultados del buscador', () => {
    const { ch, send } = channel();
    render(<WildPanel channel={ch} slot={testSlot().slot} />);
    send({ ...ROUTE, search: true });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pidgey' } });
    send({ t: 'areas', areas: [{ place: 'Ruta 30', groups: ROUTE.groups }] });
    click(row('Pidgey'));
    expect(dialog()).toBeTruthy();
  });
});
