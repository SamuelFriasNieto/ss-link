// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';
import { followed, resetFollowed } from './follow';
import { FollowButton } from './FollowButton';
import { FriendsOnMapOverlay } from './Overlay';
import { COLORS } from './plan';

afterEach(() => {
  cleanup();
  resetFollowed();
});

const msg = (friends: FriendsOnMapMsg['friends']): FriendsOnMapMsg => ({ friends, spots: null, emotes: { self: null, friends: {} }, reason: null });
const ana = { id: 'p1', name: 'Ana', where: { kind: 'near', tiles: 3, dx: 3, dy: 0 } } as const;
const leo = { id: 'p2', name: 'Leo', where: { kind: 'map' } } as const;

/** Los botones de Ana y Leo, cada uno en su fila, y lo que va encima del juego, por el mismo canal. */
function setup() {
  const listeners = new Set<(m: FriendsOnMapMsg | FriendsOnMapRequest) => void>();
  const asked: unknown[] = [];
  const channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest> = {
    post: (m) => void asked.push(m),
    on: (c) => (listeners.add(c), { dispose: () => void listeners.delete(c) }),
  };
  const view = render(
    <>
      <FollowButton locale="es" channel={channel} id="p1" />
      <FollowButton locale="es" channel={channel} id="p2" />
      <FriendsOnMapOverlay locale="es" channel={channel} screens={[]} width={0} height={0} />
    </>,
  );
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name: `Seguir a ${name}` });
  return { asked, view, button, send: (m: FriendsOnMapMsg) => act(() => listeners.forEach((cb) => cb(m))) };
}

describe('FollowButton: seguir a un amigo (ADR 0048)', () => {
  test('al montarse pide el estado, y hasta que se sabe que está en el mapa no sale', () => {
    const { asked, view } = setup();
    expect(asked).toContainEqual({ ready: true });
    expect(view.container.textContent).toBe('');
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

  test('en inglés', () => {
    const send = new Set<(m: FriendsOnMapMsg) => void>();
    render(<FollowButton locale="en" channel={{ post: () => {}, on: (c) => (send.add(c), { dispose: () => void send.delete(c) }) }} id="p1" />);
    act(() => send.forEach((cb) => cb(msg([ana]))));
    const button = screen.getByRole('button', { name: 'Follow Ana' });
    expect(button.textContent).toBe('Follow');
    fireEvent.click(button);
    expect(button.textContent).toContain('Following');
    fireEvent.click(button);
  });

  test('quien se va de la sala deja de seguirse, aunque no se vea su botón', () => {
    const { send, button } = setup();
    send(msg([ana, leo]));
    fireEvent.click(button('Ana'));
    send(msg([leo]));
    expect(followed()).toEqual([]);
  });
});
