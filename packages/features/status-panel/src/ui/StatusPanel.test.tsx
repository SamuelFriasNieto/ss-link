// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { lookOf, type PartyMon } from '@ss-link/family-pokemon';
import { resetGameNamesForTests } from '@ss-link/family-pokemon/ui/testing';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { StatusPanelMessage } from '../messages';
import { freeIn, StatusPanel, teamIn } from './StatusPanel';

beforeEach(resetGameNamesForTests);
afterEach(cleanup);

/** Abre tu fila: el equipo entero. */
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Tú' }));

/** Canal falso: `send` simula un mensaje que llega de la lógica del motor. */
function channel() {
  const listeners = new Set<(m: StatusPanelMessage) => void>();
  const asked: StatusPanelMessage[] = [];
  const ch: UiChannel<StatusPanelMessage> = { post: (m) => void asked.push(m), on: (f) => (listeners.add(f), { dispose: () => void listeners.delete(f) }) };
  return { ch, asked, send: (m: StatusPanelMessage) => act(() => listeners.forEach((cb) => cb(m))) };
}

const mon = (nickname: string, species: number, extra: Partial<PartyMon> = {}) =>
  partyMon({ pid: 1, species, nickname, level: 5, hp: 18, maxHp: 20, ...extra });

/** Feraligatr Firme (sube Ataque, baja At. Esp.) con su reparto de EVs. */
const feraligatr = mon('Gator', 160, {
  nature: 3,
  stats: { hp: 231, atk: 185, def: 142, spa: 98, spd: 120, spe: 160 },
  ivs: { hp: 31, atk: 28, def: 20, spa: 15, spd: 31, spe: 31 },
  evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
});

/** La fila de la tabla de la tarjeta para una estadística, como texto de sus celdas (sin las de las gráficas). */
const row = (card: HTMLElement, label: string) => {
  const tr = within(card).getByRole('rowheader', { name: label }).closest('tr')!;
  return { tr, cells: Array.from(tr.querySelectorAll('td:not(.stat-bars):not(.chart-cell)'), (td) => String(td.textContent)) };
};

/** Pinta el panel con ese equipo, pasa el ratón por el primero y devuelve su tarjeta. */
function openCard(mons: PartyMon[]): HTMLElement {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} locale="es" />);
  send({ party: { mons, source: 'engine' } });
  open();
  fireEvent.mouseEnter(screen.getAllByRole('listitem')[0]);
  return screen.getByRole('tooltip');
}

describe('resumen al pasar el ratón por un Pokémon', () => {
  test('no se ve hasta que pasas el ratón, y se va al salir', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [feraligatr], source: 'engine' } });
    open();
    const item = screen.getByText('Gator').closest('li')!;
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(item);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.mouseLeave(item);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('también se abre con el teclado', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [feraligatr], source: 'engine' } });
    open();
    const item = screen.getByText('Gator').closest('li')!;
    expect(item.tabIndex).toBe(0);
    fireEvent.focus(item);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.blur(item);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('enseña estadísticas, IVs y EVs, con la que sube en rojo y la que baja en azul', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [feraligatr], source: 'engine' } });
    open();
    fireEvent.mouseEnter(screen.getByText('Gator').closest('li')!);
    const card = screen.getByRole('tooltip');

    expect(within(card).getByText('Firme')).toBeTruthy();
    // Valor, base (Feraligatr: 85/105/100/79/83/78), IV, EV.
    expect(row(card, 'PS').cells).toEqual(['231', '85', '31', '4']);
    expect(row(card, 'Velocidad').cells).toEqual(['160', '78', '31', '252']);
    expect(row(card, 'Ataque').tr.className).toBe('nat-up');
    expect(row(card, 'At. Esp.').tr.className).toBe('nat-down');
    expect(card.querySelectorAll('tr.nat-up, tr.nat-down')).toHaveLength(2);
  });

  test('la fila Total suma las stats base, los IVs y los EVs', () => {
    const card = openCard([feraligatr]);
    expect(row(card, 'Total').cells).toEqual(['', '530', '156', '508']);
  });

  test('las stats base son las de su forma', () => {
    const deoxys = mon('Deoxys', 386, { form: 1 }); // forma Ataque
    expect(row(openCard([deoxys]), 'Ataque').cells[1]).toBe('180');
  });

  test('la tarjeta no se cierra al llevar el ratón del Pokémon a la tarjeta', () => {
    const card = openCard([feraligatr]);
    fireEvent.mouseOut(screen.getAllByText('Gator')[0].closest('li')!, { relatedTarget: card });
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });

  test('con naturaleza neutra lo dice y no colorea nada', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [{ ...feraligatr, nature: 12 }], source: 'engine' } });
    open();
    fireEvent.mouseEnter(screen.getByText('Gator').closest('li')!);
    const card = screen.getByRole('tooltip');
    expect(within(card).getByText('Seria')).toBeTruthy();
    expect(card.querySelector('.nat-up, .nat-down')).toBeNull();
  });

  test('un huevo no enseña sus datos, como en el juego', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [{ ...feraligatr, egg: true }], source: 'engine' } });
    open();
    fireEvent.mouseEnter(screen.getByText('Huevo').closest('li')!);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('el ratón no cierra la tarjeta del Pokémon que tiene el foco del teclado', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [feraligatr, mon('Pidgey', 16)], source: 'engine' } });
    open();
    fireEvent.focus(screen.getByText('Gator').closest('li')!);
    const other = screen.getByText('Pidgey').closest('li')!;
    fireEvent.mouseEnter(other);
    fireEvent.mouseLeave(other);
    expect(within(screen.getByRole('tooltip')).getByText('Firme')).toBeTruthy();
  });

  test('si el equipo deja de estar disponible, al volver la tarjeta no reaparece abierta', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [feraligatr], source: 'engine' } });
    open();
    fireEvent.mouseEnter(screen.getByText('Gator').closest('li')!);
    send({ party: { reason: 'Todavía no hay equipo' } });
    send({ party: { mons: [feraligatr], source: 'engine' } });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('la tarjeta sigue abierta aunque llegue el siguiente mensaje del motor', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: { mons: [feraligatr], source: 'engine' } });
    open();
    fireEvent.mouseEnter(screen.getByText('Gator').closest('li')!);
    send({ party: { mons: [{ ...feraligatr, hp: 100 }], source: 'engine' } });
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });
});

test('eres una persona más de la sala: «Tú», con el equipo en miniatura y, al pulsarte, entero', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} locale="es" />);
  send({ party: { mons: [mon('CHIKORITA', 152)], source: 'engine' } });
  expect(screen.queryByText('CHIKORITA')).toBeNull();
  expect(document.querySelectorAll('.mini-mon')).toHaveLength(1);
  open();
  expect(screen.getByText('CHIKORITA')).toBeTruthy();
  open();
  expect(screen.queryByText('CHIKORITA')).toBeNull();
});

test('enseña el equipo, sin mapa ni coordenadas', () => {
  const { ch, send } = channel();
  const { container } = render(<StatusPanel channel={ch} locale="es" />);
  send({ party: { mons: [mon('CHIKORITA', 152)], source: 'engine' } });
  open();
  expect(container.textContent).not.toMatch(/Mapa|X \d/);
  expect(within(screen.getByText('CHIKORITA').closest('li')!).getByRole('meter', { name: 'PS 18 de 20' })).toBeTruthy();
  expect(screen.queryByText(/automáticamente/)).toBeNull();
});

// #127: en combate, la lógica manda el equipo de combate con los que están en el campo.
test('marca los Pokémon que están en el campo', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} locale="es" />);
  send({ party: { mons: [mon('GEODUDE', 74, { pid: 2 }), mon('CHIKORITA', 152)], source: 'engine', active: [1] } });
  open();
  const rows = screen.getAllByRole('listitem');
  expect(rows[0].getAttribute('aria-current')).toBeNull();
  expect(rows[1].getAttribute('aria-current')).toBe('true');
});

test('sale en el idioma que le da la ventana', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} locale="en" />);
  expect(screen.getByText('You')).toBeTruthy();
  expect(screen.getByText('Waiting for the game…')).toBeTruthy();
  send({ party: { mons: [feraligatr], source: 'scan' }, care: 'battle' });
  const heal = screen.getByRole('button', { name: 'Heal your team' });
  expect([heal.textContent, heal.title]).toEqual(['Heal', "You can't heal during a battle"]);
  fireEvent.click(screen.getByRole('button', { name: 'You' }));
  expect(screen.getByText('team found automatically')).toBeTruthy();
});

test('marca el equipo encontrado buscando en la memoria', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} locale="es" />);
  send({ party: { mons: [mon('Fuego', 155)], source: 'scan' } });
  open();
  expect(screen.getByText('equipo encontrado automáticamente')).toBeTruthy();
});

test('si no hay equipo, dice por qué', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} locale="es" />);
  send({ party: { reason: 'Todavía no hay equipo' } });
  expect(screen.getByText('Todavía no hay equipo')).toBeTruthy();
});

test('no interpreta HTML en los motes', () => {
  const { ch, send } = channel();
  const { container } = render(<StatusPanel channel={ch} locale="es" />);
  send({ party: { mons: [mon('<b>x</b>', 1)], source: 'engine' } });
  open();
  expect(container.querySelector('b')).toBeNull();
});

test('antes del primer mensaje, espera sin errores', () => {
  const { ch } = channel();
  render(<StatusPanel channel={ch} locale="es" />);
  expect(screen.getByText('Tú')).toBeTruthy();
  expect(screen.getByText(/Esperando/)).toBeTruthy();
});

test('pide por su canal los sprites del equipo, y que lleguen no toca lo demás (ADR 0035)', () => {
  const { ch, asked, send } = channel();
  render(<StatusPanel channel={ch} locale="es" />);
  const chikorita = mon('CHIKORITA', 152);
  send({ party: { mons: [chikorita], source: 'engine' } });
  open();
  expect(asked.filter((m) => 't' in m && m.t === 'sprites')).toContainEqual({ t: 'sprites', looks: [lookOf(chikorita)] }); // y los nombres, que la lógica aún no contesta
  expect(asked.filter((m) => 't' in m && m.t === 'names')).toEqual([{ t: 'names' }]);
  send({ t: 'sprite', key: 'otro', sprite: null });
  expect(screen.getByText('CHIKORITA')).toBeTruthy();
});

// ADR 0063: el botón de curar, junto al título.
describe('curar el equipo', () => {
  const team = { mons: [mon('Poto', 155)], source: 'engine' as const };
  const healButton = () => screen.queryByRole('button', { name: /curar/i });

  test('sin `care`, no hay botón: este juego no sabe curar', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: team });
    expect(healButton()).toBeNull();
  });

  test('tampoco si en esta versión no se sabe hacer', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: team, care: 'unsupported' });
    expect(healButton()).toBeNull();
  });

  test('se puede: al pulsar lo pide, dice que está curando hasta que el juego acaba', () => {
    const { ch, send, asked } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: team, care: null });
    const button = healButton()!;
    expect(button.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(button);
    expect(asked).toContainEqual({ t: 'heal' });
    expect(button.textContent).toMatch(/Curando/);
    send({ t: 'heal-result', result: 'healed', notice: '¡Tu equipo está como nuevo!' });
    expect(screen.queryByText('¡Tu equipo está como nuevo!')).toBeNull(); // lo notifica la app sobre el juego
    expect(button.textContent).toMatch(/^Curar$/);
  });

  test('mientras cura, otro clic no pide otra vez', () => {
    const { ch, send, asked } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: team, care: null });
    fireEvent.click(healButton()!);
    fireEvent.click(healButton()!);
    expect(asked.filter((m) => 't' in m && m.t === 'heal')).toHaveLength(1);
  });

  test.each([
    ['battle', 'No se puede durante un combate'],
    ['not-on-field', 'Sal al mapa para curar'],
    ['healthy', 'Tu equipo ya está en plena forma'],
  ] as const)('con %s, desactivado y con el motivo al pasar el ratón; un clic no pide nada', (care, why) => {
    const { ch, send, asked } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: team, care });
    const button = healButton()!;
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('title')).toBe(why);
    fireEvent.click(button);
    expect(asked.filter((m) => 't' in m && m.t === 'heal')).toEqual([]);
  });

  test('si no se ha podido, se puede volver a pedir', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} locale="es" />);
    send({ party: team, care: null });
    fireEvent.click(healButton()!);
    send({ t: 'heal-result', result: 'timeout', notice: 'El juego no ha respondido: prueba otra vez', failed: true });
    expect(healButton()!.textContent).toMatch(/^Curar$/);
    expect(healButton()!.getAttribute('aria-disabled')).toBe('false');
  });
});

test('para la portada: el equipo de un mensaje y si el jugador está libre en el mapa', () => {
  const party = { mons: [feraligatr], source: 'engine' as const };
  expect(teamIn({ party })).toEqual([feraligatr]);
  for (const m of [{ party: { reason: 'Sin partida' } }, { t: 'sprite', key: '1', sprite: null }, null, 7]) expect(teamIn(m)).toBeUndefined();
  expect(freeIn({ party, care: null })).toBe(true);
  expect(freeIn({ party, care: 'healthy' })).toBe(true);
  for (const m of [{ party }, { party, care: 'battle' }, { party, care: 'not-on-field' }, null]) expect(freeIn(m)).toBe(false);
});
