// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { listenShortcuts, type Shortcut } from '../../src/renderer/shortcuts';
import { assign, DEFAULT_CONTROLS } from '../../src/renderer/controls';

let got: Shortcut[];
let sub: ReturnType<typeof listenShortcuts>;
beforeEach(() => {
  document.body.innerHTML = '<input id="texto"><select id="lista"></select><button id="boton"></button>';
  got = [];
  sub = listenShortcuts(window, (s) => got.push(s));
});
afterEach(() => {
  vi.restoreAllMocks();
  sub.dispose();
});
const press = (code: string, init: KeyboardEventInit = {}, on: EventTarget = document.body) =>
  on.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, ...init }));

test('coma y punto cambian la velocidad, y E intercambia las pantallas', () => {
  for (const code of ['Comma', 'Period', 'KeyE', 'KeyX']) press(code);
  expect(got).toEqual(['slower', 'faster', 'swap']);
});

test('las teclas 1 a 8 son los emotes (ADR 0048)', () => {
  for (const code of ['Digit1', 'Digit5', 'Digit8', 'Digit9']) press(code);
  expect(got).toEqual(['emote1', 'emote5', 'emote8']);
});

test('suspendidos, ni se ejecutan ni se les quita su efecto a las teclas; al reanudar, vuelven', () => {
  const down = (code: string) => {
    const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    return e;
  };
  sub.setSuspended(true);
  expect(down('Period').defaultPrevented).toBe(false);
  expect(down('F2').defaultPrevented).toBe(false);
  expect(got).toEqual([]);
  sub.setSuspended(false);
  expect(down('Period').defaultPrevented).toBe(true);
  expect(got).toEqual(['faster']);
});

test('mantener la tecla cuenta una vez', () => {
  press('Period');
  press('Period', { repeat: true });
  expect(got).toEqual(['faster']);
});

test('escribiendo, o con Ctrl, Alt o Windows, no hacen nada', () => {
  press('Period', {}, document.getElementById('texto')!);
  press('KeyE', {}, document.getElementById('lista')!);
  press('KeyE', { ctrlKey: true });
  press('KeyE', { altKey: true });
  press('KeyE', { metaKey: true });
  expect(got).toEqual([]);
});

test('con el foco en un botón sí funcionan', () => {
  press('Period', {}, document.getElementById('boton')!);
  expect(got).toEqual(['faster']);
});

test('se pueden dejar de escuchar', () => {
  sub.dispose();
  press('Period');
  expect(got).toEqual([]);
});

test('F1–F4 cargan su hueco, y con la Mayús izquierda guardan en él', () => {
  press('F1');
  press('ShiftLeft', { shiftKey: true });
  press('F3', { shiftKey: true });
  press('F4', { shiftKey: true });
  press('F5');
  expect(got).toEqual([
    { t: 'state', action: 'load', slot: 1 },
    { t: 'state', action: 'save', slot: 3 },
    { t: 'state', action: 'save', slot: 4 },
  ]);
});

test('con la Mayús derecha (que es Select) pulsada, F1–F4 no hacen nada; al soltarla, vuelven', () => {
  press('ShiftRight', { shiftKey: true });
  press('F2', { shiftKey: true });
  press('ShiftLeft', { shiftKey: true });
  press('F2', { shiftKey: true }); // las dos a la vez: tampoco
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftRight', bubbles: true }));
  press('F2', { shiftKey: true });
  expect(got).toEqual([{ t: 'state', action: 'save', slot: 2 }]);
});

test('si Windows no avisa de que se ha soltado la Mayús derecha (pasa con las dos pulsadas), tampoco se queda pillada', () => {
  press('ShiftLeft', { shiftKey: true });
  press('ShiftRight', { shiftKey: true });
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true })); // el de la derecha no llega
  press('F1');
  expect(got).toEqual([{ t: 'state', action: 'load', slot: 1 }]);
});

test('si la ventana pierde el foco con la Mayús derecha pulsada, no se queda pillada', () => {
  press('ShiftRight', { shiftKey: true });
  window.dispatchEvent(new Event('blur')); // se soltó fuera: no llega su keyup
  press('F2');
  expect(got).toEqual([{ t: 'state', action: 'load', slot: 2 }]);
});

test('en un Mac, si Select se suelta con Cmd pulsada no llega su keyup: tampoco se queda pillada', () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'select', 'KeyC').controls.keyboard);
  press('KeyC');
  press('MetaLeft', { metaKey: true });
  press('F2');
  expect(got).toEqual([{ t: 'state', action: 'load', slot: 2 }]);
});

test('en un Mac, tampoco si se suelta con una lista abierta, que se queda con el teclado', () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'select', 'KeyC').controls.keyboard);
  press('KeyC');
  document.getElementById('lista')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  press('F2');
  expect(got).toEqual([{ t: 'state', action: 'load', slot: 2 }]);
});

test('en Windows, ni la tecla Windows ni una lista sueltan Select: con ella pulsada, las F siguen sin hacer nada', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'select', 'KeyC').controls.keyboard);
  press('KeyC');
  press('MetaLeft', { metaKey: true });
  document.getElementById('lista')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  press('F2');
  expect(got).toEqual([]);
});

test('las teclas F de los estados no cuentan al mantenerlas, escribiendo ni con Ctrl, Alt o Windows', () => {
  press('F1', { repeat: true });
  press('F1', {}, document.getElementById('texto')!);
  press('F1', { ctrlKey: true });
  press('F1', { altKey: true });
  press('F1', { metaKey: true });
  expect(got).toEqual([]);
});

test('las teclas de los atajos salen de las asignaciones, también al cambiarlas', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'faster', 'KeyF').controls.keyboard);
  press('Period');
  press('KeyF');
  expect(got).toEqual(['faster']);
});

test('un atajo sin tecla no se dispara con ninguna', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'swap', null).controls.keyboard);
  press('KeyE');
  expect(got).toEqual([]);
});

test('la guarda de las F sigue a la tecla que tenga Select', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'select', 'KeyP').controls.keyboard);
  press('KeyP');
  press('F1'); // con Select (P) pulsado, nada
  press('ShiftRight', { shiftKey: true }); // ya no es Select
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyP', bubbles: true }));
  press('F2', { shiftKey: true });
  expect(got).toEqual([{ t: 'state', action: 'save', slot: 2 }]);
});

test('con Select en una tecla que no es Mayús, pulsar otra sin Mayús no la da por soltada', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'select', 'KeyP').controls.keyboard);
  press('KeyP');
  press('ArrowUp');
  press('F1');
  expect(got).toEqual([]);
});
