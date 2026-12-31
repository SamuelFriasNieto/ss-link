// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JOYPAD } from '../../src/renderer/controls';
import { directionsAt, PAD, roomBesidePad } from '../../src/renderer/touch-pad';
import { TouchPad } from '../../src/renderer/TouchPad';

const bits = (...names: (keyof typeof JOYPAD)[]) => names.reduce((m, n) => m | (1 << JOYPAD[n]), 0);

afterEach(cleanup);

describe('la cruceta', () => {
  test('cada lado es su dirección, y las esquinas son dos a la vez', () => {
    expect(directionsAt(0, -0.8)).toBe(bits('UP'));
    expect(directionsAt(0.8, 0.1)).toBe(bits('RIGHT'));
    expect(directionsAt(-0.7, 0.7)).toBe(bits('LEFT', 'DOWN'));
  });

  test('en el centro no hay dirección, y fuera de ella sigue la que llevaba el dedo', () => {
    expect(directionsAt(0.05, -0.1)).toBe(0);
    expect(directionsAt(0, 5)).toBe(bits('DOWN'));
  });
});

describe('el sitio que deja al juego', () => {
  test('en vertical, la botonera va debajo', () => {
    expect(roomBesidePad({ width: 351, height: 560 })).toEqual({ pad: 'below', room: { left: 0, top: 0, width: 351, height: 560 - PAD.below } });
  });

  test('en horizontal, media a cada lado', () => {
    expect(roomBesidePad({ width: 732, height: 351 })).toEqual({ pad: 'sides', room: { left: PAD.side, top: 0, width: 732 - 2 * PAD.side, height: 351 } });
  });

  test('en horizontal es lo que miden en style.css, y separados del borde, donde el móvil retiene los toques', () => {
    const sides = /\.touch-pad\.sides \{([^}]*)\}/.exec(readFileSync('src/renderer/style.css', 'utf8'))?.[1] ?? '';
    const edge = Number(/--edge: (\d+)px/.exec(sides)?.[1]);
    const column = Number(/ \/ (\d+)px minmax/.exec(sides)?.[1]);
    expect(edge).toBeGreaterThanOrEqual(24);
    expect(PAD.side).toBe(edge + column + 6);
  });

  test('al dejar el dedo en un botón, el móvil no selecciona su texto', () => {
    const button = /\nbutton \{([^}]*)\}/.exec(readFileSync('src/renderer/style.css', 'utf8'))?.[1];
    expect(button).toContain('user-select: none');
  });

  test('en un hueco diminuto no sale nada negativo', () => {
    expect(roomBesidePad({ width: 10, height: 20 }).room.height).toBe(0);
    expect(roomBesidePad({ width: 20, height: 10 }).room.width).toBe(0);
  });
});

describe('los botones', () => {
  const pressed = vi.fn();
  const button = (name: string) => screen.getByRole('button', { name });
  const pad = (withoutXY = false) => render(<TouchPad place="below" locale="es" withoutXY={withoutXY} onButtons={pressed} />);
  beforeEach(() => pressed.mockClear());

  test('pulsar uno y soltarlo', () => {
    pad();
    fireEvent.pointerDown(button('A'), { pointerId: 1 });
    expect(pressed).toHaveBeenLastCalledWith(bits('A'));
    fireEvent.pointerUp(button('A'), { pointerId: 1 });
    expect(pressed).toHaveBeenLastCalledWith(0);
  });

  test('dos dedos a la vez: andar corriendo', () => {
    pad();
    const cross = screen.getByRole('group', { name: 'Cruceta' });
    cross.getBoundingClientRect = () => ({ left: 0, top: 0, width: 132, height: 132 }) as DOMRect;
    fireEvent.pointerDown(button('B'), { pointerId: 1 });
    fireEvent.pointerDown(cross, { pointerId: 2, clientX: 66, clientY: 10 });
    expect(pressed).toHaveBeenLastCalledWith(bits('B', 'UP'));
    // El dedo resbala por la cruceta sin levantarse.
    fireEvent.pointerMove(cross, { pointerId: 2, clientX: 125, clientY: 66 });
    expect(pressed).toHaveBeenLastCalledWith(bits('B', 'RIGHT'));
    fireEvent.pointerCancel(cross, { pointerId: 2 });
    expect(pressed).toHaveBeenLastCalledWith(bits('B'));
  });

  test('se ve lo que se está pulsando, y en la cruceta, qué dirección', () => {
    pad();
    const cross = screen.getByRole('group', { name: 'Cruceta' });
    cross.getBoundingClientRect = () => ({ left: 0, top: 0, width: 132, height: 132 }) as DOMRect;
    const lit = () => [...document.querySelectorAll('.touch-pad .on')].map((e) => e.classList[0]);
    fireEvent.pointerDown(button('B'), { pointerId: 1 });
    fireEvent.pointerDown(cross, { pointerId: 2, clientX: 125, clientY: 66 });
    expect(lit()).toEqual(['right', 'b']);
    fireEvent.pointerUp(button('B'), { pointerId: 1 });
    fireEvent.pointerUp(cross, { pointerId: 2 });
    expect(lit()).toEqual([]);
  });

  test('pasar por la cruceta sin tocarla no hace nada', () => {
    pad();
    fireEvent.pointerMove(screen.getByRole('group', { name: 'Cruceta' }), { pointerId: 1, clientX: 5, clientY: 5 });
    expect(pressed).not.toHaveBeenCalled();
  });

  test('una consola sin X ni Y no los enseña', () => {
    pad(true);
    expect(screen.queryByRole('button', { name: 'X' })).toBeNull();
    expect(button('A')).toBeTruthy();
  });

  test('si el sistema se queda con el dedo sin avisar de que se ha levantado, lo suelta', () => {
    pad();
    const cross = screen.getByRole('group', { name: 'Cruceta' });
    cross.getBoundingClientRect = () => ({ left: 0, top: 0, width: 132, height: 132 }) as DOMRect;
    fireEvent.pointerDown(button('A'), { pointerId: 1 });
    fireEvent.pointerDown(cross, { pointerId: 2, clientX: 66, clientY: 10 });
    fireEvent.lostPointerCapture(button('A'), { pointerId: 1 });
    expect(pressed).toHaveBeenLastCalledWith(bits('UP'));
    fireEvent.lostPointerCapture(cross, { pointerId: 2 });
    expect(pressed).toHaveBeenLastCalledWith(0);
  });

  test('si desaparece con un botón pulsado, lo suelta', () => {
    const { unmount } = pad();
    fireEvent.pointerDown(button('Start'), { pointerId: 1 });
    unmount();
    expect(pressed).toHaveBeenLastCalledWith(0);
  });
});
