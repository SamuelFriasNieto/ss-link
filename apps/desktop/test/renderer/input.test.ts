// @vitest-environment jsdom
import type { InputState } from '@ss-link/core';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { assign, DEFAULT_CONTROLS } from '../../src/renderer/controls';
import { Input, JOYPAD } from '../../src/renderer/input';
import { STICK_AT_REST } from '../../src/renderer/stick';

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

describe('la tecla Cmd de macOS', () => {
  const key = (type: string, code: string, metaKey = false) => {
    const e = new KeyboardEvent(type, { code, metaKey, cancelable: true });
    window.dispatchEvent(e);
    return e;
  };
  const platform = (name: string) => vi.spyOn(navigator, 'platform', 'get').mockReturnValue(name);
  afterEach(() => vi.restoreAllMocks());

  test('suelta las del juego: mientras se mantiene, macOS no avisa de las que se levantan', () => {
    platform('MacIntel');
    input.setPad(1 << JOYPAD.B, STICK_AT_REST);
    key('keydown', 'ArrowRight');
    key('keydown', 'MetaLeft', true);
    expect(input.state.buttons).toBe(1 << JOYPAD.B); // el mando no: ese sí avisa
    key('keyup', 'MetaLeft');
    key('keydown', 'ArrowRight'); // no se había levantado: su repetición la vuelve a pulsar
    expect(pressed(JOYPAD.RIGHT)).toBe(1);
  });

  test('suelta también el joystick', () => {
    platform('MacIntel');
    input.setStick(true);
    key('keydown', 'KeyI');
    key('keydown', 'MetaRight', true);
    expect(input.state.stick).toEqual({ x: 0, y: 0 });
  });

  test('con otra tecla es un atajo del sistema: el juego ni la recibe ni se la quita (Cmd+Q cierra la app, y Q es la L)', () => {
    platform('MacIntel');
    expect(key('keydown', 'KeyQ', true).defaultPrevented).toBe(false);
    expect(changes).toEqual([]);
  });

  test('en Windows es la de Inicio, y no cambia nada: el sistema avisa de todo lo que se levanta', () => {
    platform('Win32');
    key('keydown', 'ArrowRight');
    key('keydown', 'MetaLeft', true);
    expect(pressed(JOYPAD.RIGHT)).toBe(1);
    expect(key('keydown', 'KeyQ', true).defaultPrevented).toBe(true);
    expect(pressed(JOYPAD.L)).toBe(1);
  });
});

describe('una lista abierta con el ratón', () => {
  const click = (tag: string) => document.body.appendChild(document.createElement(tag)).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  beforeEach(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' })));
  afterEach(() => vi.restoreAllMocks());

  test('en un Mac se queda con el teclado: se sueltan las del juego, porque de las que se levanten no llega aviso', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    click('input'); // un deslizador no: se puede correr mientras se baja el volumen
    expect(pressed(JOYPAD.RIGHT)).toBe(1);
    click('select');
    expect(pressed(JOYPAD.RIGHT)).toBe(0);
  });

  test('en Windows no cambia nada', () => {
    click('select');
    expect(pressed(JOYPAD.RIGHT)).toBe(1);
  });
});

describe('pantalla táctil con el ratón', () => {
  const mouse = (type: string, clientX: number, clientY: number, on: EventTarget = canvas) =>
    on.dispatchEvent(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true }));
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
    input.setPad(1 << JOYPAD.B, STICK_AT_REST);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(input.state.buttons).toBe((1 << JOYPAD.A) | (1 << JOYPAD.B));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' }));
    expect(input.state.buttons).toBe(1 << JOYPAD.B);
  });

  test('el mando solo avisa cuando cambia el resultado', () => {
    input.setPad(1 << JOYPAD.B, STICK_AT_REST);
    input.setPad(1 << JOYPAD.B, STICK_AT_REST);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' })); // B, que ya estaba
    expect(changes.map((s) => s.buttons)).toEqual([1 << JOYPAD.B]);
  });

  test('perder el foco suelta el teclado, no el mando', () => {
    input.setPad(1 << JOYPAD.B, STICK_AT_REST);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    window.dispatchEvent(new Event('blur'));
    expect(input.state.buttons).toBe(1 << JOYPAD.B);
  });

  test('suspendido (ventana Ajustes abierta), el juego no recibe nada; al volver, solo lo que siga pulsado en el mando', () => {
    input.setPad(1 << JOYPAD.B, STICK_AT_REST);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    input.setSuspended(true);
    expect(input.state.buttons).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' }));
    input.setPad(1 << JOYPAD.Y, STICK_AT_REST);
    expect(input.state.buttons).toBe(0);
    input.setSuspended(false);
    expect(input.state.buttons).toBe(1 << JOYPAD.Y);
  });
});

describe('el stick izquierdo en una consola sin joystick (DS)', () => {
  test('hace de cruceta desde la mitad de su recorrido', () => {
    input.setPad(0, { x: 0.4, y: -0.4 });
    expect(input.state.buttons).toBe(0);
    input.setPad(0, { x: 0.6, y: -0.9 });
    expect(input.state.buttons).toBe((1 << JOYPAD.RIGHT) | (1 << JOYPAD.UP));
    input.setPad(1 << JOYPAD.A, { x: -0.7, y: 0.7 });
    expect(input.state.buttons).toBe((1 << JOYPAD.A) | (1 << JOYPAD.LEFT) | (1 << JOYPAD.DOWN));
  });

  test('ni el estado lleva joystick ni las teclas del joystick hacen nada', () => {
    const e = new KeyboardEvent('keydown', { code: 'KeyI', cancelable: true });
    window.dispatchEvent(e);
    expect(changes).toEqual([]);
    expect(e.defaultPrevented).toBe(false);
    expect(input.state).not.toHaveProperty('stick');
  });
});

describe('una consola sin X ni Y (GBA)', () => {
  const X_AND_Y = (1 << JOYPAD.X) | (1 << JOYPAD.Y);

  test('no le llegan, ni del teclado ni del mando; los demás botones, sí', () => {
    input.setWithoutXY(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' })); // X
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' })); // Y
    input.setPad(X_AND_Y, STICK_AT_REST);
    expect(changes).toEqual([]);
    input.setPad(X_AND_Y | (1 << JOYPAD.L), STICK_AT_REST);
    expect(input.state.buttons).toBe(1 << JOYPAD.L);
  });

  test('al cambiar de consola con el mando pulsado, se sueltan o vuelven', () => {
    input.setPad(X_AND_Y, STICK_AT_REST);
    input.setWithoutXY(true);
    expect(changes.at(-1)!.buttons).toBe(0);
    input.setWithoutXY(false);
    expect(changes.at(-1)!.buttons).toBe(X_AND_Y);
  });
});

describe('una consola con joystick (3DS)', () => {
  const key = (type: string, code: string) => window.dispatchEvent(new KeyboardEvent(type, { code }));
  beforeEach(() => input.setStick(true));

  test('el stick izquierdo es el joystick, gradual, y no la cruceta', () => {
    input.setPad(0, { x: 0.5, y: -1 });
    expect(input.state).toMatchObject({ buttons: 0, stick: { x: Math.round(0.5 * 0x7fff), y: -0x7fff } });
    input.setPad(0, STICK_AT_REST);
    expect(input.state.stick).toEqual({ x: 0, y: 0 });
    expect(changes).toHaveLength(2);
  });

  test('un eje que se pasa de su tope no se sale del rango', () => {
    input.setPad(0, { x: 1.01, y: -1.01 });
    expect(input.state.stick).toEqual({ x: 0x7fff, y: -0x7fff });
  });

  test('las teclas lo empujan del todo; en diagonal, sin salirse de su círculo', () => {
    key('keydown', 'KeyI');
    expect(input.state).toMatchObject({ buttons: 0, stick: { x: 0, y: -0x7fff } });
    key('keydown', 'KeyL');
    expect(Math.hypot(input.state.stick!.x, input.state.stick!.y)).toBeCloseTo(0x7fff, -1);
    key('keyup', 'KeyI');
    expect(input.state.stick).toEqual({ x: 0x7fff, y: 0 });
  });

  test('dos teclas contrarias se anulan', () => {
    key('keydown', 'KeyJ');
    key('keydown', 'KeyL');
    expect(input.state.stick).toEqual({ x: 0, y: 0 });
  });

  test('las flechas siguen siendo la cruceta', () => {
    key('keydown', 'ArrowUp');
    expect(input.state).toMatchObject({ buttons: 1 << JOYPAD.UP, stick: { x: 0, y: 0 } });
  });

  test('con las teclas pulsadas, un stick que no se toca no molesta', () => {
    key('keydown', 'KeyI');
    input.setPad(0, { x: 0.03, y: 0.02 });
    expect(input.state.stick).toEqual({ x: 0, y: -0x7fff });
  });

  test('al pasar a una consola sin joystick se avisa, aunque esté poco empujado', () => {
    input.setPad(0, { x: 0.3, y: 0 });
    input.setStick(false);
    expect(changes.at(-1)).not.toHaveProperty('stick');
  });

  test('se suelta al perder el foco, al abrir Ajustes y al pasar a una consola sin joystick', () => {
    key('keydown', 'KeyI');
    window.dispatchEvent(new Event('blur'));
    expect(input.state.stick).toEqual({ x: 0, y: 0 });
    input.setPad(0, { x: 1, y: 0 });
    input.setSuspended(true);
    expect(input.state.stick).toEqual({ x: 0, y: 0 });
    input.setSuspended(false);
    expect(input.state.stick).toEqual({ x: 0x7fff, y: 0 });
    input.setStick(false);
    expect(input.state).not.toHaveProperty('stick');
    expect(input.state.buttons).toBe(1 << JOYPAD.RIGHT);
  });
});
