// @vitest-environment jsdom
// La ventana en francés: en ninguna pantalla puede salir un texto que solo esté en español o en inglés. El que se quede sin traducir
// dentro de fr.ts no se ve aquí, porque también está en francés: eso hay que leerlo.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { LibraryApi, RomRow, SslinkApi } from '../../src/preload/preload';
import { ago, clock } from '../../src/renderer/ago';
import { App } from '../../src/renderer/App';
import { ChatPanel } from '../../src/renderer/Chat';
import { buttonLabel, keyLabel } from '../../src/renderer/control-names';
import { debugInfo } from '../../src/renderer/debug-info';
import { gameWarnings } from '../../src/renderer/game-warning';
import { Selector } from '../../src/renderer/Selector';
import { times } from '../../src/renderer/Toolbar';
import { texts } from '../../src/texts';
import { engineArrives, sessionOf, stubBrowser } from './fake-engine';

let autoload: (path: string) => void;
beforeEach(() => {
  window.localStorage.clear();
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
    language: { choice: null, locale: 'fr' },
    setLanguage: async () => ({ choice: null, locale: 'fr' }),
    changeGame: async () => {},
    loadRom: async () => 'rom-1',
    onEngineCrashed: () => {},
    onAutoload: (cb) => void (autoload = cb),
    appInfo: async () => ({ version: '0.3.0', roomsUrl: 'ws://127.0.0.1:8787', joinRoom: null, speed: null }),
    onUpdateReady: (cb) => cb('0.4.0'),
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

const strings = (x: unknown): string[] => (typeof x === 'string' ? [x] : typeof x === 'object' && x !== null ? Object.values(x).flatMap(strings) : []);
const french = new Set(strings(texts.fr));
/** Los textos fijos que solo existen en los otros idiomas. */
const others = new Set([...strings(texts.es), ...strings(texts.en)].filter((s) => !french.has(s)));
/** Lo que se lee, y lo que sale al pasar el ratón o dice un lector de pantalla. */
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
const OWN_NAMES = ['Español', 'English'];
const expectFrench = () => expect(read().filter((s) => !OWN_NAMES.includes(s) && (others.has(s) || /[ñ¿¡]/i.test(s)))).toEqual([]);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

test('la portada, con la sala y el aviso de versión nueva', async () => {
  render(<App />);
  await screen.findByText('Commencez à jouer');
  expect(document.documentElement.lang).toBe('fr');
  expect(screen.getByText("La version 0.4.0 est prête. Elle sera utilisée la prochaine fois que vous ouvrirez l'app.")).toBeTruthy();
  click('Créer un salon');
  expectFrench();
});

test('con un juego: las opciones, los estados, cada sección de Ajustes y cambiar de juego', async () => {
  render(<App />);
  await act(async () => autoload('F:/juego.nds'));
  const e = engineArrives();
  await act(async () => e.engine(sessionOf({ level: null, features: [], stick: true })));
  click(/^État 1/);
  expectFrench();
  click(/^Options/);
  expectFrench();
  click('Paramètres');
  for (const name of Object.values(texts.fr.settings.tabs)) {
    fireEvent.click(screen.getByRole('tab', { name }));
    expectFrench();
  }
  expect(screen.getByRole('button', { name: 'Fermer' }).title).toBe('Échap');
  click('Fermer');
  click('Retour aux jeux');
  expect(screen.getByText('Changer de jeu ?')).toBeTruthy();
  expectFrench();
});

test('la biblioteca: la partida, el idioma de la ROM y sus opciones', async () => {
  const row: RomRow = {
    name: 'Jeu.nds',
    id: 'a',
    path: '/a/Jeu.nds',
    game: 'one',
    missing: false,
    code: 'IPGF',
    verified: false,
    savedAt: Date.now() - 2 * 3600_000,
  };
  const api: LibraryApi = {
    ...window.sslink.library,
    catalog: async () => ({
      games: [
        { id: 'one', name: 'Pokémon SoulSilver', system: 'nds' },
        { id: 'y', name: 'Pokémon Y', system: '3ds' },
      ],
      entries: [row, { ...row, id: 'b', missing: true, savedAt: null }],
    }),
  };
  render(<Selector api={api} play={() => {}} locale="fr" />);
  expect(await screen.findByText('Jeu.nds est introuvable')).toBeTruthy();
  click('Changer de ROM');
  fireEvent.click(screen.getByText('Français · Jeu.nds'));
  expect(screen.getByText('Sauvegardé il y a 2 h')).toBeTruthy();
  await act(async () => click('Continuer à jouer'));
  expect(screen.getByText('Version non testée')).toBeTruthy();
  expectFrench();
  fireEvent.click(screen.getByRole('button', { name: /^Y/ }));
  expect(screen.getByText("Ce qu'il faut pour Pokémon Y")).toBeTruthy();
  expectFrench();
});

test('el chat', () => {
  const at = new Date(2026, 6, 24, 9, 5);
  const chat = {
    status: 'live' as const,
    lines: [
      { id: 1, kind: 'joined' as const, at, name: 'Ana' },
      { id: 2, kind: 'msg' as const, at, text: 'salut', mine: true as const, failed: true },
    ],
    onChange: () => ({ dispose() {} }),
    send: () => 'ok' as const,
  };
  render(<ChatPanel chat={chat} locale="fr" />);
  expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['09:05 · Ana a rejoint le salon', '09:05Vous\u00a0: salut (non envoyé)']);
  expectFrench();
});

test('las fechas, los números, las teclas y los avisos', () => {
  const now = new Date(2026, 11, 12, 18, 0).getTime();
  expect([ago(now, now, 'fr'), ago(now - 50 * 3600_000, now, 'fr')].map((s) => s.replaceAll('\u00a0', ' '))).toEqual(["à l'instant", 'il y a 2 j']);
  expect(clock(new Date(2026, 11, 11, 23, 59).getTime(), now, 'fr')).toBe('11/12');
  expect(times(1.5, 'fr')).toBe('1,5×');
  expect([keyLabel('ArrowUp', 'fr'), keyLabel('ShiftLeft', 'fr'), buttonLabel(20, 'fr')]).toEqual(['Flèche haut', 'Maj gauche', 'Bouton 20']);
  expect([keyLabel('Enter', 'fr'), keyLabel('NumpadEnter', 'fr'), keyLabel('Numpad5', 'fr')]).toEqual(['Entrée', 'Entrée (pavé num.)', '5 (pavé num.)']);
  expect(gameWarnings({ level: 'exact', features: [{ id: 'status-panel', name: 'Tu equipo', available: false }], locale: 'fr' })).toEqual([
    'Votre équipe\u00a0: non disponible.',
  ]);
  const info = debugInfo({
    version: null,
    session: sessionOf({ features: [{ id: 'status-panel', name: 'Tu equipo', available: false, reason: 'Aucun jeu' }] }),
    speed: 1,
    realSpeed: null,
    padName: null,
    locale: 'fr',
  });
  expect(info).toContainEqual(['Votre équipe', 'Non disponible\u00a0: Aucun jeu']);
});
