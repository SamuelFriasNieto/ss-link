// @vitest-environment jsdom
import type { InputState } from '@ss-link/core';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { assign, DEFAULT_CONTROLS } from '../../src/renderer/controls';
import { Input, JOYPAD } from '../../src/renderer/input';

// Las pantallas de DS: la táctil es la mitad de abajo de la imagen.
const TOUCH = { x: 0, y: 192, width: 256, height: 192, touch: true };
const FRAME = { width: 256, height: 384 };

let input: Input;
let canvas: HTMLCanvasElement;
let changes: InputState[];

const pressed = (id: number) => (input.state.buttons >> id) & 1;

beforeEach(() => {
  document.body.innerHTML = '<canvas width="256" height="192"></canvas>';
  canvas = document.querySelector('canvas')!;
  // El lienzo táctil, al doble de su tamaño y en cualquier sitio de la ventana.
  canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 512, height: 384, right: 612, bottom: 434, x: 100, y: 50, toJSON() {} }) as DOMRect;
  changes = [];
  input = new Input(window, (s) => changes.push(s));
  input.touch(canvas, TOUCH, FRAME);
});

afterEach(() => input.dispose());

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
  const mouse = (type: string, clientX: number, clientY: number, on: EventTarget = canvas) => on.dispatchEvent(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true }));
  /** El píxel de la imagen completa que recibe el emulador. */
  const pixel = () => {
    const { x, y } = input.state.pointer;
    return [((x / 0x7fff + 1) / 2) * FRAME.width, ((y / 0x7fff + 1) / 2) * FRAME.height].map(Math.round);
  };

  test('el centro del lienzo es el centro de la pantalla de abajo', () => {
    mouse('mousedown', 100 + 256, 50 + 192);
    expect(input.state.pointer.pressed).toBe(true);
    expect(pixel()).toEqual([128, 192 + 96]);
  });

  test('la esquina de arriba a la izquierda es la primera fila de la pantalla táctil, no la de arriba', () => {
    mouse('mousedown', 100, 50);
    expect(pixel()).toEqual([0, 192]);
  });

  test('arrastrar fuera del lienzo lo deja en el borde', () => {
    mouse('mousedown', 356, 242);
    mouse('mousemove', 5000, -300, window);
    expect(pixel()).toEqual([255, 192]);
    mouse('mousemove', -5000, 9000, window);
    expect(pixel()).toEqual([0, 383]);
  });

  test('mover el ratón sin pulsar no avisa de nada', () => {
    mouse('mousemove', 200, 200, window);
    expect(changes).toEqual([]);
  });

  test('soltar el botón, también fuera del lienzo', () => {
    mouse('mousedown', 200, 200);
    mouse('mouseup', 5000, 200, window);
    expect(input.state.pointer.pressed).toBe(false);
  });

  test('al quitar el lienzo (otra ROM) deja de escucharlo y se levanta el lápiz', () => {
    const other = new Input(window, (s) => changes.push(s));
    const touch = other.touch(canvas, TOUCH, FRAME);
    mouse('mousedown', 200, 200);
    expect(other.state.pointer.pressed).toBe(true);
    touch.dispose();
    expect(other.state.pointer.pressed).toBe(false);
    mouse('mousedown', 200, 200);
    expect(other.state.pointer.pressed).toBe(false);
    other.dispose();
  });
});

test('al cerrarse deja de escuchar el teclado', () => {
  input.dispose();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
  expect(changes).toEqual([]);
});

describe('teclas asignables y mando', () => {
  test('las teclas salen de las asignaciones, también al cambiarlas en caliente', () => {
    input.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyP').controls.keyboard);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(pressed(JOYPAD.A)).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }));
    expect(pressed(JOYPAD.A)).toBe(1);
  });

  test('al cambiar las teclas se sueltan las que estaban pulsadas', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    input.setKeys(DEFAULT_CONTROLS.keyboard);
    expect(pressed(JOYPAD.A)).toBe(0);
  });

  test('el mando y el teclado se suman', () => {
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(input.state.buttons).toBe((1 << JOYPAD.A) | (1 << JOYPAD.B));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' }));
    expect(input.state.buttons).toBe(1 << JOYPAD.B);
  });

  test('el mando solo avisa cuando cambia el resultado', () => {
    input.setPad(1 << JOYPAD.B);
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' })); // B, que ya estaba
    expect(changes.map((s) => s.buttons)).toEqual([1 << JOYPAD.B]);
  });

  test('perder el foco suelta el teclado, no el mando', () => {
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    window.dispatchEvent(new Event('blur'));
    expect(input.state.buttons).toBe(1 << JOYPAD.B);
  });

  test('suspendido (ventana Controles abierta), el juego no recibe nada; al volver, solo lo que siga pulsado en el mando', () => {
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    input.setSuspended(true);
    expect(input.state.buttons).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' }));
    input.setPad(1 << JOYPAD.Y);
    expect(input.state.buttons).toBe(0);
    input.setSuspended(false);
    expect(input.state.buttons).toBe(1 << JOYPAD.Y);
  });
});
