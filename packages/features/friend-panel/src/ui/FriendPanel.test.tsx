// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { FriendPanelMsg, FriendPanelRequest } from '../messages';
import { FriendPanel } from './FriendPanel';

afterEach(cleanup);

function channel() {
  let cb: (m: FriendPanelMsg | FriendPanelRequest) => void = () => {};
  const asked: unknown[] = [];
  const ch: UiChannel<FriendPanelMsg | FriendPanelRequest> = { post: (m) => void asked.push(m), on: (c) => ((cb = c), { dispose() {} }) };
  return { ch, asked, send: (m: FriendPanelMsg) => act(() => cb(m)) };
}

const fuego = { pid: 8, species: 155, nickname: 'Fuego', level: 7, hp: 22, maxHp: 24 };

describe('FriendPanel', () => {
  test('al montarse, pide el estado a la lógica (su primer mensaje puede haber llegado antes)', () => {
    const { ch, asked } = channel();
    render(<FriendPanel channel={ch} />);
    expect(asked).toEqual([{ t: 'ready' }]);
  });

  test('un equipo vacío lo dice', () => {
    const { ch, send } = channel();
    render(<FriendPanel channel={ch} />);
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', position: { mapId: 1, x: 1, y: 1 }, party: [] }] });
    expect(screen.getByText('Sin Pokémon en el equipo')).toBeTruthy();
  });

  test('sin nadie más en la sala, lo dice', () => {
    const { ch, send } = channel();
    render(<FriendPanel channel={ch} />);
    send({ friends: [] });
    expect(screen.getByText(/No hay nadie más en la sala/)).toBeTruthy();
  });

  test('de cada amigo: nombre, juego, posición y equipo', () => {
    const { ch, send } = channel();
    render(<FriendPanel channel={ch} />);
    send({ friends: [{ id: 'p1', name: 'Pablo', game: 'SoulSilver', position: { mapId: 70, x: 1, y: 2 }, party: [fuego] }] });
    expect(screen.getByText('Pablo')).toBeTruthy();
    expect(screen.getByText(/SoulSilver/)).toBeTruthy();
    expect(screen.getByText('Mapa 70 · X 1 · Y 2')).toBeTruthy();
    expect(screen.getByText('Fuego (Cyndaquil) Nv. 7 — PS 22/24')).toBeTruthy();
  });

  test('los motivos, una sola vez si son el mismo', () => {
    const { ch, send } = channel();
    render(<FriendPanel channel={ch} />);
    send({
      friends: [
        { id: 'p1', name: 'Ana', game: null, position: { reason: 'Sin juego cargado' }, party: { reason: 'Sin juego cargado' } },
        { id: 'p2', name: 'Pablo', game: 'SoulSilver', position: { reason: 'En otro mundo (sinnoh)' }, party: { reason: 'Su equipo no está disponible' } },
      ],
    });
    expect(screen.getAllByText('Sin juego cargado')).toHaveLength(1);
    expect(screen.getByText(/sin juego/)).toBeTruthy();
    expect(screen.getByText('En otro mundo (sinnoh)')).toBeTruthy();
    expect(screen.getByText('Su equipo no está disponible')).toBeTruthy();
  });

  test('nombres, juegos y motes se muestran como texto, nunca como HTML', () => {
    const { ch, send } = channel();
    const { container } = render(<FriendPanel channel={ch} />);
    send({ friends: [{ id: 'p1', name: '<b>P</b>', game: '<i>J</i>', position: { mapId: 1, x: 1, y: 1 }, party: [{ ...fuego, nickname: '<u>M</u>' }] }] });
    expect(container.querySelector('b, i, u')).toBeNull();
    expect(screen.getByText('<b>P</b>')).toBeTruthy();
  });
});
