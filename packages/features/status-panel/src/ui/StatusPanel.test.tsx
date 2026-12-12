// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import type { PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { StatusMsg } from '../messages';
import { StatusPanel } from './StatusPanel';

afterEach(cleanup);

/** Canal falso: `send` simula un mensaje que llega de la lógica del motor. */
function channel() {
  let cb: (m: StatusMsg) => void = () => {};
  const ch: UiChannel<StatusMsg> = { post: () => {}, on: (f) => ((cb = f), { dispose: () => (cb = () => {}) }) };
  return { ch, send: (m: StatusMsg) => act(() => cb(m)) };
}

const mon = (nickname: string, species: number, extra: Partial<PartyMon> = {}) =>
  partyMon({ pid: 1, species, nickname, level: 5, hp: 18, maxHp: 20, ...extra });

const at = { world: 'johto', mapId: 1, x: 1, y: 1 };

/** Feraligatr Firme (sube Ataque, baja At. Esp.) con su reparto de EVs. */
const feraligatr = mon('Gator', 160, {
  nature: 3,
  stats: { hp: 231, atk: 185, def: 142, spa: 98, spd: 120, spe: 160 },
  ivs: { hp: 31, atk: 28, def: 20, spa: 15, spd: 31, spe: 31 },
  evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
});

/** La fila de la tabla de la tarjeta para una estadística, como texto de sus celdas. */
const row = (card: HTMLElement, label: string) => {
  const tr = within(card).getByRole('rowheader', { name: label }).closest('tr')!;
  return { tr, cells: Array.from(tr.querySelectorAll('td'), (td) => td.textContent).map(String) };
};

describe('resumen al pasar el ratón por un Pokémon', () => {
  test('no se ve hasta que pasas el ratón, y se va al salir', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [feraligatr], source: 'engine' } });
    const item = screen.getByText(/^Gator/).closest('li')!;
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(item);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.mouseLeave(item);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('también se abre con el teclado', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [feraligatr], source: 'engine' } });
    const item = screen.getByText(/^Gator/).closest('li')!;
    expect(item.tabIndex).toBe(0);
    fireEvent.focus(item);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.blur(item);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('enseña estadísticas, IVs y EVs, con la que sube en rojo y la que baja en azul', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [feraligatr], source: 'engine' } });
    fireEvent.mouseEnter(screen.getByText(/^Gator/).closest('li')!);
    const card = screen.getByRole('tooltip');

    expect(within(card).getByText('Naturaleza Firme')).toBeTruthy();
    expect(row(card, 'PS').cells).toEqual(['231', '31', '4']);
    expect(row(card, 'Velocidad').cells).toEqual(['160', '31', '252']);
    expect(row(card, 'Ataque').tr.className).toBe('nat-up');
    expect(row(card, 'At. Esp.').tr.className).toBe('nat-down');
    expect(card.querySelectorAll('tr.nat-up, tr.nat-down')).toHaveLength(2);
    expect(card.querySelector('svg')).toBeTruthy(); // la estrella de EVs
  });

  test('con naturaleza neutra lo dice y no colorea nada', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [{ ...feraligatr, nature: 12 }], source: 'engine' } });
    fireEvent.mouseEnter(screen.getByText(/^Gator/).closest('li')!);
    const card = screen.getByRole('tooltip');
    expect(within(card).getByText('Naturaleza Seria (neutra)')).toBeTruthy();
    expect(card.querySelector('.nat-up, .nat-down')).toBeNull();
  });

  test('un huevo no enseña sus datos, como en el juego', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [{ ...feraligatr, egg: true }], source: 'engine' } });
    fireEvent.mouseEnter(screen.getByText(/^Gator/).closest('li')!);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('el ratón no cierra la tarjeta del Pokémon que tiene el foco del teclado', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [feraligatr, mon('Pidgey', 16)], source: 'engine' } });
    fireEvent.focus(screen.getByText(/^Gator/).closest('li')!);
    const other = screen.getByText(/^Pidgey/).closest('li')!;
    fireEvent.mouseEnter(other);
    fireEvent.mouseLeave(other);
    expect(within(screen.getByRole('tooltip')).getByText('Naturaleza Firme')).toBeTruthy();
  });

  test('si el equipo deja de estar disponible, al volver la tarjeta no reaparece abierta', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [feraligatr], source: 'engine' } });
    fireEvent.mouseEnter(screen.getByText(/^Gator/).closest('li')!);
    send({ position: at, party: { reason: 'Todavía no hay equipo' } });
    send({ position: at, party: { mons: [feraligatr], source: 'engine' } });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('la tarjeta sigue abierta aunque llegue el siguiente mensaje del motor', () => {
    const { ch, send } = channel();
    render(<StatusPanel channel={ch} />);
    send({ position: at, party: { mons: [feraligatr], source: 'engine' } });
    fireEvent.mouseEnter(screen.getByText(/^Gator/).closest('li')!);
    send({ position: at, party: { mons: [{ ...feraligatr, hp: 100 }], source: 'engine' } });
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });
});

test('muestra mapa, posición y equipo como en la fase 1', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} />);
  send({ position: { world: 'johto', mapId: 60, x: 695, y: 399 }, party: { mons: [mon('CHIKORITA', 152)], source: 'engine' } });
  expect(screen.getByText('Mapa 60 · X 695 · Y 399')).toBeTruthy();
  expect(screen.getByText('CHIKORITA (Chikorita) Nv. 5 — PS 18/20')).toBeTruthy();
  expect(screen.queryByText(/automáticamente/)).toBeNull();
});

test('marca el equipo encontrado buscando en la memoria', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} />);
  send({ position: { world: 'johto', mapId: 1, x: 1, y: 1 }, party: { mons: [mon('Fuego', 155)], source: 'scan' } });
  expect(screen.getByText('equipo encontrado automáticamente')).toBeTruthy();
});

test('muestra los motivos cuando algo no está disponible', () => {
  const { ch, send } = channel();
  render(<StatusPanel channel={ch} />);
  send({ position: { reason: 'No hay datos para esta versión (IPGE)' }, party: { reason: 'Todavía no hay equipo' } });
  expect(screen.getByText('No hay datos para esta versión (IPGE)')).toBeTruthy();
  expect(screen.getByText('Todavía no hay equipo')).toBeTruthy();
});

test('no interpreta HTML en los motes', () => {
  const { ch, send } = channel();
  const { container } = render(<StatusPanel channel={ch} />);
  send({ position: { world: 'johto', mapId: 1, x: 1, y: 1 }, party: { mons: [mon('<b>x</b>', 1)], source: 'engine' } });
  expect(container.querySelector('b')).toBeNull();
});

test('antes del primer mensaje, espera sin errores', () => {
  const { ch } = channel();
  render(<StatusPanel channel={ch} />);
  expect(screen.getByText(/Esperando/)).toBeTruthy();
});
