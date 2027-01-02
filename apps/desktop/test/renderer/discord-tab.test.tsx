// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';
import { engineArrives, sessionOf, stubBrowser } from './fake-engine';

let autoload: (path: string) => void;
let crash: (code: number) => void;
const setPresence = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  setPresence.mockClear();
  stubBrowser();
  window.sslink = {
    library: {
      cover: async () => null,
      catalog: async () => ({ games: [], entries: [] }),
      preview: async () => null,
      accept: async () => null,
      remove: async () => {},
      path: async () => '',
    },
    saveFile: { store: async () => false, pick: async () => null },
    language: { choice: null, locale: 'es' },
    setLanguage: async () => ({ choice: null, locale: 'es' }),
    changeGame: async () => {},
    loadRom: async () => 'rom-1',
    onEngineCrashed: (cb) => void (crash = cb),
    onAutoload: (cb) => void (autoload = cb),
    appInfo: async () => ({ version: '1', roomsUrl: null, joinRoom: null, speed: null }),
    onUpdateReady: () => {},
    openUpdateNews: async () => {},
    openDiscord: async () => {},
    setPresence,
    restartToUpdate: async () => {},
    reportFailure: () => {},
  } satisfies SslinkApi;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('dice a qué se juega desde que el juego arranca hasta que se cierra', async () => {
  render(<App />);
  await act(async () => autoload('F:/juego.nds'));
  const e = engineArrives();
  expect(setPresence.mock.calls).toEqual([[true, null]]);
  await act(async () => e.engine(sessionOf({ gameId: 'diamond' })));
  expect(setPresence).toHaveBeenLastCalledWith(true, { game: 'diamond' });
  await act(async () => e.engine({ t: 'saved', at: 5 }));
  expect(setPresence).toHaveBeenCalledTimes(2);
  await act(async () => crash(1));
  expect(setPresence).toHaveBeenLastCalledWith(true, null);
});

test('viene encendido, se apaga en Aspecto y se recuerda', async () => {
  render(<App />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: /^Opciones/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Mostrar en mi perfil a qué juego' });
  expect(box.checked).toBe(true);
  fireEvent.click(box);
  expect(setPresence).toHaveBeenLastCalledWith(false, null);
  cleanup();
  setPresence.mockClear();
  render(<App />);
  await act(async () => {});
  expect(setPresence.mock.calls).toEqual([[false, null]]);
});
