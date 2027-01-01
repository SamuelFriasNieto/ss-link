// @vitest-environment jsdom
// La ventana con un juego en marcha: lo que se manda al motor, lo que se pinta y lo que se recuerda.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';
import { engineArrives, fakeGl, sessionOf, stubBrowser } from './fake-engine';

let browser: ReturnType<typeof stubBrowser>;
let autoload: (path: string) => void;
let crashed: (code: number) => void;
let devSpeed: number | null;

beforeEach(() => {
  devSpeed = null;
  window.localStorage.clear();
  browser = stubBrowser();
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
    onAutoload: (cb) => void (autoload = cb),
    appInfo: async () => ({ version: '0.3.0', roomsUrl: null, joinRoom: null, speed: devSpeed }),
    onUpdateReady: () => {},
    openUpdateNews: async () => {},
    openDiscord: async () => {},
    restartToUpdate: async () => {},
    reportFailure: () => {},
  };
  window.sslink = api;
});
afterEach(() => {
  fullscreen(false);
  cleanup();
  vi.unstubAllGlobals();
});

async function playing(session = sessionOf()) {
  render(<App />);
  await act(async () => autoload('F:/juego.nds'));
  const e = engineArrives();
  await act(async () => e.engine({ t: 'av', av: { fps: 60, sampleRate: 32728, width: 256, height: 384 } }));
  await act(async () => e.engine(session));
  return e;
}
const canvases = () => Array.from(document.querySelectorAll<HTMLCanvasElement>('#game canvas'));
const box = (c: HTMLCanvasElement) => [c.style.left, c.style.top, c.style.width, c.style.height];
const press = (code: string, on: EventTarget = window) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })));
/** Lo que hace el navegador al entrar en pantalla completa o salir. */
const fullscreen = (on: boolean) =>
  act(() => {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: on ? document.getElementById('game') : null });
    document.dispatchEvent(new Event('fullscreenchange'));
  });
/** Una pantalla que solo se refresca cuando se le dice. */
function fakeScreen() {
  const waiting: FrameRequestCallback[] = [];
  const cancelled = vi.fn();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => waiting.push(cb));
  vi.stubGlobal('cancelAnimationFrame', cancelled);
  let now = 0;
  return { cancelled, refresh: (at = (now += 1000 / 60)) => waiting.splice(0).forEach((cb) => cb(at)) };
}
/** Las notificaciones que se ven sobre el juego, de arriba abajo. */
const notices = () => Array.from(document.querySelectorAll('#game .notice'), (n) => n.textContent);
const image = (n = 0) => ({ t: 'frame' as const, rgba: new Uint8Array(256 * 384 * 4).fill(n).buffer, width: 256, height: 384, wide: null, after: 1000 / 60 });
const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Lo que no son los cinco iconos está en el panel «Opciones», que se queda abierto. */
const openOptions = () => {
  const button = screen.getByRole('button', { name: /^Opciones/ });
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
};
const option = (label: string, value: string) => {
  openOptions();
  choose(label, value);
};

describe('velocidad y sonido', () => {
  test('al arrancar un juego, el motor recibe lo elegido; y otra vez en cada cambio', async () => {
    const e = await playing();
    expect(e.sent('playback')).toEqual([{ t: 'playback', speed: 1, normalSound: true }]);
    option('Velocidad', '4');
    expect(e.sent('playback').at(-1)).toEqual({ t: 'playback', speed: 4, normalSound: true });
    fireEvent.click(screen.getByLabelText('Música y efectos a 1×'));
    expect(e.sent('playback').at(-1)).toEqual({ t: 'playback', speed: 4, normalSound: false });
  });

  test('al arrancar un juego, el motor sabe en qué hora dejarlo; y otra vez en cada cambio', async () => {
    const e = await playing();
    expect(e.sent('clock')).toEqual([{ t: 'clock', time: null }]);
    option('Hora del juego', 'night');
    expect(e.sent('clock').at(-1)).toEqual({ t: 'clock', time: 'night' });
    option('Hora del juego', '');
    expect(e.sent('clock').at(-1)).toEqual({ t: 'clock', time: null });
  });

  test('con --speed el juego va a esa velocidad sin cambiar la guardada, hasta que se elige otra', async () => {
    devSpeed = 5;
    const e = await playing();
    expect(e.sent('playback').at(-1)).toMatchObject({ speed: 5 });
    openOptions();
    expect(screen.getByLabelText<HTMLSelectElement>('Velocidad').value).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }));
    const saved = () => JSON.parse(window.localStorage.getItem('sslink.player')!);
    expect(saved()).toMatchObject({ speed: 1, muted: true });
    press('Comma');
    expect(e.sent('playback').at(-1)).toMatchObject({ speed: 4.5 });
    expect(saved()).toMatchObject({ speed: 4.5 });
  });

  test('las teclas , y . bajan y suben un escalón, sin salirse', async () => {
    const e = await playing();
    press('Period');
    expect(e.sent('playback').at(-1)).toMatchObject({ speed: 1.5 });
    for (let i = 0; i < 3; i++) press('Comma');
    expect(e.sent('playback').at(-1)).toMatchObject({ speed: 0.5 });
    for (let i = 0; i < 15; i++) press('Period');
    expect(e.sent('playback').at(-1)).toMatchObject({ speed: 5 });
  });

  test('si el motor no llega, se ve a cuánto va; al cambiar de velocidad se olvida', async () => {
    const e = await playing();
    option('Velocidad', '5');
    e.engine({ t: 'speed', real: 3.2 });
    expect(screen.getByText('va a 3,2×')).toBeTruthy();
    option('Velocidad', '4');
    expect(screen.queryByText(/va a/)).toBeNull();
  });

  test('el volumen y el silencio llegan al sonido', async () => {
    await playing();
    const gain = browser.gains.at(-1)!.gain;
    expect(gain.value).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }));
    expect(gain.value).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }));
    expect(gain.value).toBe(1);
  });
});

describe('pantallas', () => {
  test('sin juego no hay lienzos, y se dice qué hacer', async () => {
    render(<App />);
    expect(await screen.findByText(/Empieza a jugar/)).toBeTruthy();
    expect(canvases()).toEqual([]);
  });

  test('cada pantalla se pinta en su lienzo con su trozo de la imagen, y se confirma', async () => {
    const { refresh } = fakeScreen();
    const e = await playing();
    e.engine(image());
    expect(browser.painted).toEqual([]); // se pinta con la pantalla, no cuando llega
    refresh();
    expect(browser.painted).toEqual([
      { canvas: canvases()[0], args: [-0, -0, 0, 0, 256, 192] },
      { canvas: canvases()[1], args: [-0, -192, 0, 192, 256, 192] },
    ]);
    expect(canvases().map((c) => [c.width, c.height])).toEqual([
      [256, 192],
      [256, 192],
    ]);
    expect(e.sent('frame-ack')).toHaveLength(1);
  });

  test('cada refresco de la pantalla avisa al motor, con su hora: es lo que marca el ritmo', async () => {
    const { refresh, cancelled } = fakeScreen();
    const first = await playing();
    refresh(100);
    refresh(116.7);
    expect(first.sent('refresh')).toEqual([
      { t: 'refresh', at: 100 },
      { t: 'refresh', at: 116.7 },
    ]);
    engineArrives(); // otra ROM: el motor anterior ya no cuenta
    expect(cancelled).toHaveBeenCalled();
  });

  test('en cada refresco se confirma la imagen antes de pedir el siguiente avance: si no, el motor la daría por pendiente', async () => {
    const { refresh } = fakeScreen();
    const e = await playing();
    e.engine(image());
    refresh(16);
    expect(e.order(['frame-ack', 'refresh'])).toEqual(['frame-ack', 'refresh']);
  });

  test('si un refresco falla, el siguiente llega igual: la imagen no se congela', async () => {
    const { refresh } = fakeScreen();
    const e = await playing();
    e.failOnce('refresh');
    try {
      refresh(16);
    } catch {
      // que el error salga o no es cosa del navegador; lo que importa es lo siguiente
    }
    refresh(33);
    expect(e.sent('refresh')).toEqual([{ t: 'refresh', at: 33 }]);
  });

  test('un fotograma que llega antes que los lienzos también se confirma', async () => {
    const { refresh } = fakeScreen();
    render(<App />);
    const e = engineArrives();
    e.engine({ t: 'frame', rgba: new ArrayBuffer(4), width: 1, height: 1, wide: null, after: 1000 / 60 });
    refresh();
    expect(e.sent('frame-ack')).toHaveLength(1);
  });

  test('si se juntan imágenes (ventana atascada), las que no se van a ver también se confirman', async () => {
    const { refresh } = fakeScreen();
    const e = await playing();
    for (const n of [1, 2, 3, 4]) e.engine(image(n));
    expect(e.sent('frame-ack')).toHaveLength(2);
    refresh();
    expect(e.sent('frame-ack')).toHaveLength(3);
    expect(browser.painted).toHaveLength(2); // una imagen, en sus dos pantallas
  });

  test('la disposición y la tecla E colocan los lienzos', async () => {
    await playing();
    expect(canvases().map(box)).toEqual([
      ['244px', '0px', '512px', '384px'],
      ['244px', '384px', '512px', '384px'],
    ]);
    press('KeyE');
    expect(canvases().map((c) => c.style.top)).toEqual(['384px', '0px']);
    openOptions();
    choose('Disposición', 'side');
    expect(canvases().map((c) => c.style.left)).toEqual(['0px', '500px']);
  });

  test('el táctil funciona en el lienzo de abajo y no en el de arriba', async () => {
    const e = await playing();
    const [top, touch] = canvases();
    for (const c of [top, touch]) c.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 192 }) as DOMRect;
    fireEvent.pointerDown(top, { clientX: 10, clientY: 10, button: 0 });
    expect(e.sent('input')).toEqual([]);
    fireEvent.pointerDown(touch, { clientX: 0, clientY: 0, button: 0 });
    expect(e.sent('input').at(-1)).toMatchObject({ state: { pointer: { y: 0, pressed: true } } });
  });

  test('con otra ROM, el motor anterior deja de recibir los controles', async () => {
    const first = await playing();
    const second = engineArrives();
    press('KeyX');
    expect(first.sent('input')).toEqual([]);
    expect(second.sent('input')).toHaveLength(1);
  });

  test('con una consola con joystick, sus teclas y su táctil llegan al motor', async () => {
    const e = await playing(
      sessionOf({
        stick: true,
        screens: [
          { x: 0, y: 0, width: 400, height: 240, touch: false },
          { x: 40, y: 240, width: 320, height: 240, touch: true },
        ],
      }),
    );
    press('KeyI');
    expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 0, stick: { x: 0, y: -0x7fff } } });
    expect(canvases().map((c) => [c.width, c.height])).toEqual([
      [400, 240],
      [320, 240],
    ]);
  });

  test('si el reloj se pone dentro del juego, Opciones avisa de que la hora puede no coincidir; si no, no', async () => {
    await playing(sessionOf({ clockSetInGame: true }));
    openOptions();
    expect(screen.getByText(/la hora que pusiste en su reloj/)).toBeTruthy();
    cleanup();
    await playing(sessionOf({}));
    openOptions();
    expect(screen.queryByText(/la hora que pusiste en su reloj/)).toBeNull();
  });

  test('a una consola sin X ni Y no le llegan', async () => {
    const e = await playing(sessionOf({ withoutXY: true }));
    press('KeyS');
    press('KeyX');
    expect(e.sent('input').map((m) => (m.state as { buttons: number }).buttons)).toEqual([1 << 8]); // solo la A
  });

  test('con una consola de una pantalla y sin X ni Y, Controles no los enseña', async () => {
    await playing(sessionOf({ withoutXY: true, screens: [{ x: 0, y: 0, width: 240, height: 160, touch: false }] }));
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Controles' }));
    const rows = screen.getAllByRole('rowheader').map((r) => r.textContent);
    expect(rows).toContain('A');
    for (const name of ['X', 'Y', 'Intercambiar pantallas']) expect(rows).not.toContain(name);
  });

  test('con una sola pantalla, el atajo de intercambiarlas no cambia lo elegido para las demás consolas', async () => {
    await playing(sessionOf({ screens: [{ x: 0, y: 0, width: 240, height: 160, touch: false }] }));
    const before = window.localStorage.getItem('sslink.player');
    press('KeyE');
    expect(window.localStorage.getItem('sslink.player')).toBe(before);
  });

  test('una consola de una pantalla no ofrece disposiciones', async () => {
    await playing(sessionOf({ screens: [{ x: 0, y: 0, width: 240, height: 160, touch: false }] }));
    expect(canvases()).toHaveLength(1);
    openOptions();
    expect(screen.queryByLabelText('Disposición')).toBeNull();
    expect(screen.getByLabelText('Tamaño del juego')).toBeTruthy();
  });

  test('pantalla completa: solo el juego, y el cambio de velocidad se avisa encima', async () => {
    const e = await playing();
    const game = document.getElementById('game')!;
    const full = vi.fn(async () => {});
    game.requestFullscreen = full;
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(full).toHaveBeenCalledTimes(1);
    press('Period');
    expect(game.querySelector('.notice')).toBeNull(); // se ve en el icono de Opciones
    press('Comma');
    fullscreen(true);
    press('Period');
    expect(game.querySelector('.notice')?.textContent).toBe('1,5×');
    expect(e.sent('playback').at(-1)).toMatchObject({ speed: 1.5 });
  });

  test('el aviso dura un momento: no vuelve a salir al entrar otra vez en pantalla completa', async () => {
    await playing();
    fullscreen(true);
    vi.useFakeTimers();
    try {
      press('Period');
      press('Period');
      expect(document.querySelector('#game .notice')?.textContent).toBe('2×');
      act(() => void vi.advanceTimersByTime(2000));
      expect(document.querySelector('#game .notice')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a pantalla completa, los errores también se ven: puede ser que la partida no se esté guardando', async () => {
    const e = await playing();
    e.engine({ t: 'error', message: 'No se pudo guardar la partida: disco lleno' });
    expect(document.querySelector('#game .alert')).toBeNull();
    fullscreen(true);
    expect(document.querySelector('#game .alert')?.textContent).toMatch(/disco lleno/);
  });
});

describe('notificaciones', () => {
  const tell = (id: string, msg: unknown) => ({ t: 'plugin', id, msg }) as never;

  test('las de cualquier funcionalidad salen sobre el juego, apiladas, la más nueva abajo', async () => {
    const e = await playing();
    e.engine(tell('friend-panel', { notice: '¡Habéis vencido a Roque!' }));
    e.engine(tell('exp-share', { percent: 50, reason: null, notice: 'Poto ha llegado al tope de nivel (Nv. 20)' }));
    e.engine(tell('status-panel', { t: 'heal-result', result: 'timeout', notice: 'El juego no ha respondido', failed: true }));
    expect(notices()).toEqual(['¡Habéis vencido a Roque!', 'Poto ha llegado al tope de nivel (Nv. 20)', 'El juego no ha respondido']);
    expect(Array.from(document.querySelectorAll('#game .notice.failed'), (n) => n.textContent)).toEqual(['El juego no ha respondido']);
  });

  test('lo que no es un texto no sale', async () => {
    const e = await playing();
    for (const msg of [null, 'hola', { notice: 3 }, { notice: '' }, { friends: [] }]) e.engine(tell('friend-panel', msg));
    expect(notices()).toEqual([]);
  });

  test('como mucho cuatro a la vez: se va la más antigua', async () => {
    const e = await playing();
    for (const n of [1, 2, 3, 4, 5]) e.engine(tell('friend-panel', { notice: `Aviso ${n}` }));
    expect(notices()).toEqual(['Aviso 2', 'Aviso 3', 'Aviso 4', 'Aviso 5']);
  });

  test('cada una se va a su hora, y un texto largo dura más', async () => {
    const e = await playing();
    vi.useFakeTimers();
    try {
      const long = '¡Habéis vencido a Roque! Ganas 144 Pokécuartos. BAYLEEF sube al nivel 17. Guarda la partida para conservarlo.';
      e.engine(tell('friend-panel', { notice: long }));
      e.engine(tell('friend-panel', { notice: 'Ana no ha aceptado' }));
      act(() => void vi.advanceTimersByTime(3500));
      expect(notices()).toEqual([long]);
      act(() => void vi.advanceTimersByTime(8500));
      expect(notices()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  test('otro resultado de los estados sustituye al anterior: no se amontonan', async () => {
    const e = await playing();
    e.engine({ t: 'state-done', ok: true, text: 'Estado 1 guardado' });
    e.engine(tell('friend-panel', { notice: 'Ana no ha aceptado' }));
    e.engine({ t: 'state-done', ok: true, text: 'Estado 2 guardado' });
    expect(notices()).toEqual(['Ana no ha aceptado', 'Estado 2 guardado']);
  });
});

describe('estados de guardado', () => {
  const pressF = (code: string, init: KeyboardEventInit = {}) =>
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, ...init })));

  test('F2 carga el hueco 2 y lo deja elegido; con la Mayús izquierda, guarda', async () => {
    const e = await playing();
    pressF('F2');
    pressF('ShiftLeft', { shiftKey: true });
    pressF('F4', { shiftKey: true });
    expect(e.sent('state')).toEqual([
      { t: 'state', action: 'load', slot: 2 },
      { t: 'state', action: 'save', slot: 4 },
    ]);
    expect(screen.getByRole('button', { name: 'Estado 4' })).toBeTruthy();
  });

  test('la barra manda guardar, cargar y deshacer con el hueco elegido', async () => {
    const e = await playing(sessionOf({ states: { slots: [null, Date.now(), null, null], canUndo: true } }));
    const open = () => fireEvent.click(screen.getByRole('button', { name: /^Estado \d$/ }));
    open();
    fireEvent.click(screen.getByRole('button', { name: /^Hueco 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cargar estado' }));
    open();
    fireEvent.click(screen.getByRole('button', { name: /Deshacer carga/ }));
    expect(e.sent('state')).toEqual([
      { t: 'state', action: 'load', slot: 2 },
      { t: 'state', action: 'undo' },
    ]);
  });

  test('los huecos se actualizan con cada aviso del motor', async () => {
    const e = await playing();
    await act(async () => e.engine({ t: 'states', slots: [null, null, Date.now(), null], canUndo: true }));
    fireEvent.click(screen.getByRole('button', { name: /^Estado \d$/ }));
    expect(screen.getByRole('button', { name: /^Hueco 3/ }).textContent).not.toContain('vacío');
    expect((screen.getByRole('button', { name: /Deshacer carga/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  test('el resultado de cada orden se avisa sobre el juego, también fuera de pantalla completa', async () => {
    const e = await playing();
    await act(async () => e.engine({ t: 'state-done', ok: true, text: 'Estado 2 guardado' }));
    expect(document.querySelector('#game .notice')?.textContent).toBe('Estado 2 guardado');
    await act(async () => e.engine({ t: 'state-done', ok: false, text: 'El hueco 3 está vacío' }));
    expect(document.querySelector('#game .notice')?.textContent).toBe('El hueco 3 está vacío');
  });

  test('un fallo se queda más rato: es un texto más largo', async () => {
    const e = await playing();
    vi.useFakeTimers();
    try {
      act(() => void e.engine({ t: 'state-done', ok: true, text: 'Estado 1 guardado' }));
      // La animación dura lo mismo que el aviso: sin ella no se vería nada.
      expect(document.querySelector<HTMLElement>('#game .notice')?.style.getPropertyValue('--ms')).toBe('3000ms');
      act(() => void vi.advanceTimersByTime(3100));
      expect(document.querySelector('#game .notice')).toBeNull();
      act(() => void e.engine({ t: 'state-done', ok: false, text: 'No se pudo guardar el estado 1: disco lleno' }));
      act(() => void vi.advanceTimersByTime(5000));
      expect(document.querySelector('#game .notice.failed')?.textContent).toMatch(/disco lleno/);
      act(() => void vi.advanceTimersByTime(5000));
      expect(document.querySelector('#game .notice')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test('con la ventana normal, cambiar la velocidad no quita un aviso que se está leyendo', async () => {
    const e = await playing();
    await act(async () => e.engine({ t: 'state-done', ok: false, text: 'El hueco 3 está vacío' }));
    press('Period');
    expect(document.querySelector('#game .notice')?.textContent).toBe('El hueco 3 está vacío');
    fullscreen(true);
    press('Period');
    expect(notices()).toEqual(['El hueco 3 está vacío', '2×']); // salen los dos
  });

  test('sin juego cargado, las teclas F no mandan nada ni cambian el hueco', async () => {
    render(<App />);
    const e = engineArrives();
    pressF('F3');
    expect(e.sent('state')).toEqual([]);
    e.engine(sessionOf());
    expect(screen.getByRole('button', { name: 'Estado 1' })).toBeTruthy();
  });

  test('el hueco elegido se recuerda al volver a abrir la app', async () => {
    await playing();
    pressF('F3');
    cleanup();
    await playing();
    expect(screen.getByRole('button', { name: 'Estado 3' })).toBeTruthy();
  });
});

describe('la partida y los ajustes', () => {
  test('en cada guardado se recuerda dónde estabas y tu equipo, para la portada', async () => {
    const e = await playing(sessionOf({ features: [{ id: 'wild-panel', name: 'Salvajes', available: true }] }));
    await act(async () => e.engine({ t: 'plugin', id: 'wild-panel', msg: { place: 'Ruta 201', groups: [], period: 'day', dex: null } }));
    expect(window.localStorage.getItem('sslink.last.rom-1')).toBeNull();
    await act(async () => e.engine({ t: 'saved', at: 1234 }));
    expect(JSON.parse(window.localStorage.getItem('sslink.last.rom-1')!)).toMatchObject({ at: 1234, place: 'Ruta 201' });
  });

  test('cuándo se guardó: al cargar, y en cada guardado', async () => {
    const e = await playing(sessionOf({ savedAt: Date.now() - 2 * 24 * 3600_000 }));
    openOptions();
    expect(screen.getByText('Guardado hace 2 d')).toBeTruthy();
    await act(async () => e.engine({ t: 'saved', at: Date.now() }));
    expect(screen.getByText('Guardado ahora mismo')).toBeTruthy();
  });

  test('el aviso de que no se pudo guardar se quita cuando sí se guarda; los demás, no', async () => {
    const e = await playing();
    e.engine({ t: 'error', message: 'No se pudo guardar la partida: disco lleno', saving: true });
    expect(screen.getByText(/disco lleno/)).toBeTruthy();
    await act(async () => e.engine({ t: 'saved', at: Date.now() }));
    expect(screen.queryByText(/disco lleno/)).toBeNull();
    e.engine({ t: 'error', message: 'Error en el motor: otra cosa' });
    await act(async () => e.engine({ t: 'saved', at: Date.now() }));
    expect(screen.getByText(/otra cosa/)).toBeTruthy();
  });

  test('un guardado no quita el aviso de que otra ROM no se pudo cargar', async () => {
    const e = await playing();
    e.engine({ t: 'error', message: 'No se pudo guardar la partida: disco lleno', saving: true });
    window.sslink.loadRom = async () => {
      throw new Error('La ROM no existe');
    };
    await act(async () => autoload('F:/perdida.nds'));
    await act(async () => e.engine({ t: 'saved', at: Date.now() }));
    expect(screen.getByText(/La ROM no existe/)).toBeTruthy();
  });

  test('todo se recuerda al volver a abrir la app', async () => {
    await playing();
    option('Velocidad', '3');
    openOptions();
    choose('Disposición', 'side-top');
    choose('Tamaño del juego', '80');
    option('Hora del juego', 'night');
    cleanup();
    const e = await playing();
    expect(e.sent('clock')).toEqual([{ t: 'clock', time: 'night' }]);
    expect(e.sent('playback')).toEqual([{ t: 'playback', speed: 3, normalSound: true }]);
    openOptions();
    expect((screen.getByLabelText('Disposición') as HTMLSelectElement).value).toBe('side-top');
    expect((screen.getByLabelText('Tamaño del juego') as HTMLInputElement).value).toBe('80');
  });

  test('si la ROM no se puede cargar, se dice por qué y deja de poner que está cargando', async () => {
    render(<App />);
    await act(async () => autoload('F:/rota.nds'));
    expect(document.querySelector('#game')!.textContent).toBe('Cargando…');
    engineArrives().engine({ t: 'error', message: 'Ningún sistema reconoce esta ROM' });
    expect(screen.getByText('Ningún sistema reconoce esta ROM')).toBeTruthy();
    expect(screen.queryByText('Cargando…')).toBeNull();
  });

  test('si el motor cae, se puede volver a cargar la misma ROM', async () => {
    await playing();
    expect(screen.queryByText('Última ROM')).toBeNull();
    await act(async () => crashed(1));
    expect(await screen.findByText('Empieza a jugar')).toBeTruthy();
    expect(screen.queryByText('Cargando…')).toBeNull();
  });
});

describe('controles', () => {
  const pressKey = (code: string, type = 'keydown') => act(() => void window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })));
  const openControls = () => {
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Controles' }));
  };

  test('con la ventana Ajustes abierta, el juego no recibe teclas ni atajos; al cerrarla, sí', async () => {
    const e = await playing();
    openControls();
    pressKey('KeyX');
    pressKey('Period');
    expect(e.sent('input')).toEqual([]);
    expect(e.sent('playback')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    pressKey('KeyX', 'keyup');
    pressKey('KeyX');
    expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 1 << 8 } }); // A
  });

  test('con la ventana abierta, un atajo asignado a Enter no le quita su efecto al teclado', async () => {
    window.localStorage.setItem('sslink.controls', JSON.stringify({ keyboard: { faster: 'Enter' } }));
    await playing();
    openControls();
    const enter = new KeyboardEvent('keydown', { code: 'Enter', bubbles: true, cancelable: true });
    act(() => void window.dispatchEvent(enter));
    expect(enter.defaultPrevented).toBe(false);
  });

  test('con la ventana abierta, el resto de la página es inerte; al cerrarla, no', async () => {
    await playing();
    const inert = () => ['.toolbar', '#game', '#side'].map((s) => !!document.querySelector(s)!.closest('[inert]'));
    expect(inert()).toEqual([false, false, false]);
    openControls();
    expect(inert()).toEqual([true, true, true]);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(inert()).toEqual([false, false, false]);
  });

  test('con la ventana abierta, los atajos del mando no hacen nada', async () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ id: 'Mando', buttons, axes: [0, 0, 0, 0] }] });
    try {
      const { refresh } = fakeScreen();
      const e = await playing();
      openControls();
      buttons[7] = { pressed: true, value: 1 }; // RT: acelerar
      act(() => refresh());
      expect(e.sent('playback')).toHaveLength(1);
    } finally {
      delete (navigator as { getGamepads?: unknown }).getGamepads;
    }
  });

  test('una tecla cambiada en Ajustes se usa en el juego y se recuerda', async () => {
    const e = await playing();
    openControls();
    fireEvent.click(screen.getByRole('button', { name: 'A, teclado: X' }));
    pressKey('KeyP');
    pressKey('KeyP', 'keyup');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    pressKey('KeyP');
    expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 1 << 8 } });
    expect(JSON.parse(window.localStorage.getItem('sslink.controls')!).keyboard.a).toBe('KeyP');
  });

  test('Ajustes tiene sus secciones, se abre en Partida, y Diagnóstico habla del juego cargado sin decir dónde está el archivo', async () => {
    await playing();
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Partida', 'Aspecto', 'Vídeo', 'Controles', 'Diagnóstico']);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Partida');
    fireEvent.click(screen.getByRole('tab', { name: 'Diagnóstico' }));
    const panel = screen.getByRole('tabpanel').textContent;
    expect(panel).toContain('0.3.0');
    expect(panel).toContain('SoulSilver (IPGS)');
    expect(panel).not.toContain('F:/');
  });

  test('con un diálogo de una funcionalidad, el mando no llega al juego', async () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ id: 'Mando', buttons, axes: [0, 0, 0, 0] }] });
    const dialog = document.createElement('div');
    dialog.className = 'modal';
    dialog.dataset.pad = '';
    try {
      const { refresh } = fakeScreen();
      const e = await playing();
      document.body.append(dialog);
      act(() => refresh());
      const before = e.sent('input').length;
      buttons[1] = { pressed: true, value: 1 };
      act(() => refresh());
      expect(e.sent('input')).toHaveLength(before);
    } finally {
      dialog.remove();
      delete (navigator as { getGamepads?: unknown }).getGamepads;
    }
  });

  test('el mando llega al juego, y sus atajos a la app', async () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ id: 'Mando', buttons, axes: [0, 0, 0, 0] }] });
    try {
      const { refresh } = fakeScreen();
      const e = await playing();
      buttons[1] = { pressed: true, value: 1 }; // derecha: A
      buttons[7] = { pressed: true, value: 1 }; // RT: acelerar
      act(() => refresh());
      expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 1 << 8 } });
      expect(e.sent('playback').at(-1)).toMatchObject({ speed: 1.5 });
    } finally {
      delete (navigator as { getGamepads?: unknown }).getGamepads;
    }
  });
});

test('cambiar de juego permite cancelar, mantiene el motor si se rechaza y vuelve al selector si se guarda', async () => {
  await playing();
  const change = (window.sslink.changeGame = vi.fn().mockRejectedValueOnce(Error('Combate en pareja')).mockResolvedValue(undefined));
  const request = () => fireEvent.click(screen.getByRole('button', { name: 'Volver a los juegos' }));
  request();
  expect(screen.getByText(/guarda dentro del juego/i)).toBeTruthy();
  fireEvent.click(screen.getByText('Cancelar'));
  expect(change).not.toHaveBeenCalled();
  request();
  fireEvent.click(screen.getByText('Volver al selector'));
  expect(await screen.findByText(/Combate en pareja/)).toBeTruthy();
  expect(canvases()).toHaveLength(2);
  request();
  fireEvent.click(screen.getByText('Volver al selector'));
  expect(await screen.findByText('Empieza a jugar')).toBeTruthy();
  expect(canvases()).toHaveLength(0);
});

test('si ha fallado el guardado no se pide cambiar de juego', async () => {
  const e = await playing();
  e.engine({ t: 'error', saving: true, message: 'disco lleno' });
  fireEvent.click(screen.getByRole('button', { name: 'Volver a los juegos' }));
  expect(screen.getByText(/no se pudo guardar/i)).toBeTruthy();
  expect(screen.queryByText('Volver al selector')).toBeNull();
  expect(canvases()).toHaveLength(2);
});
describe('panorámica (ADR 0064)', () => {
  const pickWide = (name: string) => {
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Vídeo' }));
    fireEvent.click(screen.getByRole('radio', { name }));
  };
  const sides = () => document.querySelector<HTMLElement>('#game .wide-sides');

  test('se elige en Ajustes › Vídeo, llega al motor y se recuerda', async () => {
    const e = await playing(sessionOf({ canWiden: true }));
    expect(e.sent('wide')).toEqual([{ t: 'wide', ratio: null }]);
    pickWide('16:9');
    expect(e.sent('wide').at(-1)).toEqual({ t: 'wide', ratio: '16:9' });
    expect(JSON.parse(window.localStorage.getItem('sslink.player')!).wide).toBe('16:9');
    pickWide('No');
    expect(e.sent('wide').at(-1)).toEqual({ t: 'wide', ratio: null });
  });

  test('la imagen que la lleva ocupa todo el hueco; las demás van en 4:3, centradas y con negro a los lados', async () => {
    const { refresh } = fakeScreen();
    const e = await playing(sessionOf({ canWiden: true }));
    pickWide('16:9');
    // Hueco de 1000×768: apiladas, 384 de alto cada una.
    expect(box(canvases()[0])).toEqual(['244px', '0px', '512px', '384px']);
    expect([sides()!.style.left, sides()!.style.width]).toEqual(['159px', '682px']);
    e.engine({ ...image(), wide: 16 / 9 });
    act(() => refresh());
    expect(box(canvases()[0])).toEqual(['159px', '0px', '682px', '384px']);
    e.engine({ ...image(), wide: null });
    act(() => refresh());
    expect(box(canvases()[0])).toEqual(['244px', '0px', '512px', '384px']);
    expect(box(canvases()[1])).toEqual(['244px', '384px', '512px', '384px']);
  });

  test('con un juego que no sabe, todo queda como siempre y se dice', async () => {
    await playing();
    pickWide('16:9');
    expect(sides()).toBeNull();
    expect(box(canvases()[0])).toEqual(['244px', '0px', '512px', '384px']);
    expect(screen.getByText('Este juego no la admite.')).toBeTruthy();
  });

  test('en una consola que ya tiene la pantalla ancha, se dice que no hace falta', async () => {
    await playing(
      sessionOf({
        screens: [
          { x: 0, y: 0, width: 400, height: 240, touch: false },
          { x: 40, y: 240, width: 320, height: 240, touch: true },
        ],
      }),
    );
    pickWide('16:9');
    expect(sides()).toBeNull();
    expect(screen.queryByText('Este juego no la admite.')).toBeNull();
    expect(screen.getByText('Este juego ya se ve en panorámica: no hace falta.')).toBeTruthy();
  });
});

describe('resolución (ADR 0070)', () => {
  const openVideo = () => {
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Vídeo' }));
  };
  const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
  const later = () => screen.queryByText(/la próxima vez que abras un juego/);
  const cannot = () => screen.queryByText(/Este equipo no puede con más resolución/);

  test('se elige en Ajustes › Vídeo, se recuerda, y se pide al abrir el juego', async () => {
    const loadRom = (window.sslink.loadRom = vi.fn(async () => 'rom-1'));
    await playing();
    expect(loadRom).toHaveBeenLastCalledWith('F:/juego.nds', 1);
    openVideo();
    expect(later()).toBeNull();
    pick('2×');
    expect(later()).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('sslink.player')!).resolution).toBe(2);
    await act(async () => autoload('F:/otro.nds'));
    expect(loadRom).toHaveBeenLastCalledWith('F:/otro.nds', 2);
  });

  test('si el equipo no puede, se dice; al volver a la de la consola, ya no hace falta', async () => {
    window.localStorage.setItem('sslink.player', JSON.stringify({ resolution: 2 }));
    await playing(sessionOf({ resolution: { wanted: 2, shown: 1 } }));
    openVideo();
    expect(cannot()).toBeTruthy();
    expect(later()).toBeNull();
    pick('1×');
    expect(cannot()).toBeNull();
    expect(later()).toBeNull();
  });

  test('con una consola que no la puede subir, no se ofrece; lo demás de Vídeo, sí', async () => {
    await playing(sessionOf({ resolution: null }));
    openVideo();
    expect(screen.queryByRole('radio', { name: '2×' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'xBRZ' })).toBeTruthy();
  });
});

describe('filtro de imagen', () => {
  const openVideo = () => {
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Vídeo' }));
  };
  const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
  const plain = () => Array.from(document.querySelectorAll<HTMLCanvasElement>('#game > canvas:not(.filtered)'));
  const filtered = () => Array.from(document.querySelectorAll<HTMLCanvasElement>('#game > canvas.filtered'));

  /** Lo que da cada lienzo al pedirle WebGL; lo demás, como siempre. */
  const webgl = (of: (c: HTMLCanvasElement) => unknown) => {
    const usual = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
      return type === 'webgl2' ? of(this) : usual.call(this, type);
    } as never;
  };

  test('si el equipo no puede con los que usan la tarjeta gráfica, se dice', async () => {
    webgl(() => null);
    await playing();
    openVideo();
    const warning = () => screen.queryByText(/Este equipo no puede/);
    pick('Suave');
    expect(warning()).toBeNull();
    pick('xBRZ');
    expect(warning()).toBeTruthy();
  });

  test('se elige en Ajustes › Vídeo y se recuerda; de fábrica no hay ninguno', async () => {
    await playing();
    openVideo();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Píxeles' }).checked).toBe(true);
    pick('xBRZ');
    expect(JSON.parse(window.localStorage.getItem('sslink.player')!).filter).toBe('xbrz');
    pick('Píxeles');
    expect(JSON.parse(window.localStorage.getItem('sslink.player')!).filter).toBeNull();
  });

  test('«Suave» cambia cómo se amplía el lienzo del juego, sin otro encima', async () => {
    await playing();
    openVideo();
    expect(plain().map((c) => c.className)).toEqual(['', '']);
    pick('Suave');
    expect(plain().map((c) => c.className)).toEqual(['smooth', 'smooth']);
    expect(filtered()).toHaveLength(0);
  });

  test.each(['xBRZ', 'LCD'])('%s va en otro lienzo, en el sitio de cada pantalla; el del juego se sigue pintando', async (name) => {
    const cards = new Map<HTMLCanvasElement, ReturnType<typeof fakeGl>>();
    webgl((c) => cards.set(c, cards.get(c) ?? fakeGl()).get(c)!.gl);
    const { refresh } = fakeScreen();
    const e = await playing(sessionOf({ canWiden: true }));
    openVideo();
    pick('16:9');
    pick(name);
    e.engine({ ...image(), wide: 16 / 9 });
    act(() => refresh());
    expect(filtered().map(box)).toEqual(plain().map(box));
    expect(box(filtered()[0])).toEqual(['159px', '0px', '682px', '384px']);
    expect(filtered().map((c) => [c.hidden, cards.get(c)?.of('drawArrays').length])).toEqual([
      [false, 1],
      [false, 1],
    ]);
    expect(browser.painted.map((p) => p.canvas)).toEqual(plain());
    expect(e.sent('frame-ack')).toHaveLength(1);
  });
});

describe('botones en pantalla', () => {
  /** Si se toca la pantalla con el dedo (`pointer: coarse`). */
  const fingers = (coarse: boolean) =>
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }));
  const pad = () => screen.queryByRole('group', { name: 'Botones en pantalla' });

  test('salen solos donde se toca con el dedo, y no con ratón', async () => {
    fingers(true);
    await playing();
    expect(pad()).not.toBeNull();
    cleanup();
    fingers(false);
    await playing();
    expect(pad()).toBeNull();
  });

  test('llegan al juego, y las pantallas les dejan sitio', async () => {
    fingers(true);
    const e = await playing();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'A' }), { pointerId: 1 });
    expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 1 << 8 } });
    // El hueco es de 1000×768: media botonera a cada lado, y el juego entero en medio.
    expect(box(canvases()[0])).toEqual(['244px', '0px', '512px', '384px']);
    expect(pad()!.className).toContain('sides');
  });

  test('se pueden quitar, o poner también con ratón, y se recuerda', async () => {
    fingers(true);
    await playing();
    fireEvent.click(screen.getByLabelText('Opciones'));
    fireEvent.click(screen.getByRole('button', { name: /Ajustes/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Controles' }));
    const setting = screen.getByLabelText('Botones en pantalla', { selector: 'select' });
    fireEvent.change(setting, { target: { value: 'off' } });
    expect(document.querySelector('.touch-pad')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('sslink.player')!)).toMatchObject({ touchPad: 'off' });
    fireEvent.change(setting, { target: { value: 'on' } });
    expect(document.querySelector('.touch-pad')).not.toBeNull();
  });
});
