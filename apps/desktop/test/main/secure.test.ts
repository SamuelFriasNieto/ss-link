import { EventEmitter } from 'node:events';
import { expect, test } from 'vitest';
import { lockNavigation } from '../../src/main/secure';

function fakeWebContents() {
  const wc = new EventEmitter() as EventEmitter & { setWindowOpenHandler(h: () => unknown): void; openHandler?: () => unknown };
  wc.setWindowOpenHandler = (h) => (wc.openHandler = h);
  return wc;
}

test('la página no puede navegar a otra parte (p. ej. al soltar un archivo en la ventana)', () => {
  const wc = fakeWebContents();
  lockNavigation(wc as never);
  let prevented = false;
  wc.emit('will-navigate', { preventDefault: () => (prevented = true) }, 'file:///C:/otra.html');
  expect(prevented).toBe(true);
});

test('no se abren ventanas nuevas', () => {
  const wc = fakeWebContents();
  lockNavigation(wc as never);
  expect(wc.openHandler?.()).toEqual({ action: 'deny' });
});
