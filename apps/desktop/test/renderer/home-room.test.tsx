// @vitest-environment jsdom
import type { RoomState } from '@ss-link/adapter-network-websocket';
import type { RoomPeer } from '@ss-link/core';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { HomeRoom } from '../../src/renderer/HomeRoom';
import type { RoomView } from '../../src/renderer/Room';

afterEach(cleanup);

const buttons = (state: RoomState, names: string[] = []) => {
  const none = () => ({ dispose() {} });
  const peers = names.map((name, i) => ({ id: `p${i}`, name, hello: null }) as unknown as RoomPeer);
  const room: RoomView = { state, peers, onState: none, onPeers: none, join() {}, leave() {} };
  render(<HomeRoom locale="es" room={room} open={null} onOpen={() => {}} />);
  return screen.getAllByRole('button').map((b) => b.textContent);
};
const inside = { s: 'in', code: 'K7QX2M', self: 'yo' } as unknown as RoomState;

test('fuera de la sala se puede crear una o entrar con un código', () => {
  expect(buttons({ s: 'out' })).toEqual(['Crear sala', 'Tengo un código']);
});

test('dentro, el botón dice con quién estás; a solas, el código para pasarlo', () => {
  expect(buttons(inside)).toEqual(['Sala K7QX2M']);
  cleanup();
  expect(buttons(inside, ['Leo'])).toEqual(['En la sala con Leo']);
  cleanup();
  expect(buttons(inside, ['Leo', 'Eva'])).toEqual(['En la sala con 2 amigos']);
});
