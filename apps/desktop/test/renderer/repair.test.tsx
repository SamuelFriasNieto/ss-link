// @vitest-environment jsdom
// El diálogo de recuperar una partida con la que el juego se queda atascado (ADR 0077).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';
import { engineArrives, sessionOf, stubBrowser } from './fake-engine';

const ABOUT = 'Es un fallo del juego';
let calls: string[] = [];
let autoload: (path: string) => void = () => {};

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
  stubBrowser();
  calls = [];
  window.sslink = {
    library: {
      cover: async () => null,
      catalog: async () => ({ games: [], entries: [] }),
      preview: async () => null,
      accept: async () => null,
      remove: async () => {},
      path: async (id) => (calls.push(`path ${id}`), 'y.3ds'),
    },
    saveFile: { store: async () => false, pick: async () => null },
    language: { choice: null, locale: 'es' },
    setLanguage: async () => ({ choice: null, locale: 'es' }),
    changeGame: async () => void calls.push('close'),
    loadRom: async (path) => (calls.push(`load ${path}`), 'rom-1'),
    onEngineCrashed: () => {},
    onAutoload: (cb) => void (autoload = cb),
    appInfo: async () => ({ version: '0.2.0', roomsUrl: null, joinRoom: null, speed: null }),
    onUpdateReady: () => {},
    openUpdateNews: async () => {},
    openDiscord: async () => {},
    setPresence: () => {},
    restartToUpdate: async () => {},
    reportFailure: () => {},
  } satisfies SslinkApi;
});
afterEach(() => vi.unstubAllGlobals());

async function stuckGame() {
  render(<App />);
  await act(async () => autoload('y.3ds'));
  const game = engineArrives();
  game.engine(sessionOf());
  game.engine({ t: 'stuck', about: ABOUT });
  calls = [];
  return game;
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

test('cuenta qué pasa, y al aceptar pide la reparación y vuelve a abrir el mismo juego', async () => {
  const game = await stuckGame();
  expect(screen.getByText(ABOUT)).toBeTruthy();
  expect(game.sent('repair')).toEqual([]); // nunca por su cuenta
  fireEvent.click(button('Recuperar partida'));
  expect(game.sent('repair')).toHaveLength(1);
  expect(button('Recuperando…').disabled).toBe(true);
  expect(calls).toEqual([]); // hasta que el motor no dice que está escrita, no se cierra
  game.engine({ t: 'repaired', ok: true });
  await act(async () => {});
  expect(calls).toEqual(['path rom-1', 'load y.3ds']);
  expect(screen.queryByText(ABOUT)).toBeNull();
});

test('«Ahora no» y Escape lo cierran sin tocar nada', async () => {
  const game = await stuckGame();
  fireEvent.click(button('Ahora no'));
  expect(screen.queryByText(ABOUT)).toBeNull();
  game.engine({ t: 'stuck', about: ABOUT });
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.queryByText(ABOUT)).toBeNull();
  expect(game.sent('repair')).toEqual([]);
});

test('si el juego deja de estar atascado, se quita solo', async () => {
  const game = await stuckGame();
  game.engine({ t: 'stuck', about: null });
  expect(screen.queryByText(ABOUT)).toBeNull();
});

test('si no se puede, dice por qué y deja volver a intentarlo', async () => {
  const game = await stuckGame();
  fireEvent.click(button('Recuperar partida'));
  game.engine({ t: 'repaired', ok: false, text: 'No queda sitio' });
  expect(screen.getByText('No queda sitio')).toBeTruthy();
  expect(button('Recuperar partida').disabled).toBe(false);
  expect(calls).toEqual([]);
});

test('al volver al selector no se queda el diálogo: ya no hay motor que conteste', async () => {
  const game = await stuckGame();
  fireEvent.click(button('Ahora no'));
  fireEvent.click(button('Volver a los juegos'));
  let closed = () => {};
  window.sslink.changeGame = () => new Promise<void>((done) => (closed = done));
  fireEvent.click(button('Volver al selector'));
  game.engine({ t: 'stuck', about: ABOUT }); // llega mientras se cierra
  await act(async () => closed());
  expect(screen.queryByText(ABOUT)).toBeNull();
});
