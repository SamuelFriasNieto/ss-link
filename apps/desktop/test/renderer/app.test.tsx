// @vitest-environment jsdom
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';
import { engineArrives, sessionOf, stubBrowser } from './fake-engine';

let crashed: (code: number) => void = () => {};
let roomsUrl: string | null = null;
let joinRoom: { code: string; name: string } | null = null;
let updateReady: (version: string) => void = () => {};

afterEach(() => vi.unstubAllGlobals());

beforeEach(() => {
  roomsUrl = null;
  joinRoom = null;
  cleanup();
  window.localStorage.clear();
  stubBrowser();
  const api: SslinkApi = {
    library: {
      cover: async () => null,
    catalog: async () => ({games:[],entries:[]}), preview: async () => null,
      accept: async () => null, remove: async () => {}, path: async () => '',
    },
    changeGame: async () => {},
    loadRom: async () => {},
    onEngineCrashed: (cb) => void (crashed = cb),
    onAutoload: () => {},
    appInfo: async () => ({ version: '0.2.0', roomsUrl, joinRoom, speed: null }),
    onUpdateReady: (cb) => void (updateReady = cb),
    openUpdateNews: async () => {},
    restartToUpdate: async () => {},
  };
  window.sslink = api;
});

test('si el motor cae, la ventana lo dice y se puede volver a cargar', async () => {
  render(<App />);
  await act(async () => crashed(3221225477));
  expect(screen.getByText(/El motor se ha cerrado inesperadamente \(código 3221225477\)/)).toBeTruthy();
  expect(screen.getByText('Cargar ROM')).toBeTruthy();
});

test('la ventana avisa cuando hay una versión nueva lista', async () => {
  render(<App />);
  await act(async () => updateReady('0.4.0'));
  expect(screen.getByText(/La versión 0\.4\.0 está lista/)).toBeTruthy();
});

test('la sala se puede usar sin haber cargado ninguna ROM', async () => {
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  expect(await screen.findByText('Crear sala')).toBeTruthy();
});

test('sin servidor de salas configurado, la ventana lo dice y todo lo demás sigue igual', async () => {
  render(<App />);
  expect(await screen.findByText(/Servidor de salas sin configurar/)).toBeTruthy();
  expect(screen.getByText('Cargar ROM')).toBeTruthy();
});

/** WebSocket de mentira: guarda lo que manda la app y deja simular al servidor. */
class FakeWebSocket {
  static last: FakeWebSocket | null = null;
  sent: { t: string; hello?: unknown }[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeWebSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {}
}

test('con --room (desarrollo) la ventana entra sola en la sala, y recuerda nombre y código por si sales', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  joinRoom = { code: 'PRUEBA', name: 'Jugador A' };
  render(<App />);
  fireEvent.click(await screen.findByText('Salir'));
  expect(FakeWebSocket.last!.url).toContain('/rooms/PRUEBA?');
  expect((screen.getByLabelText('Tu nombre') as HTMLInputElement).value).toBe('Jugador A');
  expect((screen.getByLabelText('Código de sala') as HTMLInputElement).value).toBe('PRUEBA');
});

test('con un --room que no vale, la ventana dice por qué y la sala se puede usar a mano', async () => {
  roomsUrl = 'ws://127.0.0.1:8787';
  joinRoom = { code: 'MAL', name: 'Jugador A' };
  render(<App />);
  expect(await screen.findByText(/El código de sala no es válido/)).toBeTruthy();
  expect(screen.getByText('Crear sala')).toBeTruthy();
});

test('la sala anuncia el juego del motor que arranca y lo retira si ese motor cae', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
  fireEvent.click(screen.getByText('Crear sala'));
  const ws = FakeWebSocket.last!;
  act(() => {
    ws.onopen?.({});
    ws.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [] }) });
  });

  const { engine } = engineArrives();
  const hello = { systemId: 'nds', familyId: 'pokemon', engineId: 'pokemon-gen4', versionId: 'soul-silver-es', label: 'SoulSilver', familyWire: 1, features: [] };
  engine(sessionOf({ hello }));
  expect(ws.sent.at(-1)).toEqual({ t: 'game', hello });

  await act(async () => crashed(1));
  expect(ws.sent.at(-1)).toEqual({ t: 'game', hello: null });
});

test('en la sala, sin juego cargado, hay chat: se envía a todos y llega lo que escriben los demás', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
  fireEvent.click(screen.getByText('Crear sala'));
  expect(screen.queryByLabelText('Mensaje')).toBeNull();
  const ws = FakeWebSocket.last!;
  const ana = { id: 'a1', name: 'Ana', appVersion: '0.2.0', game: null };
  act(() => {
    ws.onopen?.({});
    ws.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [ana] }) });
  });

  fireEvent.change(screen.getByLabelText('Mensaje'), { target: { value: 'hola 👋' } });
  fireEvent.keyDown(screen.getByLabelText('Mensaje'), { key: 'Enter' });
  expect(ws.sent.at(-1)).toEqual({ t: 'send', to: '*', ch: 'app.chat', msg: { v: 1, text: 'hola 👋' } });

  act(() => ws.onmessage?.({ data: JSON.stringify({ t: 'msg', from: 'a1', ch: 'app.chat', msg: { v: 1, text: '¡buenas!' } }) }));
  expect(screen.getByText(/^: ¡buenas!$/).closest('li')!.textContent).toMatch(/^\d\d:\d\dAna: ¡buenas!$/);
});

/** Las cuatro funcionalidades de la app, disponibles. */
const ALL = [
  { id: 'status-panel', name: 'Tu equipo', available: true },
  { id: 'friend-panel', name: 'Panel de amigos', available: true },
  { id: 'friends-on-map', name: 'Amigos en el mapa', available: true },
  { id: 'encounter-panel', name: 'Rival en combate', available: true },
];

const headings = () => Array.from(document.querySelectorAll('#side h2'), (h) => h.textContent);

test('la columna no enseña la versión del juego ni la lista de funciones', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine } = engineArrives();
  engine(sessionOf({ label: 'Pokémon Edición Plata SoulSilver (España)', gameCode: 'IPGS', features: ALL }));
  const side = document.querySelector('#side') as HTMLElement;
  expect(within(side).queryByText(/IPGS/)).toBeNull();
  expect(within(side).queryByText(/versión conocida/)).toBeNull();
  expect(within(side).queryByText('Pokémon Edición Plata SoulSilver (España)')).toBeNull();
  expect(within(side).queryByText('Rival en combate')).toBeNull();
});

test('con un juego reconocido y todo disponible, no hay aviso', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine } = engineArrives();
  engine(sessionOf({ level: 'exact', features: ALL }));
  expect(document.querySelector('.game-warning')).toBeNull();
});

test('si algo no va a funcionar, un aviso arriba de la columna dice qué y por qué', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine } = engineArrives();
  const off = { id: 'friends-on-map', name: 'Amigos en el mapa', available: false, reason: 'Le falta la capacidad overworld' };
  engine(sessionOf({ level: null, features: [ALL[0], off] }));
  const warning = document.querySelector('#side > .game-warning') as HTMLElement;
  expect(document.querySelector('#side')!.firstElementChild).toBe(warning);
  expect(within(warning).getByText('Este juego no se reconoce: algunas funciones no van a estar.')).toBeTruthy();
  expect(within(warning).getByText('Amigos en el mapa: Le falta la capacidad overworld.')).toBeTruthy();
});

test('la columna va en el orden del jugador: rival, sala, amigos, tu equipo y chat', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
  fireEvent.click(screen.getByText('Crear sala')); // el chat solo sale dentro de una sala
  act(() => {
    FakeWebSocket.last!.onopen?.({});
    FakeWebSocket.last!.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [] }) });
  });
  const { engine } = engineArrives();
  engine(sessionOf({ features: ALL }));
  const wild = partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
  engine({ t: 'plugin', id: 'encounter-panel', msg: { kind: 'wild', foes: [{ trainer: null, mons: [wild], active: [0], seen: [0] }] } });
  expect(headings()).toEqual(['Chikorita salvaje', 'Sala', 'Amigos', 'Tu equipo', 'Chat']);
});

test('la columna sigue el orden elegido; un panel oculto no se ve pero sigue montado', async () => {
  window.localStorage.setItem('sslink.player', JSON.stringify({ panelOrder: ['status-panel', 'friend-panel', 'room', 'encounter-panel', 'chat'], hiddenPanels: ['friend-panel'] }));
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine } = engineArrives();
  engine(sessionOf({ features: ALL }));
  expect(headings()).toEqual(['Tu equipo', 'Amigos', 'Sala']);
  const hidden = Array.from(document.querySelectorAll('#side section.off'), (s) => s.querySelector('h2')!.textContent);
  expect(hidden).toEqual(['Amigos']);
});

test('el tema elegido se pone en la página y se recuerda', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  expect(document.documentElement.dataset.theme).toBe('night');
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Tema' }));
  fireEvent.click(screen.getByRole('button', { name: 'Papel' }));
  expect(document.documentElement.dataset.theme).toBe('paper');
  expect(JSON.parse(window.localStorage.getItem('sslink.player')!).theme).toBe('paper');
});

test('Ajustes → Juego lleva los ajustes de las funcionalidades, si hay un juego cargado', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Juego' }));
  expect(screen.getByText('Carga un juego para ver sus ajustes.')).toBeTruthy();
  const { engine } = engineArrives();
  engine(sessionOf({ features: [{ id: 'exp-share', name: 'Experiencia para el resto del equipo', available: true }] }));
  expect(screen.queryByText('Carga un juego para ver sus ajustes.')).toBeNull();
  engine({ t: 'plugin', id: 'exp-share', msg: { percent: 80, reason: null } });
  expect((screen.getByLabelText('Experiencia para el resto del equipo') as HTMLSelectElement).value).toBe('80');
});

test('la barra lleva los controles de las funcionalidades del juego cargado', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  expect(screen.queryByLabelText('Repelente')).toBeNull();
  const { engine } = engineArrives();
  engine(sessionOf({ features: [{ id: 'repel', name: 'Repelente constante', available: true }] }));
  engine({ t: 'plugin', id: 'repel', msg: { mode: 'all', reason: null } });
  const select = screen.getByLabelText('Repelente') as HTMLSelectElement;
  expect(select.closest('header')).not.toBeNull();
  expect(select.value).toBe('all');
});

test('quien entra en la sala o sale se notifica sobre el juego, y sigue en el chat', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
  fireEvent.click(screen.getByText('Crear sala'));
  const ws = FakeWebSocket.last!;
  const says = (m: unknown) => act(() => ws.onmessage?.({ data: JSON.stringify(m) }));
  const ana = { id: 'a1', name: 'Ana', appVersion: '0.2.0', game: null };
  const bea = { id: 'b1', name: 'Bea', appVersion: '0.2.0', game: null };
  act(() => ws.onopen?.({}));
  engineArrives().engine(sessionOf());
  const notices = () => Array.from(document.querySelectorAll('#game .notice'), (n) => n.textContent);
  says({ t: 'welcome', you: 'p0', peers: [ana] });
  expect(notices()).toEqual([]); // quien ya estaba no ha entrado ahora
  says({ t: 'peer-joined', peer: bea });
  says({ t: 'msg', from: 'a1', ch: 'app.chat', msg: { v: 1, text: '¡buenas!' } });
  says({ t: 'peer-left', id: 'a1' });
  expect(notices()).toEqual(['Bea ha entrado en la sala', 'Ana ha salido de la sala']);
  expect(screen.getByText(/Bea ha entrado/, { selector: '.chat-notice' })).toBeTruthy();
});

/** Lo que la lógica de los amigos en el mapa le dice a su interfaz. */
const friendsOnMap = (over: Record<string, unknown> = {}) =>
  ({
    t: 'plugin',
    id: 'friends-on-map',
    msg: { friends: [{ id: 'p1', name: 'Ana', where: { kind: 'map' } }], spots: null, emotes: { self: null, friends: {} }, reason: null, ...over },
  }) as never;

test('los botones «Seguir» de los amigos en el mapa van dentro de la sala, sin título propio (ADR 0048)', async () => {
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  await screen.findByText('Crear sala');
  const { engine } = engineArrives();
  engine(sessionOf({ features: ALL }));
  engine(friendsOnMap());
  const follow = screen.getByRole('button', { name: 'Seguir a Ana' });
  expect(within(follow.closest('section')!).getByRole('heading').textContent).toBe('Sala');
  expect(headings()).not.toContain('Amigos en el mapa');
  expect(screen.queryByRole('checkbox', { name: 'Ver a mis amigos en el juego' })).toBeNull();
});

test('encima del juego, el lienzo de los amigos en el mapa: no recibe el ratón', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine } = engineArrives();
  engine(sessionOf({ features: ALL }));
  const overlay = document.querySelector('#game canvas.game-overlay');
  expect(overlay).not.toBeNull();
  expect(overlay!.getAttribute('aria-hidden')).toBe('true');
});

test('las teclas 1 a 8 mandan su emote a los amigos en el mapa', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine, sent } = engineArrives();
  engine(sessionOf({ features: ALL }));
  fireEvent.keyDown(window, { code: 'Digit3' });
  expect(sent('plugin')).toContainEqual({ t: 'plugin', id: 'friends-on-map', msg: { emote: 3 } });
});

test('si en este juego no se puede ver a los demás, el motivo va al aviso de arriba de la columna', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine } = engineArrives();
  engine(sessionOf({ features: ALL }));
  engine(friendsOnMap({ reason: 'Esta versión del juego no se reconoce' }));
  const warning = document.querySelector('#side > .game-warning') as HTMLElement;
  expect(within(warning).getByText('Amigos en el mapa: Esta versión del juego no se reconoce.')).toBeTruthy();
  engine(friendsOnMap({ reason: null }));
  expect(document.querySelector('#side > .game-warning')).toBeNull();
});

test('la columna se oculta y se vuelve a mostrar; oculta sigue montada, para que sus diálogos salgan igual', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const side = document.querySelector('#side') as HTMLElement;
  expect(side.classList.contains('collapsed')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar la columna' }));
  expect(side.classList.contains('collapsed')).toBe(true);
  expect(within(side).getByText(/Servidor de salas sin configurar/)).toBeTruthy();
  expect(JSON.parse(window.localStorage.getItem('sslink.player')!).column).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar la columna' }));
  expect(side.classList.contains('collapsed')).toBe(false);
});

test('sin amigos en el mapa disponibles, ni botones «Seguir» ni lienzo encima del juego, y las teclas de los emotes no mandan nada', async () => {
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  await screen.findByText('Crear sala');
  const { engine } = engineArrives();
  const off = { id: 'friends-on-map', name: 'Amigos en el mapa', available: false, reason: 'Le falta la capacidad overworld' };
  engine(sessionOf({ features: [ALL[0], ALL[1], off, ALL[3]] }));
  engine(friendsOnMap());
  expect(screen.queryByRole('button', { name: 'Seguir a Ana' })).toBeNull();
  expect(document.querySelector('#game canvas.game-overlay')).toBeNull();
});

test('la dificultad solo aparece en Ajustes → Juego y sigue los cambios de la pareja', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine, sent } = engineArrives();
  engine(sessionOf({ features: ALL }));
  const publish = (difficulty: string) => engine({
    t: 'plugin', id: 'friend-panel',
    msg: { friends: [], duo: { asked: null, partner: { name: 'Ana', here: false, settings: { difficulty, trainers: null, bosses: -2 } } } },
  });
  publish('Hard');
  expect(screen.queryByLabelText('Dificultad')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Juego' }));
  publish('Hard');
  const panel = within(screen.getByRole('tabpanel'));
  const difficulty = panel.getByLabelText('Dificultad') as HTMLSelectElement;
  expect(difficulty.value).toBe('Hard');
  publish('Harder');
  expect(difficulty.value).toBe('Harder');
  fireEvent.change(panel.getByLabelText('Jefes'), { target: { value: '1' } });
  expect(sent('plugin').at(-1)).toEqual({ t: 'plugin', id: 'friend-panel', msg: { t: 'duo-settings', settings: { difficulty: 'Harder', trainers: null, bosses: 1 } } });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByLabelText('Dificultad')).toBeNull();
});
