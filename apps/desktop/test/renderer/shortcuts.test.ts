// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from 'vitest';
import { listenShortcuts, type Shortcut } from '../../src/renderer/shortcuts';

let got: Shortcut[];
let sub: { dispose(): void };
beforeEach(() => {
  document.body.innerHTML = '<input id="texto"><select id="lista"></select><button id="boton"></button>';
  got = [];
  sub = listenShortcuts(window, (s) => got.push(s));
});
afterEach(() => sub.dispose());
const press = (code: string, init: KeyboardEventInit = {}, on: EventTarget = document.body) => on.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, ...init }));

test('coma y punto cambian la velocidad, y E intercambia las pantallas', () => {
  for (const code of ['Comma', 'Period', 'KeyE', 'KeyX']) press(code);
  expect(got).toEqual(['slower', 'faster', 'swap']);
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
