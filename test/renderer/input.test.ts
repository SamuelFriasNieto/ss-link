// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from 'vitest';
import { Input } from '../../src/renderer/input';
import { DEVICE_JOYPAD, DEVICE_POINTER, JOYPAD, POINTER } from '../../src/core/libretro-types';

let input: Input;
let canvas: HTMLCanvasElement;

beforeEach(() => {
  document.body.innerHTML = '<canvas width="256" height="384"></canvas>';
  canvas = document.querySelector('canvas')!;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 384, right: 256, bottom: 384, x: 0, y: 0, toJSON() {} }) as DOMRect;
  input = new Input(window as unknown as HTMLElement, canvas);
});

describe('teclado', () => {
  test('X pulsa A y al soltar deja de pulsarla', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(input.state(0, DEVICE_JOYPAD, 0, JOYPAD.A)).toBe(1);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' }));
    expect(input.state(0, DEVICE_JOYPAD, 0, JOYPAD.A)).toBe(0);
  });

  test('otro puerto no recibe nada', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(input.state(1, DEVICE_JOYPAD, 0, JOYPAD.A)).toBe(0);
  });

  test('escribir en un campo de texto no pulsa botones del juego', () => {
    const field = document.createElement('input');
    document.body.append(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', bubbles: true }));
    expect(input.state(0, DEVICE_JOYPAD, 0, JOYPAD.A)).toBe(0);
  });

  test('al perder el foco se sueltan las teclas', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
    window.dispatchEvent(new Event('blur'));
    expect(input.state(0, DEVICE_JOYPAD, 0, JOYPAD.UP)).toBe(0);
  });
});

describe('pantalla táctil con el ratón', () => {
  test('pulsar en el centro de la pantalla de abajo', () => {
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 128, clientY: 288, button: 0, bubbles: true }));
    expect(input.state(0, DEVICE_POINTER, 0, POINTER.PRESSED)).toBe(1);
    expect(Math.abs(input.state(0, DEVICE_POINTER, 0, POINTER.X))).toBeLessThanOrEqual(0x7fff * 0.02);
    expect(input.state(0, DEVICE_POINTER, 0, POINTER.Y)).toBeGreaterThan(0x3fff * 0.98);
    expect(input.state(0, DEVICE_POINTER, 0, POINTER.Y)).toBeLessThan(0x3fff * 1.02);
  });

  test('soltar el botón', () => {
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 10, clientY: 300, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    expect(input.state(0, DEVICE_POINTER, 0, POINTER.PRESSED)).toBe(0);
  });
});
