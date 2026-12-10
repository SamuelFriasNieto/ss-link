// @vitest-environment jsdom
import type { InputState } from '@ss-link/core';
import { beforeEach, describe, expect, test } from 'vitest';
import { Input, JOYPAD } from '../../src/renderer/input';

let input: Input;
let canvas: HTMLCanvasElement;
let changes: InputState[];

const pressed = (id: number) => (input.state.buttons >> id) & 1;

beforeEach(() => {
  document.body.innerHTML = '<canvas width="256" height="384"></canvas>';
  canvas = document.querySelector('canvas')!;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 384, right: 256, bottom: 384, x: 0, y: 0, toJSON() {} }) as DOMRect;
  const mine: InputState[] = []; // las instancias de tests anteriores siguen escuchando en window
  changes = mine;
  input = new Input(window, canvas, (s) => mine.push(s));
});

describe('teclado', () => {
  test('X pulsa A y al soltar deja de pulsarla, avisando de cada cambio', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(pressed(JOYPAD.A)).toBe(1);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' }));
    expect(pressed(JOYPAD.A)).toBe(0);
    expect(changes.map((s) => s.buttons)).toEqual([1 << JOYPAD.A, 0]);
  });

  test('mantener una tecla (repetición) no genera cambios nuevos', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', repeat: true }));
    expect(changes).toHaveLength(1);
  });

  test('escribir en un campo de texto no pulsa botones del juego', () => {
    const field = document.createElement('input');
    document.body.append(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', bubbles: true }));
    expect(pressed(JOYPAD.A)).toBe(0);
  });

  test('al perder el foco se sueltan las teclas', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
    window.dispatchEvent(new Event('blur'));
    expect(pressed(JOYPAD.UP)).toBe(0);
  });
});

describe('pantalla táctil con el ratón', () => {
  test('pulsar en el centro de la pantalla de abajo', () => {
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 128, clientY: 288, button: 0, bubbles: true }));
    expect(input.state.pointer.pressed).toBe(true);
    expect(Math.abs(input.state.pointer.x)).toBeLessThanOrEqual(0x7fff * 0.02);
    expect(input.state.pointer.y).toBeGreaterThan(0x3fff * 0.98);
    expect(input.state.pointer.y).toBeLessThan(0x3fff * 1.02);
  });

  test('soltar el botón', () => {
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 10, clientY: 300, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    expect(input.state.pointer.pressed).toBe(false);
  });
});
