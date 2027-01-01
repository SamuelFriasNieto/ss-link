// @vitest-environment jsdom
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';
import { FINGERS, NARROW, SHORT } from '../../src/renderer/media';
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
    onEngineCrashed: (cb) => void (crashed = cb),
    onAutoload: () => {},
    appInfo: async () => ({ version: '0.2.0', roomsUrl, joinRoom, speed: null }),
    onUpdateReady: (cb) => void (updateReady = cb),
    openUpdateNews: async () => {},
    openDiscord: async () => {},
    restartToUpdate: async () => {},
    reportFailure: () => {},
  };
  window.sslink = api;
});

const openOptions = () => fireEvent.click(screen.getByRole('button', { name: /^Opciones/ }));
const openSettings = () => {
  openOptions();
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
};

test('si el motor cae, la ventana lo dice y se puede volver a cargar', async () => {
  render(<App />);
  await act(async () => crashed(3221225477));
  expect(screen.getByText(/El motor se ha cerrado inesperadamente \(código 3221225477\)/)).toBeTruthy();
  expect(await screen.findByText('Empieza a jugar')).toBeTruthy();
});

test('la ventana avisa cuando hay una versión nueva lista', async () => {
  render(<App />);
  await act(async () => updateReady('0.4.0'));
  expect(screen.getByText(/La versión 0\.4\.0 está lista/)).toBeTruthy();
});

test('sin servidor de salas configurado, la ventana lo dice y todo lo demás sigue igual', async () => {
  render(<App />);
  expect(await screen.findByText(/Servidor de salas sin configurar/)).toBeTruthy();
  expect(await screen.findByText('Empieza a jugar')).toBeTruthy();
});

describe('la sala desde la portada', () => {
  const side = () => document.querySelector('#side') as HTMLElement;
  const start = async () => {
    roomsUrl = 'ws://127.0.0.1:8787';
    render(<App />);
    await screen.findByText('Crear sala');
  };

  test('crear y entrar con un código son dos botones; cada uno abre lo suyo y se cierra', async () => {
    await start();
    expect(side().className).toBe('collapsed');
    fireEvent.click(screen.getByText('Tengo un código'));
    expect(side().className).toBe('popup');
    expect(within(side()).getByLabelText('Código de sala')).toBeTruthy();
    expect(within(side()).queryByText('Crear sala')).toBeNull();
    fireEvent.click(screen.getByText('Crear sala'));
    expect(within(side()).queryByLabelText('Código de sala')).toBeNull();
    expect(within(side()).getByRole('button', { name: 'Crear sala' })).toBeTruthy();
    fireEvent.pointerDown(side());
    expect(side().className).toBe('popup');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(side().className).toBe('collapsed');
    fireEvent.click(screen.getByText('Crear sala'));
    fireEvent.pointerDown(document.body);
    expect(side().className).toBe('collapsed');
  });

  test('con un juego, la sala vuelve a la columna', async () => {
    await start();
    engineArrives().engine(sessionOf());
    expect(side().className).toBe('');
    expect(within(side()).getByText('Crear sala')).toBeTruthy();
    expect(screen.queryByText('Tengo un código')).toBeNull();
  });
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

/** Desde la portada: el botón, el nombre y crear. */
async function createRoom() {
  fireEvent.click(await screen.findByText('Crear sala'));
  const card = within(document.querySelector('#side') as HTMLElement);
  fireEvent.change(card.getByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
  fireEvent.click(card.getByText('Crear sala'));
}

test('con --room (desarrollo) la ventana entra sola en la sala, y recuerda nombre y código por si sales', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  joinRoom = { code: 'PRUEBA', name: 'Jugador A' };
  render(<App />);
  fireEvent.click(await screen.findByText('Salir'));
  expect(FakeWebSocket.last!.url).toContain('/rooms/PRUEBA?');
  // «Salir» se pinta antes de que la ventana se suscriba a la sala: el cambio puede llegar un poco después.
  fireEvent.click(await screen.findByText('Tengo un código'));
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
  await createRoom();
  const ws = FakeWebSocket.last!;
  act(() => {
    ws.onopen?.({});
    ws.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [] }) });
  });

  const { engine } = engineArrives();
  const hello = {
    systemId: 'nds',
    familyId: 'pokemon',
    engineId: 'pokemon-gen4',
    versionId: 'soul-silver-es',
    label: 'SoulSilver',
    familyWire: 1,
    features: [],
  };
  engine(sessionOf({ hello }));
  expect(ws.sent.at(-1)).toEqual({ t: 'game', hello });

  await act(async () => crashed(1));
  expect(ws.sent.at(-1)).toEqual({ t: 'game', hello: null });
});

test('en la sala, sin juego cargado, hay chat: se envía a todos y llega lo que escriben los demás', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  await createRoom();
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

/** Las funcionalidades de la app, disponibles. */
const ALL = [
  { id: 'status-panel', name: 'Tu equipo', available: true },
  { id: 'friend-panel', name: 'Panel de amigos', available: true },
  { id: 'friends-on-map', name: 'Amigos en el mapa', available: true },
  { id: 'encounter-panel', name: 'Rival en combate', available: true },
  { id: 'wild-panel', name: 'Salvajes', available: true },
  { id: 'item-panel', name: 'Objetos', available: true },
  { id: 'repel', name: 'Repelente constante', available: true },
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

/** Una sala con Ana dentro, que ya tiene juego, y la lógica de los amigos que la conoce. */
async function withAna() {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  await createRoom();
  act(() => {
    FakeWebSocket.last!.onopen?.({});
    FakeWebSocket.last!.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [{ id: 'p1', name: 'Ana', appVersion: '0.2.0', game: null }] }) });
  });
  const { engine, sent } = engineArrives();
  engine(sessionOf({ features: ALL }));
  const mons = [partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 })];
  const plugin = (id: string, msg: unknown) => engine({ t: 'plugin', id, msg } as never);
  plugin('status-panel', { party: { mons, source: 'engine' }, care: null });
  const friend = {
    id: 'p1',
    name: 'Ana',
    game: 'SoulSilver',
    place: 'Ciudad Malva',
    party: [{ ...mons[0], nickname: 'BAYLEEF' }],
    challenge: { reason: null, max: 0, double: false },
    duo: { state: 'none' },
  };
  const friends = (more: object = {}) => plugin('friend-panel', { friends: [friend], ...more });
  friends();
  return { friends, sent, onMap: () => engine(friendsOnMap()) };
}
const people = () => Array.from(document.querySelectorAll('#side .person-name'), (e) => e.textContent);

test('la columna son dos tarjetas: dónde estás y la sala, con cada persona una vez y el chat', async () => {
  await withAna();
  expect(headings()).toEqual(['Sala']);
  expect(people()).toEqual(['Tú', 'Ana']);
  expect(screen.getByText('Ciudad Malva')).toBeTruthy();
  expect(Array.from(document.querySelectorAll('.mini-mon'), (e) => e.getAttribute('title'))).toEqual(['CHIKORITA, Nv. 5', 'BAYLEEF, Nv. 5']);
  expect(screen.getByLabelText('Mensaje').closest('.room')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Retar' })).toBeNull();
});

test('al pulsar a un amigo sale su equipo y lo que se puede hacer con él; «Seguir» es de otra funcionalidad', async () => {
  const { onMap } = await withAna();
  fireEvent.click(screen.getByRole('button', { name: 'Ana' }));
  onMap(); // lo que contesta la lógica al montarse el botón
  expect(screen.getByText('BAYLEEF')).toBeTruthy();
  for (const name of ['Retar', 'Seguir a Ana', 'Historia en pareja']) expect(screen.getByRole('button', { name })).toBeTruthy();
});

test('en la sala, tras pulsar algo con el ratón el teclado vuelve al juego, salvo si se ha abierto un diálogo', async () => {
  const { friends } = await withAna();
  const press = (e: HTMLElement) => {
    fireEvent.pointerDown(e);
    act(() => e.focus());
    fireEvent.pointerUp(e);
    fireEvent.click(e);
  };
  press(screen.getByRole('button', { name: 'Ana' }));
  expect(document.activeElement!.id).toBe('game');
  press(screen.getByLabelText('Mensaje'));
  expect(document.activeElement).toBe(screen.getByLabelText('Mensaje'));
  friends({ duo: { asked: null, partner: { name: 'Ana', here: false } } });
  press(screen.getByRole('button', { name: 'Deshacer pareja' }));
  const dialog = screen.getByRole('dialog');
  expect(document.activeElement).toBe(dialog);
  press(within(dialog).getByRole('button', { name: 'No' }));
  expect(document.activeElement!.id).toBe('game');
  friends({ dialog: { peer: 'p1', step: 'options' } });
  const box = screen.getByRole('checkbox', { name: 'Con EXP y EVs' });
  press(box);
  expect(document.activeElement).toBe(box); // el juego no recibe nada con el diálogo abierto
});

test('lo quitado en Aspecto: tu equipo o el chat, o la sala entera, que sigue montada para sus preguntas', async () => {
  window.localStorage.setItem('sslink.player', JSON.stringify({ hiddenPanels: ['status-panel', 'chat'] }));
  await withAna();
  expect(screen.getByText('Tú').closest('[hidden]')).not.toBeNull();
  expect(screen.queryByLabelText('Mensaje')).toBeNull();
  cleanup();
  window.localStorage.setItem('sslink.player', JSON.stringify({ hiddenPanels: ['room'] }));
  const { friends } = await withAna();
  friends({ duo: { asked: { id: 'p1', name: 'Ana' }, partner: null } });
  expect(screen.getByRole('dialog').closest('section')!.className).toContain('off');
});

test('sin juego, en la sala estás tú igual', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  joinRoom = { code: 'PRUEBA', name: 'Jugador A' };
  render(<App />);
  await screen.findByText('Salir');
  act(() => {
    FakeWebSocket.last!.onopen?.({});
    FakeWebSocket.last!.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [] }) });
  });
  await screen.findByText('Tú');
  expect(people()).toEqual(['Tú']);
});

test('el tema elegido se pone en la página y se recuerda', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  expect(document.documentElement.dataset.theme).toBe('night');
  openSettings();
  expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Aspecto'); // sin juego, Partida no tiene nada
  fireEvent.click(screen.getByRole('button', { name: 'Papel' }));
  expect(document.documentElement.dataset.theme).toBe('paper');
  expect(JSON.parse(window.localStorage.getItem('sslink.player')!).theme).toBe('paper');
});

test('con un juego sin ajustes propios, Partida lo dice', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  engineArrives().engine(sessionOf());
  openSettings();
  expect(screen.getByRole('tabpanel', { name: 'Partida' }).textContent).toBe('Este juego no tiene ajustes propios.');
});

test('Ajustes → Partida lleva los ajustes de las funcionalidades, si hay un juego cargado', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  openSettings();
  fireEvent.click(screen.getByRole('tab', { name: 'Partida' }));
  expect(screen.getByText('Carga un juego para ver sus ajustes.')).toBeTruthy();
  const { engine } = engineArrives();
  engine(
    sessionOf({
      features: [
        { id: 'exp-share', name: 'Experiencia para el resto del equipo', available: true },
        { id: 'instant-text', name: 'Texto instantáneo', available: true },
      ],
    }),
  );
  expect(screen.queryByText('Carga un juego para ver sus ajustes.')).toBeNull();
  engine({ t: 'plugin', id: 'exp-share', msg: { percent: 80, reason: null } });
  expect((screen.getByLabelText('Experiencia para el resto del equipo') as HTMLSelectElement).value).toBe('80');
  engine({ t: 'plugin', id: 'instant-text', msg: { on: true, reason: null } });
  expect(screen.getByLabelText<HTMLInputElement>('Texto instantáneo').checked).toBe(true);
});

describe('dónde estás, lo primero de la columna', () => {
  const here = () => document.querySelector('#side > .here') as HTMLElement;
  /** Lo que se ve, sin lo que la app aparta. */
  const seen = () =>
    Array.from(here().querySelectorAll<HTMLElement>('[data-feature]'))
      .filter((p) => !p.hidden && p.textContent)
      .map((p) => p.dataset.feature);
  const start = async () => {
    render(<App />);
    await screen.findByText(/Servidor de salas sin configurar/);
    const { engine } = engineArrives();
    engine(sessionOf({ features: ALL }));
    const plugin = (id: string, msg: unknown) => engine({ t: 'plugin', id, msg } as never);
    const route = () => {
      plugin('wild-panel', {
        place: 'Ruta 29',
        dex: null,
        period: 'day',
        search: true,
        groups: [{ method: 'grass', mons: [{ species: 16, min: 2, max: 3, chance: 55, items: [] }] }],
      });
      plugin('item-panel', { place: 'Ruta 29', at: { x: 1, y: 1 }, items: [{ kind: 'ball', item: 17, count: 1, taken: false, x: 1, y: 3 }] });
      plugin('repel', { mode: 'weak', reason: null });
    };
    const fight = () =>
      plugin('encounter-panel', {
        kind: 'wild',
        foes: [{ trainer: null, mons: [partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 })], active: [0], seen: [0] }],
      });
    return { plugin, route, fight };
  };

  test('a la derecha del juego, los iconos y debajo la columna', async () => {
    await start();
    expect(Array.from(document.querySelector('main')!.children, (e) => e.id || e.className)).toEqual(['game', 'toolbar', 'side']);
  });

  test('sin juego no está; con él, no se ve hasta que tiene algo', async () => {
    render(<App />);
    await screen.findByText(/Servidor de salas sin configurar/);
    expect(here()).toBeNull();
    engineArrives().engine(sessionOf({ features: ALL }));
    expect(here().hidden).toBe(true);
  });

  test('en una ruta, todo a la vista y nada sobre el juego', async () => {
    const { route } = await start();
    route();
    expect(here().hidden).toBe(false);
    expect(seen()).toEqual(['wild-panel', 'item-panel', 'repel']);
    expect(headings().slice(0, 2)).toEqual(['Ruta 29', 'Sala']);
    expect(document.querySelector('#game')!.textContent).not.toContain('Ruta 29');
  });

  test('en combate solo está el rival, y al acabar vuelve lo de antes', async () => {
    const { route, fight, plugin } = await start();
    route();
    fight();
    expect(seen()).toEqual(['encounter-panel']);
    plugin('encounter-panel', { reason: 'No hay combate' });
    expect(seen()).toEqual(['wild-panel', 'item-panel', 'repel']);
  });

  test('al buscar solo está lo encontrado; un combate a medias manda más', async () => {
    const { route, fight } = await start();
    route();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pidgey' } });
    expect(seen()).toEqual(['wild-panel']);
    fight();
    expect(seen()).toEqual(['encounter-panel']);
  });

  test('lo quitado en Aspecto no sale: una parte, o el panel entero', async () => {
    window.localStorage.setItem('sslink.player', JSON.stringify({ hiddenPanels: ['item-panel', 'encounter-panel'] }));
    const { route, fight } = await start();
    route();
    fight();
    expect(seen()).toEqual(['wild-panel', 'repel']);
    cleanup();
    window.localStorage.setItem('sslink.player', JSON.stringify({ hiddenPanels: ['here'] }));
    (await start()).route();
    expect(here().className).toContain('off');
  });

  test('tras pulsar algo con el ratón, el teclado vuelve al juego; al escribir en el buscador, no', async () => {
    const { route } = await start();
    route();
    const press = (e: HTMLElement) => {
      fireEvent.pointerDown(e);
      act(() => e.focus());
      fireEvent.pointerUp(e);
      fireEvent.click(e);
    };
    press(within(here()).getByText('Pidgey').closest('li')!);
    expect(document.activeElement!.id).toBe('game');
    const select = screen.getByLabelText('Repelente');
    fireEvent.pointerDown(select);
    act(() => select.focus());
    fireEvent.change(select, { target: { value: 'all' } });
    expect(document.activeElement!.id).toBe('game');
    const field = screen.getByRole('searchbox');
    press(field);
    expect(document.activeElement).toBe(field);
    expect(fireEvent.keyDown(field, { code: 'Backspace', key: 'Backspace', repeat: true })).toBe(true);
    expect(document.activeElement).toBe(field);
  });
});

test('quien entra en la sala o sale se notifica sobre el juego, y sigue en el chat', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  await createRoom();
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
  engineArrives().engine(sessionOf());
  const side = document.querySelector('#side') as HTMLElement;
  expect(side.classList.contains('collapsed')).toBe(false);
  openOptions();
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar la columna' }));
  expect(side.classList.contains('collapsed')).toBe(true);
  expect(within(side).getByText(/Servidor de salas sin configurar/)).toBeTruthy();
  expect(JSON.parse(window.localStorage.getItem('sslink.player')!).column).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar la columna' }));
  expect(side.classList.contains('collapsed')).toBe(false);
});

describe.each([
  ['estrecha: un móvil en vertical', NARROW, 'narrow'],
  ['baja: un móvil en horizontal', SHORT, 'short no-column'],
  ['grande que se toca con el dedo: una tableta, con los botones de la derecha en el borde', FINGERS, 'fingers no-column'],
])('una ventana %s', (_, mine, layout) => {
  beforeEach(() => void vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === mine, addEventListener() {}, removeEventListener() {} })));

  test('la columna no le quita sitio al juego: se abre encima con su icono, que también la cierra', async () => {
    render(<App />);
    await screen.findByText(/Servidor de salas sin configurar/);
    engineArrives().engine(sessionOf());
    const side = document.querySelector('#side') as HTMLElement;
    expect(document.querySelector('main')!.className).toBe(layout);
    expect(side.className).toBe('collapsed');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar la columna' }));
    expect(side.className).toBe('sheet');
    expect(document.querySelector('main')!.className).toBe(layout);
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar la columna' }));
    expect(side.className).toBe('collapsed');
    // Es de este momento: lo elegido para una ventana grande no cambia.
    expect(JSON.parse(window.localStorage.getItem('sslink.player')!).column).toBe(true);
  });

  test('al volver a los juegos se cierra: el siguiente empieza sin nada encima', async () => {
    render(<App />);
    await screen.findByText(/Servidor de salas sin configurar/);
    engineArrives().engine(sessionOf());
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar la columna' }));
    fireEvent.click(screen.getByRole('button', { name: 'Volver a los juegos' }));
    await act(async () => fireEvent.click(screen.getByText('Volver al selector')));
    engineArrives().engine(sessionOf());
    expect(document.querySelector('#side')!.className).toBe('collapsed');
  });
});

test('en una tableta sin los botones en pantalla, la columna sigue junto al juego', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === FINGERS, addEventListener() {}, removeEventListener() {} }));
  window.localStorage.setItem('sslink.player', JSON.stringify({ touchPad: 'off' }));
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  engineArrives().engine(sessionOf());
  expect(document.querySelector('main')!.className).toBe('');
  expect(document.querySelector('#side')!.className).toBe('');
});

describe('lo que escriben los demás, sobre el juego', () => {
  const says = (text: string) =>
    act(() => FakeWebSocket.last!.onmessage?.({ data: JSON.stringify({ t: 'msg', from: 'p1', ch: 'app.chat', msg: { v: 1, text } }) }));
  const notices = () => Array.from(document.querySelectorAll('#game .notice'), (e) => e.textContent);
  const stored = (settings: object) => window.localStorage.setItem('sslink.player', JSON.stringify(settings));

  test('con la columna oculta sale como notificación; lo tuyo, no', async () => {
    stored({ column: false });
    await withAna();
    says('¿vienes?');
    fireEvent.change(screen.getByLabelText('Mensaje'), { target: { value: 'voy' } });
    fireEvent.keyDown(screen.getByLabelText('Mensaje'), { key: 'Enter' });
    expect(notices()).toEqual(['Ana: ¿vienes?']);
  });

  test('con la columna a la vista no se repite, salvo a pantalla completa, que la tapa', async () => {
    await withAna();
    says('hola');
    expect(notices()).toEqual([]);
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.getElementById('game') });
    try {
      says('¿estás?');
      expect(notices()).toEqual(['Ana: ¿estás?']);
    } finally {
      Reflect.deleteProperty(document, 'fullscreenElement');
    }
  });

  test.each(['chat', 'room'])('si se ha quitado de la columna (%s), tampoco sale aquí', async (hidden) => {
    stored({ column: false, hiddenPanels: [hidden] });
    await withAna();
    says('hola');
    expect(notices()).toEqual([]);
  });

  test('uno largo no tapa el juego: sale el principio, y entero en el chat', async () => {
    stored({ column: false });
    await withAna();
    says('a'.repeat(400));
    expect(notices()).toEqual([`Ana: ${'a'.repeat(120)}…`]);
  });
});

test('sin amigos en el mapa disponibles, ni lienzo encima del juego ni emotes', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine, sent } = engineArrives();
  const off = { id: 'friends-on-map', name: 'Amigos en el mapa', available: false, reason: 'Le falta la capacidad overworld' };
  engine(sessionOf({ features: [ALL[0], ALL[1], off, ALL[3]] }));
  expect(document.querySelector('#game canvas.game-overlay')).toBeNull();
  fireEvent.keyDown(window, { code: 'Digit3' });
  expect(sent('plugin').filter((m) => m.id === 'friends-on-map')).toEqual([]);
});

test('la dificultad solo aparece en Ajustes → Partida y sigue los cambios de la pareja', async () => {
  render(<App />);
  await screen.findByText(/Servidor de salas sin configurar/);
  const { engine, sent } = engineArrives();
  engine(sessionOf({ features: ALL }));
  const publish = (difficulty: string) =>
    engine({
      t: 'plugin',
      id: 'friend-panel',
      msg: { friends: [], duo: { asked: null, partner: { name: 'Ana', here: false, settings: { difficulty, trainers: null, bosses: -2 } } } },
    });
  publish('Hard');
  expect(screen.queryByLabelText('Dificultad')).toBeNull();
  openSettings();
  fireEvent.click(screen.getByRole('tab', { name: 'Partida' }));
  publish('Hard');
  const panel = within(screen.getByRole('tabpanel'));
  const difficulty = panel.getByLabelText('Dificultad') as HTMLSelectElement;
  expect(difficulty.value).toBe('Hard');
  publish('Harder');
  expect(difficulty.value).toBe('Harder');
  fireEvent.change(panel.getByLabelText('Jefes'), { target: { value: '1' } });
  expect(sent('plugin').at(-1)).toEqual({
    t: 'plugin',
    id: 'friend-panel',
    msg: { t: 'duo-settings', settings: { difficulty: 'Harder', trainers: null, bosses: 1 } },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByLabelText('Dificultad')).toBeNull();
});
