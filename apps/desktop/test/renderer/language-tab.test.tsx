// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Locale } from '@ss-link/core';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';
import { engineArrives, sessionOf, stubBrowser } from './fake-engine';

let autoload: (path: string) => void;
const openDiscord = vi.fn(async () => {});
const setLanguage = vi.fn(async (choice: Locale | null) => ({ choice, locale: choice ?? ('es' as const) }));
beforeEach(() => {
  window.localStorage.clear();
  setLanguage.mockClear();
  stubBrowser();
  window.sslink = {
    library: {
      cover: async () => null,
      catalog: async () => ({ games: [{ id: 'diamond', name: 'Pokémon Diamante', system: 'nds' }], entries: [] }),
      preview: async () => null,
      accept: async () => null,
      remove: async () => {},
      path: async () => '',
    },
    saveFile: { store: async () => false, pick: async () => null },
    language: { choice: null, locale: 'es' },
    setLanguage,
    changeGame: async () => {},
    loadRom: async () => 'rom-1',
    onEngineCrashed: () => {},
    onAutoload: (cb) => void (autoload = cb),
    appInfo: async () => ({ version: '1', roomsUrl: null, joinRoom: null, speed: null }),
    onUpdateReady: () => {},
    openUpdateNews: async () => {},
    openDiscord,
    setPresence: () => {},
    restartToUpdate: async () => {},
    reportFailure: () => {},
  } satisfies SslinkApi;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const pick = (value: string) => act(async () => void fireEvent.change(screen.getByRole('combobox', { name: /idioma|langu(ag)?e/i }), { target: { value } }));

test('de fábrica sigue al sistema; al elegir otro, la ventana cambia al momento', async () => {
  render(<App />);
  expect(await screen.findByText('Diamante')).toBeTruthy();
  click(/^Opciones/);
  click('Ajustes');
  const select = screen.getByRole<HTMLSelectElement>('combobox', { name: /Idioma/ });
  expect(Array.from(select.options).map((o) => o.text)).toEqual(['Como el sistema', 'Español', 'English', 'Português (Brasil)', 'Français']);
  expect(select.value).toBe('');
  await pick('en');
  expect(setLanguage).toHaveBeenLastCalledWith('en');
  expect(screen.getByRole('tab', { name: 'Appearance' })).toBeTruthy();
  expect(screen.getByText('Diamond')).toBeTruthy();
  expect(document.documentElement.lang).toBe('en');
  await pick('pt-BR');
  expect(setLanguage).toHaveBeenLastCalledWith('pt-BR');
  expect(screen.getByRole('tab', { name: 'Aparência' })).toBeTruthy();
  expect(document.documentElement.lang).toBe('pt-BR');
  await pick('fr');
  expect(screen.getByRole('tab', { name: 'Apparence' })).toBeTruthy();
  expect(screen.getByText('Diamant')).toBeTruthy();
  expect(document.documentElement.lang).toBe('fr');
  await pick('');
  expect(setLanguage).toHaveBeenLastCalledWith(null);
  expect(screen.getByRole('tab', { name: 'Aspecto' })).toBeTruthy();
});

test('con un juego abierto en otro idioma, dice que sus avisos cambian al abrir otro', async () => {
  render(<App />);
  await act(async () => autoload('F:/juego.nds'));
  const e = engineArrives();
  await act(async () => e.engine(sessionOf({ level: 'code', gameId: 'diamond', label: 'x', hello: { ...sessionOf().hello, versionId: 'diamond-es' } })));
  click(/^Opciones/);
  expect(screen.getByText('Pokémon Edición Diamante (España) (no verificada)')).toBeTruthy();
  click('Ajustes');
  fireEvent.click(screen.getByRole('tab', { name: 'Aspecto' }));
  expect(screen.queryByText(/próxima vez que abras un juego/)).toBeNull();
  await pick('en');
  expect(screen.getByText(/the next time you open a game/)).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Diagnostics' }));
  expect(screen.getByText('Pokémon Diamond (Spain) (unverified) (IPGS)')).toBeTruthy();
  click('Report a bug on Discord');
  expect(openDiscord).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('tab', { name: 'Appearance' }));
  await pick('es');
  expect(screen.queryByText(/próxima vez que abras un juego/)).toBeNull();
});
