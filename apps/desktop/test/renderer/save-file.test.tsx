// @vitest-environment jsdom
// Exportar e importar la partida desde el menú de los estados (ADR 0081).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';
import { engineArrives, sessionOf, stubBrowser } from './fake-engine';

const data = new Uint8Array([1, 2, 3]);
let calls: string[] = [];
let autoload: (path: string) => void = () => {};
let crashed: (code: number) => void = () => {};

beforeEach(() => {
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
      path: async (id) => (calls.push(`path ${id}`), 'juego.nds'),
    },
    saveFile: {
      store: async (d) => (calls.push(`store ${d.join()}`), true),
      pick: async () => ({ data, name: 'otra.sav', backups: 'C:/datos/saves' }),
    },
    language: { choice: null, locale: 'es' },
    setLanguage: async () => ({ choice: null, locale: 'es' }),
    changeGame: async () => {},
    loadRom: async (path) => (calls.push(`load ${path}`), 'rom-1'),
    onEngineCrashed: (cb) => void (crashed = cb),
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
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function playing(slots: (number | null)[] = [null, null, null, null]) {
  render(<App />);
  await act(async () => autoload('juego.nds'));
  const game = engineArrives();
  game.engine(sessionOf({ states: { slots, canUndo: false } }));
  calls = [];
  return game;
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
async function choose(name: string) {
  fireEvent.click(button(/^Estado \d/));
  await act(async () => void fireEvent.click(button(name)));
}

test('exportar pide la partida al motor y la guarda donde diga el jugador', async () => {
  const game = await playing();
  await choose('Exportar partida');
  expect(game.sent('save-file')).toEqual([{ t: 'save-file', action: 'export' }]);
  expect(calls).toEqual([]);
  await act(async () => game.engine({ t: 'save-exported', data }));
  expect(calls).toEqual(['store 1,2,3']);
  expect(screen.getByText('Partida exportada')).toBeTruthy();
});

test('si el jugador cancela la ventana de exportar no se dice nada; si falla, sí', async () => {
  const game = await playing();
  window.sslink.saveFile.store = async () => false;
  await act(async () => game.engine({ t: 'save-exported', data }));
  expect(screen.queryByText('Partida exportada')).toBeNull();
  window.sslink.saveFile.store = () => Promise.reject(new Error('disco lleno'));
  await act(async () => game.engine({ t: 'save-exported', data }));
  expect(screen.getByText(/disco lleno/)).toBeTruthy();
});

test('importar comprueba, pregunta y, al aceptar, cambia la partida y vuelve a abrir el juego', async () => {
  const game = await playing();
  await choose('Importar partida');
  expect(game.sent('save-file')).toEqual([{ t: 'save-file', action: 'check', data }]);
  expect(screen.queryByRole('dialog')).toBeNull();
  game.engine({ t: 'save-checked', known: true });
  const dialog = screen.getByRole('dialog').textContent;
  expect(dialog).toContain('otra.sav');
  expect(dialog).toContain('C:/datos/saves');
  expect(dialog).not.toMatch(/tamaño|estado|sala/);
  fireEvent.click(button('Importar y abrir'));
  expect(game.sent('save-file').at(-1)).toEqual({ t: 'save-file', action: 'import' });
  expect(button('Importando…').disabled).toBe(true);
  expect(calls).toEqual([]);
  await act(async () => game.engine({ t: 'save-imported' }));
  expect(calls).toEqual(['path rom-1', 'load juego.nds']);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(/Partida importada/)).toBeTruthy();
});

test('avisa de los estados guardados y de un juego que no se reconoce', async () => {
  const game = await playing([null, 5, null, null]);
  await choose('Importar partida');
  game.engine({ t: 'save-checked', known: false });
  expect(screen.getByRole('dialog').textContent).toMatch(/tamaño.*estado/s);
});

test('cancelar, con el botón o con Escape, no cambia nada', async () => {
  const game = await playing();
  for (const cancel of [() => fireEvent.click(button('Cancelar')), () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })]) {
    await choose('Importar partida');
    game.engine({ t: 'save-checked', known: true });
    cancel();
    expect(screen.queryByRole('dialog')).toBeNull();
  }
  expect(game.sent('save-file').some((m) => m.action === 'import')).toBe(false);
});

test('sin elegir archivo no se pregunta al motor, y uno que no se puede leer se dice', async () => {
  const game = await playing();
  window.sslink.saveFile.pick = async () => null;
  await choose('Importar partida');
  window.sslink.saveFile.pick = () => Promise.reject(new Error("Error invoking remote method 'pick-save': Error: no es una partida"));
  await choose('Importar partida');
  expect(game.sent('save-file')).toEqual([]);
  expect(screen.getByText('no es una partida')).toBeTruthy();
});

test('un archivo que no sirve se dice sin abrir la pregunta; un fallo al importar sale en ella y se puede repetir', async () => {
  const game = await playing();
  await choose('Importar partida');
  game.engine({ t: 'save-failed', text: 'No es de este juego' });
  expect(screen.getByText('No es de este juego')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  await choose('Importar partida');
  game.engine({ t: 'save-checked', known: true });
  fireEvent.click(button('Importar y abrir'));
  game.engine({ t: 'save-failed', text: 'Disco lleno' });
  expect(screen.getByRole('dialog').textContent).toContain('Disco lleno');
  expect(button('Importar y abrir').disabled).toBe(false);
});

test('si el motor se cae, la pregunta se quita: ya no hay quien conteste', async () => {
  const game = await playing();
  await choose('Importar partida');
  game.engine({ t: 'save-checked', known: true });
  await act(async () => crashed(1));
  expect(screen.queryByRole('dialog')).toBeNull();
});
