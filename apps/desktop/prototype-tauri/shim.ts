// PROTOTIPO (#544). Hace de preload: da a la ventana su `window.sslink` y su MessagePort, sin cambiar su código. Al otro lado está
// el proceso principal de siempre, en QuickJS (quickjs/electron.ts). Al medir (`__ENGINE__`) no lo hay: solo un juego y su motor.
import type { Locale } from '@ss-link/core';
import type { LanguageState } from '../src/locale';
import type { RomRow, SslinkApi } from '../src/preload/preload';
import { windowOptions } from './options';
import { pipe } from './pipe';
import { link } from './link';
import { decode, encode } from './wire';

interface Hello {
  port: number;
  token: string;
  worker: boolean;
  /** Al medir, con lo que se ha abierto la app. */
  args?: string[];
}
declare const window: Window & {
  __ENGINE__?: Hello;
  __MAIN__?: Hello;
  sslink: SslinkApi;
  /** La app de Android (MainActivity.kt). */ sslinkAndroid?: { leave(): void; open(url: string): void };
};
// En Electron siempre está. En Android depende del WebView instalado: los anteriores al 116 no lo tienen, y la ventana saldría vacía.
(AbortSignal as { any?: typeof AbortSignal.any }).any ??= (signals) => {
  const joined = new AbortController();
  for (const s of signals) {
    if (s.aborted) joined.abort(s.reason);
    else s.addEventListener('abort', () => joined.abort(s.reason), { once: true, signal: joined.signal });
  }
  return joined.signal;
};

const address = ({ port, token }: Hello) => `ws://127.0.0.1:${port}/${token}`;

/** Une la ventana con un motor: le llega el puerto como en Electron. */
async function connect(hello: Hello, asked = ''): Promise<void> {
  const url = address(hello) + asked;
  const { port1, port2 } = new MessageChannel();
  if (hello.worker) {
    const thread = new Worker('pipe-worker.js');
    thread.postMessage(url, [port1]);
    const failure = await new Promise((r) => (thread.onmessage = (e) => r(e.data)));
    if (failure) throw new Error(String(failure));
  } else await pipe(url, port1);
  window.postMessage('engine-port', '*', [port2]);
}

interface Question {
  id: number;
  message: string;
  detail?: string;
  buttons: string[];
  cancelId: number;
  defaultId: number;
}
/** Una pregunta del proceso principal: allí las del sistema no dejan poner tantos botones. */
function ask({ id, message, detail, buttons, cancelId, defaultId }: Question): Promise<[number, number]> {
  const box = document.createElement('dialog');
  box.style.cssText =
    'max-width: 30rem; padding: 1.25rem; border: 1px solid var(--line, #444); border-radius: 12px; background: var(--panel, #1d2026); color: inherit; font: inherit;';
  const put = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text });
  box.append(put('p', message), ...(detail ? [put('p', detail)] : []));
  const list = document.createElement('div');
  list.style.cssText = 'display: grid; gap: .5rem; margin-top: 1rem;';
  box.append(list);
  document.body.append(box);
  return new Promise((ok) => {
    const close = (i: number) => (box.remove(), ok([id, i]));
    buttons.forEach((text, i) => {
      const button = put('button', text) as HTMLButtonElement;
      button.autofocus = i === defaultId;
      button.onclick = () => close(i);
      list.append(button);
    });
    box.addEventListener('cancel', (e) => (e.preventDefault(), close(cancelId)));
    box.addEventListener('keydown', (e) => e.stopPropagation()); // las teclas del juego, no
    box.showModal();
  });
}

async function app(hello: Hello): Promise<void> {
  const socket = await link(address(hello), (data) => said(data));
  const send = (channel: string, ...args: unknown[]) => socket.send(encode({ channel, args }));
  const waiting = new Map<number, { ok(value: unknown): void; fail(err: Error): void }>();
  let last = 0;
  const invoke = <T>(channel: string, ...args: unknown[]) =>
    new Promise<T>((ok, fail) => {
      waiting.set(++last, { ok: ok as (value: unknown) => void, fail });
      socket.send(encode({ id: last, channel, args }));
    });
  /** Lo que llega antes de que la ventana lo escuche la espera. */
  const early = new Map<string, unknown[]>();
  const heard = new Map<string, (arg: never) => void>();
  const on = (event: string) => (cb: (arg: never) => void) => {
    heard.set(event, cb);
    const missed = early.get(event);
    if (missed) setTimeout(() => cb(missed[0] as never), 0);
    early.delete(event);
  };
  on('engine-port')((next: Hello) => void connect(next).catch(console.error));
  on('ask')((question: Question) => void ask(question).then((answer) => send('answer', ...answer)));
  function said(data: ArrayBuffer): void {
    const m = decode(data) as { id: number; value?: unknown; error?: string } | { event: string; args: unknown[] };
    if ('event' in m) {
      const cb = heard.get(m.event);
      if (cb) cb(m.args[0] as never);
      else early.set(m.event, m.args);
      return;
    }
    const mine = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error === undefined) mine?.ok(m.value);
    else mine?.fail(new Error(m.error));
  }
  send('hello', navigator.languages);
  window.sslink = {
    library: {
      cover: (id) => invoke('cover', id),
      catalog: () => invoke('catalog'),
      preview: () => invoke('preview-rom'),
      accept: (id) => invoke('accept-rom', id),
      remove: (id) => invoke('remove-rom', id),
      path: (id) => invoke('library-path', id),
    },
    language: await invoke<LanguageState>('language'),
    setLanguage: (choice: Locale | null) => invoke('set-language', choice),
    // En Android la lista de juegos es otra pantalla, y cada juego, un proceso.
    changeGame: async () => (window.sslinkAndroid ? window.sslinkAndroid.leave() : invoke('change-game')),
    loadRom: (path, resolution) => invoke('load-rom', path, resolution),
    onEngineCrashed: on('engine-crashed'),
    onAutoload: on('autoload'),
    appInfo: () => invoke('app-info'),
    onUpdateReady: on('update-ready'),
    openUpdateNews: () => invoke('update-news'),
    openDiscord: () => invoke('open-discord'),
    restartToUpdate: () => invoke('update-restart'),
    reportFailure: (failure) => send('failure', failure),
    // En Android la partida se pone y se saca en la lista de juegos (GamesActivity.kt): aquí no se elige ningún archivo.
    saveFile: window.sslinkAndroid ? { store: inTheList, pick: inTheList } : { store: (data) => invoke('store-save', data), pick: () => invoke('pick-save') },
  };
}

const inTheList = (): Promise<never> => Promise.reject(new Error('En el móvil, la partida se pone y se saca en la lista de juegos'));

/** Al medir: el único juego que hay, para poder volver a él desde la portada. */
function alone(engine: Hello): void {
  const nothing = async () => {};
  const dev = windowOptions(engine.args ?? []);
  const only: RomRow = { id: 'prototipo', path: 'prototipo', name: 'Prototipo', game: 'prototipo', savedAt: null, missing: false, verified: true };
  window.sslink = {
    library: {
      cover: async () => null,
      catalog: async () => ({ games: [], entries: [only] }),
      preview: async () => null,
      accept: async () => null,
      remove: nothing,
      path: async (id) => id,
    },
    language: { choice: 'es', locale: 'es' },
    setLanguage: async () => window.sslink.language,
    changeGame: async () => location.reload(),
    loadRom: (_path, resolution) => connect(engine, `?resolution=${dev.resolution ?? resolution}`).then(() => 'prototipo'),
    onEngineCrashed() {},
    onAutoload: (cb) => void setTimeout(() => cb('prototipo'), 0),
    appInfo: async () => ({ version: 'prototipo-tauri', roomsUrl: dev.roomsUrl, joinRoom: dev.joinRoom, speed: dev.speed }),
    onUpdateReady() {},
    openUpdateNews: nothing,
    openDiscord: nothing,
    restartToUpdate: nothing,
    reportFailure: (f) => console.error(f),
    saveFile: { store: async () => false, pick: async () => null },
  };
}

// La ventana lee `sslink` nada más empezar (el idioma): se carga cuando ya está (build.mjs le quita su sitio en la página).
void (async () => {
  if (window.__ENGINE__) alone(window.__ENGINE__);
  else await app(window.__MAIN__ ?? ((await (await fetch('principal', { method: 'POST' })).json()) as Hello)); // en un navegador, interfaz.mjs
  for (const src of [...(window.__ENGINE__ ? ['measure.js'] : []), 'renderer.js']) {
    await new Promise((ok) => document.body.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: ok })));
  }
})();
