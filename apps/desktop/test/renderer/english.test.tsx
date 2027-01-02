// @vitest-environment jsdom
// La ventana en inglés: nada de lo que es suyo puede quedarse en español.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { LibraryApi, RomRow, SslinkApi } from '../../src/preload/preload';
import { ago, clock } from '../../src/renderer/ago';
import { App } from '../../src/renderer/App';
import { ChatPanel } from '../../src/renderer/Chat';
import { buttonLabel, keyLabel } from '../../src/renderer/control-names';
import { debugInfo } from '../../src/renderer/debug-info';
import { gameWarnings } from '../../src/renderer/game-warning';
import { RoomPanel, type RoomView } from '../../src/renderer/Room';
import { Selector } from '../../src/renderer/Selector';
import { times } from '../../src/renderer/Toolbar';
import { texts } from '../../src/texts';
import { engineArrives, sessionOf, stubBrowser } from './fake-engine';

let autoload: (path: string) => void;
let crashed: (code: number) => void;
beforeEach(() => {
  window.localStorage.clear();
  stubBrowser();
  const api: SslinkApi = {
    library: {
      cover: async () => null,
      catalog: async () => ({ games: [], entries: [] }),
      preview: async () => null,
      accept: async () => null,
      remove: async () => {},
      path: async () => '',
    },
    saveFile: { store: async () => false, pick: async () => null },
    language: { choice: null, locale: 'en' },
    setLanguage: async () => ({ choice: null, locale: 'en' }),
    changeGame: async () => {},
    loadRom: async () => 'rom-1',
    onEngineCrashed: (cb) => void (crashed = cb),
    onAutoload: (cb) => void (autoload = cb),
    appInfo: async () => ({ version: '0.3.0', roomsUrl: 'ws://127.0.0.1:8787', joinRoom: null, speed: null }),
    onUpdateReady: (cb) => cb('0.4.0'),
    openUpdateNews: async () => {},
    openDiscord: async () => {},
    setPresence: () => {},
    restartToUpdate: async () => {},
    reportFailure: () => {},
  };
  window.sslink = api;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const strings = (x: unknown): string[] => (typeof x === 'string' ? [x] : typeof x === 'object' && x !== null ? Object.values(x).flatMap(strings) : []);
const english = new Set(strings(texts.en));
/** Los textos fijos que solo existen en español. */
const spanish = new Set(strings(texts.es).filter((s) => !english.has(s)));

/** Lo que se lee, trozo a trozo: el texto, y lo que sale al pasar el ratón o dice un lector de pantalla. */
function read(): string[] {
  const all = Array.from(document.body.querySelectorAll('*'));
  const written = all.flatMap((e) =>
    Array.from(e.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent!.trim()),
  );
  return [...written, ...all.flatMap((e) => ['title', 'aria-label', 'placeholder'].map((a) => e.getAttribute(a)))].filter((s): s is string => !!s);
}
/** En Ajustes, cada idioma sale con su propio nombre. */
const OWN_NAME = 'Español';
const expectEnglish = () => expect(read().filter((s) => s !== OWN_NAME && (spanish.has(s) || /[áéíóúñ¿¡«]/i.test(s.replaceAll('Pokémon', ''))))).toEqual([]);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

test('la portada, con la sala y el aviso de versión nueva', async () => {
  render(<App />);
  await screen.findByText('Start playing');
  expect(document.documentElement.lang).toBe('en');
  expect(screen.getByText('Version 0.4.0 is ready. It will be used the next time you open the app.')).toBeTruthy();
  click('Create room');
  expectEnglish();
  await act(async () => crashed(7));
  expect(screen.getByText(/The engine closed unexpectedly \(code 7\)/)).toBeTruthy();
  expectEnglish();
});

test('con un juego: los iconos, las opciones, los estados, cada sección de Ajustes y cambiar de juego', async () => {
  render(<App />);
  await act(async () => autoload('F:/juego.nds'));
  const e = engineArrives();
  await act(async () => e.engine(sessionOf({ level: null, features: [], stick: true })));
  expect(screen.getByText("This game isn't recognized: some features will be missing.")).toBeTruthy();
  click(/^State 1/);
  expectEnglish();
  click(/^Options/);
  expectEnglish();
  click('Settings');
  for (const name of ['Game', 'Appearance', 'Video', 'Controls', 'Diagnostics']) {
    fireEvent.click(screen.getByRole('tab', { name }));
    expectEnglish();
  }
  click('Close');
  click('Back to the games');
  expect(screen.getByText('Change game?')).toBeTruthy();
  expectEnglish();
});

test('la biblioteca: la partida, el idioma de la ROM y sus opciones', async () => {
  const row: RomRow = {
    name: 'Juego.nds',
    id: 'a',
    path: '/a/Juego.nds',
    game: 'one',
    missing: false,
    code: 'IPGS',
    verified: false,
    savedAt: Date.now() - 2 * 3600_000,
  };
  const api: LibraryApi = {
    ...window.sslink.library,
    catalog: async () => ({
      games: [{ id: 'one', name: 'Pokémon SoulSilver', system: 'nds' }],
      entries: [row, { ...row, id: 'b', missing: true, savedAt: null }],
    }),
  };
  render(<Selector api={api} play={() => {}} locale="en" />);
  expect(await screen.findByText("Can't find Juego.nds")).toBeTruthy();
  expectEnglish();
  click('Change ROM');
  expect(screen.getByText('My SoulSilver ROMs')).toBeTruthy();
  expect(screen.getByText('Spanish · Juego.nds')).toBeTruthy();
  expectEnglish();
  fireEvent.click(screen.getByText('Spanish · Juego.nds'));
  expect(screen.getByText('Saved 2 h ago')).toBeTruthy();
  await act(async () => click('Keep playing'));
  expect(screen.getByText('Untested version')).toBeTruthy();
  expectEnglish();
});

test('la sala y el chat', () => {
  const none = () => ({ dispose() {} });
  const room = {
    state: { s: 'in', code: 'K7QX2M', self: 'yo' },
    peers: [{ id: 'p1', name: 'Ana', appVersion: '1', game: { ...sessionOf().hello, versionId: 'diamond-es', label: 'Pokémon Edición Diamante (España)' } }],
    onState: none,
    onPeers: none,
    join() {},
    leave() {},
  } as unknown as RoomView;
  const at = new Date(2026, 6, 24, 9, 5);
  const chat = {
    status: 'live' as const,
    lines: [
      { id: 1, kind: 'joined' as const, at, name: 'Ana' },
      { id: 2, kind: 'msg' as const, at, text: 'hi', mine: true as const, failed: true },
    ],
    onChange: none,
    send: () => 'ok' as const,
  };
  render(<RoomPanel room={room} appVersion="1" store={window.localStorage} locale="en" chat={<ChatPanel chat={chat} locale="en" />} />);
  expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['09:05 · Ana joined', '09:05You: hi (not sent)']);
  expect(screen.getByText('You', { selector: '.people *' })).toBeTruthy();
  expect(screen.getByText('Pokémon Diamond (Spain)')).toBeTruthy();
  expectEnglish();
});

test('las fechas y los números, según el idioma', () => {
  const now = new Date(2026, 11, 12, 18, 0).getTime();
  expect([ago(now, now, 'en'), ago(now - 5 * 60_000, now, 'en'), ago(now - 3 * 3600_000, now, 'en'), ago(now - 50 * 3600_000, now, 'en')]).toEqual([
    'just now',
    '5 min ago',
    '3 h ago',
    '2 d ago',
  ]);
  expect(clock(new Date(2026, 11, 11, 23, 59).getTime(), now, 'en')).toBe('12/11');
  expect([times(1.5, 'es'), times(1.5, 'en')]).toEqual(['1,5×', '1.5×']);
});

test('las teclas y los botones del mando', () => {
  expect([keyLabel('ArrowUp', 'en'), keyLabel('KeyX', 'en'), keyLabel('Numpad5', 'en')]).toEqual(['Up arrow', 'X', '5 (num.)']);
  expect([buttonLabel(0, 'en'), buttonLabel(4, 'en'), buttonLabel(20, 'en')]).toEqual(['Bottom (A / ✕)', 'LB', 'Button 20']);
});

test('el aviso y el diagnóstico llaman a cada funcionalidad por su nombre en el idioma, no por el del plugin', () => {
  const features = [{ id: 'status-panel', name: 'Tu equipo', available: false }];
  expect(gameWarnings({ level: 'exact', features, locale: 'en' })).toEqual(['Your team: not available.']);
  const info = debugInfo({ version: null, session: sessionOf({ features }), speed: 1.5, realSpeed: null, padName: null, locale: 'en' });
  expect(info).toEqual(
    expect.arrayContaining([
      ['App version', 'Unknown'],
      ['Speed', '1.5×'],
      ['Your team', 'Not available'],
    ]),
  );
});
