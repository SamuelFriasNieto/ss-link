// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';
import { followed, resetFollowed } from './follow';
import { FriendsOnMap } from './FriendsOnMap';
import { COLORS } from './plan';

afterEach(() => {
  cleanup();
  resetFollowed();
});

const msg = (friends: FriendsOnMapMsg['friends']): FriendsOnMapMsg => ({ friends, spots: null, emotes: { self: null, friends: {} }, reason: null });
const ana = { id: 'p1', name: 'Ana', where: { kind: 'near', tiles: 3, dx: 3, dy: 0 } } as const;
const leo = { id: 'p2', name: 'Leo', where: { kind: 'map' } } as const;

function setup() {
  let cb: (m: FriendsOnMapMsg | FriendsOnMapRequest) => void = () => {};
  const asked: unknown[] = [];
  const channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest> = { post: (m) => void asked.push(m), on: (c) => ((cb = c), { dispose() {} }) };
  const view = render(<FriendsOnMap channel={channel} />);
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name: new RegExp(`${name}$`) });
  return { asked, view, button, send: (m: FriendsOnMapMsg) => act(() => cb(m)) };
}

describe('FriendsOnMap: seguir a un amigo (ADR 0048)', () => {
  // Va dentro de la sección de la sala: sin título propio.
  test('no tiene título propio, y al montarse pide el estado', () => {
    const { asked } = setup();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(asked).toEqual([{ ready: true }]);
  });

  test('ya no hay interruptor para ver a los amigos', () => {
    setup();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  test('un botón «Seguir» por amigo; de fábrica no se sigue a nadie', () => {
    const { send, button } = setup();
    send(msg([ana, leo]));
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(button('Ana').getAttribute('aria-pressed')).toBe('false');
    expect(button('Ana').textContent).toContain('Seguir');
  });

  test('al pulsarlo se sigue, a varios a la vez, en orden; al pulsarlo otra vez, se deja', () => {
    const { send, button } = setup();
    send(msg([ana, leo]));
    fireEvent.click(button('Leo'));
    fireEvent.click(button('Ana'));
    expect(followed()).toEqual(['p2', 'p1']);
    expect(button('Ana').getAttribute('aria-pressed')).toBe('true');
    expect(button('Ana').textContent).toContain('Siguiendo');
    // Con el color de su etiqueta y su flecha: el segundo seguido, el segundo color.
    expect(button('Ana').querySelector('circle')?.getAttribute('fill')).toBe(COLORS[1]);
    fireEvent.click(button('Leo'));
    expect(followed()).toEqual(['p1']);
  });

  test('quien se va de la sala deja de seguirse', () => {
    const { send, button } = setup();
    send(msg([ana, leo]));
    fireEvent.click(button('Ana'));
    send(msg([leo]));
    expect(followed()).toEqual([]);
  });

  test('los nombres son texto, nunca HTML', () => {
    const { send, view } = setup();
    send(msg([{ ...ana, name: '<b>Ana</b>' }]));
    expect(screen.getByText('<b>Ana</b>')).toBeTruthy();
    expect(view.container.querySelector('b')).toBeNull();
  });

  test('sin nadie en la sala, nada', () => {
    const { send, view } = setup();
    send(msg([]));
    expect(view.container.textContent).toBe('');
  });

  test('tras usarlo con el ratón, el teclado vuelve al juego; con el teclado, se queda', () => {
    const { send, button } = setup();
    send(msg([ana]));
    button('Ana').focus();
    fireEvent.click(button('Ana')); // con la barra espaciadora
    expect(document.activeElement).toBe(button('Ana'));
    fireEvent.pointerDown(button('Ana'));
    fireEvent.click(button('Ana'));
    expect(document.activeElement).not.toBe(button('Ana'));
  });
});
