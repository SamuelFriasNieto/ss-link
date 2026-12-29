// @vitest-environment jsdom
import type { PlacedScreen, UiChannel } from '@ss-link/core';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';
import { resetFollowed } from './follow';
import { FriendsOnMapOverlay } from './Overlay';

afterEach(() => {
  cleanup();
  resetFollowed();
  vi.restoreAllMocks();
});

const top: PlacedScreen = { area: { x: 0, y: 0, width: 256, height: 192, touch: false }, left: 0, top: 0, width: 512, height: 384 };

function setup() {
  let cb: (m: FriendsOnMapMsg | FriendsOnMapRequest) => void = () => {};
  const asked: unknown[] = [];
  const channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest> = { post: (m) => void asked.push(m), on: (c) => ((cb = c), { dispose() {} }) };
  const view = render(<FriendsOnMapOverlay locale="es" channel={channel} screens={[top]} width={600} height={400} />);
  return { asked, view, send: (m: FriendsOnMapMsg) => act(() => cb(m)) };
}

describe('FriendsOnMapOverlay: lo que se dibuja encima del juego (ADR 0048)', () => {
  test('un lienzo del tamaño del hueco del juego, que no se lee ni recibe el ratón; al montarse pide el estado', () => {
    const { asked, view } = setup();
    const canvas = view.container.querySelector('canvas')!;
    expect(canvas.className).toBe('game-overlay');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect([canvas.width, canvas.height]).toEqual([600, 400]);
    expect(asked).toEqual([{ ready: true }]);
  });

  test('mientras el hueco del juego no tiene tamaño (la ventana aún no se ve), no hay lienzo: uno de 0 px no se puede copiar', () => {
    const channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest> = { post: () => {}, on: () => ({ dispose() {} }) };
    const view = render(<FriendsOnMapOverlay locale="es" channel={channel} screens={[top]} width={0} height={400} />);
    expect(view.container.querySelector('canvas')).toBeNull();
  });

  test('sin contexto 2D (o mientras llega), no falla', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { send } = setup();
    expect(() => send({ friends: [], spots: null, emotes: { self: 'heart', friends: {} }, reason: null })).not.toThrow();
  });
});
