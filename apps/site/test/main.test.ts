// @vitest-environment jsdom
// El arranque: con la página puesta, que cada parte se encienda, y que lo que falle no se dé por arrancado.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { startLive } from '../src/live';
import { $, mountPage } from './dom';

vi.mock('../src/live', () => ({ startLive: vi.fn() }));

/** Ejecuta el programa entero, como al cargar la página. */
const start = () => {
  vi.resetModules();
  return import('../src/main');
};
const started = () => 'started' in document.documentElement.dataset;

beforeEach(() => {
  mountPage();
  vi.mocked(startLive).mockReset();
  HTMLDialogElement.prototype.showModal = vi.fn();
});

describe.each([
  ['quieta', false],
  ['en marcha', true],
])('la página %s', (_, live) => {
  beforeEach(async () => {
    document.documentElement.classList.toggle('live', live);
    await start();
  });

  test('pone las ventanas en marcha solo si se mueve', () => {
    expect(startLive).toHaveBeenCalledTimes(live ? 1 : 0);
  });

  test('dice que ha arrancado: si no, el <head> la dejaría como sin programa', () => {
    expect(started()).toBe(true);
  });

  test('se puede cambiar de tema, y al descargar sale la ayuda', () => {
    $('[data-pick=forest]').click();
    expect(document.documentElement.dataset.theme).toBe('forest');
    $('.intro [data-download]').click();
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
  });

  test('la barra lleva fondo en cuanto se baja', () => {
    expect($('.bar').classList.contains('scrolled')).toBe(false);
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    expect($('.bar').classList.contains('scrolled')).toBe(true);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
});

test('si lo que se mueve falla al arrancar, no se da por arrancada', async () => {
  document.documentElement.classList.add('live');
  vi.mocked(startLive).mockImplementation(() => {
    throw new Error('sin lienzos');
  });
  await expect(start()).rejects.toThrow('sin lienzos');
  expect(started()).toBe(false);
});
