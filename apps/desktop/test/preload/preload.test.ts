// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import '../../src/preload/preload';
import { Input } from '../../src/renderer/input';

/** Lo que el preload escucha del proceso principal. */
const fromMain = vi.hoisted(() => new Map<string, () => void>());
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld() {} },
  ipcRenderer: { on: (channel: string, cb: () => void) => fromMain.set(channel, cb), sendSync() {} },
}));

test('con el menú de macOS abierto no llega aviso de lo que se levanta: la ventana suelta las teclas, como sin foco', () => {
  const input = new Input(window, () => {});
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
  expect(input.state.buttons).not.toBe(0);
  fromMain.get('menu-open')?.();
  expect(input.state.buttons).toBe(0);
});
