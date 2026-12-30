// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from 'vitest';
import { JOYPAD } from '../../src/renderer/controls';
import { DialogPad, SETTLE_MS } from '../../src/renderer/dialog-pad';
import { STICK_AT_REST } from '../../src/renderer/stick';

const [A, B, LEFT, RIGHT] = [JOYPAD.A, JOYPAD.B, JOYPAD.LEFT, JOYPAD.RIGHT].map((b) => 1 << b);
let pad: DialogPad;
let now: number;
let done: string[];
beforeEach(() => {
  pad = new DialogPad(document);
  now = 0;
  done = [];
});
afterEach(() => document.body.replaceChildren());

function dialog() {
  document.body.innerHTML =
    '<div class="modal" role="dialog" data-pad tabindex="-1"><input type="checkbox"><button disabled>Nada</button><button>No</button><button class="primary">Sí</button></div>';
  const box = document.querySelector<HTMLElement>('.modal')!;
  box.addEventListener('keydown', (e) => done.push(e.key));
  box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => done.push(b.textContent)));
  box.focus();
  return box;
}
/** Un refresco con esos botones; devuelve lo que llega al juego. */
const poll = (buttons: number, ms = 16) => pad.filter({ buttons, stick: STICK_AT_REST }, (now += ms)).buttons;
/** Lo mismo, empujando el stick izquierdo; devuelve el stick que llega al juego. */
const push = (x: number, y: number) => pad.filter({ buttons: 0, stick: { x, y } }, (now += 16)).stick;
const settle = () => poll(0, SETTLE_MS);

test('sin diálogo, todo va al juego', () => {
  expect(poll(A | LEFT)).toBe(A | LEFT);
});

test('con un diálogo nada va al juego: A es el botón principal y B es Esc', () => {
  dialog();
  poll(0);
  settle();
  expect(poll(A)).toBe(0);
  expect(poll(A)).toBe(0); // mantenerlo no repite
  expect(done).toEqual(['Sí']);
  poll(0);
  expect(poll(B)).toBe(0);
  expect(done).toEqual(['Sí', 'Escape']);
});

test('la A con la que se pasaba el texto no contesta: ni mantenida, ni machacada al salir', () => {
  poll(A);
  dialog();
  poll(A);
  poll(0);
  poll(A);
  expect(done).toEqual([]);
  poll(A, SETTLE_MS); // sigue siendo la misma pulsación
  expect(done).toEqual([]);
  poll(0);
  poll(A);
  expect(done).toEqual(['Sí']);
});

test.each([
  ['A', A, 'Sí'],
  ['B', B, 'Escape'],
])('machacando %s no se contesta nunca: antes hay que dejar de pulsar un momento', (_, button, answer) => {
  dialog();
  for (let i = 0; i < 20; i++) {
    poll(button, 80);
    poll(0, 80);
  }
  expect(done).toEqual([]);
  settle();
  poll(button);
  expect(done).toEqual([answer]);
});

test('la que contesta no llega al juego al cerrarse, hasta soltarla', () => {
  dialog();
  poll(0);
  settle();
  poll(A);
  document.body.replaceChildren();
  expect(poll(A)).toBe(0);
  expect(poll(A | LEFT)).toBe(LEFT);
  expect(poll(0)).toBe(0);
  expect(poll(A)).toBe(A);
});

test('la cruceta va de un control a otro, y A pulsa el que tenga el foco', () => {
  const box = dialog();
  poll(0);
  settle();
  poll(RIGHT);
  expect(document.activeElement).toBe(box.querySelector('input'));
  poll(0);
  poll(A);
  expect(box.querySelector('input')!.checked).toBe(true);
  poll(0);
  poll(RIGHT); // salta el que no se puede pulsar
  expect(document.activeElement?.textContent).toBe('No');
  poll(0);
  poll(A);
  expect(done.at(-1)).toBe('No');
  poll(0);
  poll(LEFT);
  poll(0);
  poll(LEFT); // da la vuelta
  expect(document.activeElement?.textContent).toBe('Sí');
});

test('otro diálogo en su lugar vuelve a esperar', () => {
  dialog();
  poll(0);
  settle();
  dialog();
  poll(A);
  expect(done).toEqual([]);
});

test('los que no son para el mando (Ajustes) no cuentan', () => {
  document.body.innerHTML = '<div class="modal" role="dialog"><button class="primary">Sí</button></div>';
  expect(poll(A)).toBe(A);
});

test('el stick izquierdo también mueve el foco, y mientras tanto no llega al juego', () => {
  expect(push(0.3, -1)).toEqual({ x: 0.3, y: -1 });
  const box = dialog();
  poll(0);
  settle();
  expect(push(1, 0)).toEqual(STICK_AT_REST);
  expect(document.activeElement).toBe(box.querySelector('input'));
  expect(push(0.2, 0)).toEqual(STICK_AT_REST); // poco empujado, tampoco
});

test('al cerrarse el diálogo, el stick no vuelve al juego hasta soltarlo', () => {
  dialog();
  settle();
  push(1, 0);
  document.body.replaceChildren();
  expect(push(1, 0)).toEqual(STICK_AT_REST);
  expect(push(0, 0)).toEqual(STICK_AT_REST);
  expect(push(1, 0)).toEqual({ x: 1, y: 0 });
});
