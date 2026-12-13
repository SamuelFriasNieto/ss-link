// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';
import { FriendsOnMap } from './FriendsOnMap';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function setup() {
  let cb: (m: FriendsOnMapMsg | FriendsOnMapRequest) => void = () => {};
  const asked: unknown[] = [];
  const channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest> = { post: (m) => void asked.push(m), on: (c) => ((cb = c), { dispose() {} }) };
  const view = render(<FriendsOnMap channel={channel} />);
  const box = () => screen.getByRole<HTMLInputElement>('checkbox', { name: 'Ver a mis amigos en el juego' });
  return { asked, view, box, send: (m: FriendsOnMapMsg) => act(() => cb(m)) };
}

describe('FriendsOnMap', () => {
  // Va dentro de la sección de la sala: es una casilla, no un panel.
  test('no tiene título propio', () => {
    setup();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  test('viene encendido y se lo dice a la lógica al montarse', () => {
    const { asked, box } = setup();
    expect(box().checked).toBe(true);
    expect(asked).toEqual([{ enabled: true }]);
  });

  test('al apagarlo avisa a la lógica, y se recuerda la próxima vez', () => {
    const { asked, box, view } = setup();
    fireEvent.click(box());
    expect(asked.at(-1)).toEqual({ enabled: false });
    view.unmount();
    const again = setup();
    expect(again.box().checked).toBe(false);
    expect(again.asked).toEqual([{ enabled: false }]);
  });

  test.each([
    [['Ana'], 'Ves a Ana.'],
    [['Ana', 'Leo'], 'Ves a Ana y Leo.'],
    [['Ana', 'Leo', 'Eva'], 'Ves a Ana, Leo y Eva.'],
    [[], 'Ahora no ves a ningún amigo.'],
  ])('a quién se ve: %j', (seen, text) => {
    const { send } = setup();
    send({ seen, reason: null });
    expect(screen.getByText(text)).toBeTruthy();
  });

  test('los nombres son texto, nunca HTML', () => {
    const { send, view } = setup();
    send({ seen: ['<b>Ana</b>'], reason: null });
    expect(screen.getByText('Ves a <b>Ana</b>.')).toBeTruthy();
    expect(view.container.querySelector('b')).toBeNull();
  });

  test('si ahora o en esta versión del juego no se puede, dice por qué', () => {
    const { send } = setup();
    send({ seen: [], reason: 'Esta versión del juego no se reconoce' });
    expect(screen.getByText('Esta versión del juego no se reconoce: no puedes ver a los demás.')).toBeTruthy();
  });

  test('apagado, no dice a quién se ve', () => {
    const { box, send } = setup();
    fireEvent.click(box());
    send({ seen: [], reason: null });
    expect(screen.queryByText(/ningún amigo/)).toBeNull();
  });

  test('tras usarlo con el ratón, el teclado vuelve al juego; con el teclado, se queda', () => {
    const { box } = setup();
    box().focus();
    fireEvent.click(box()); // con la barra espaciadora
    expect(document.activeElement).toBe(box());
    fireEvent.pointerDown(box());
    fireEvent.click(box());
    expect(document.activeElement).not.toBe(box());
  });
});
