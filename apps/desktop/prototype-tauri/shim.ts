// PROTOTIPO (#544). Hace de preload: da a la ventana su `window.sslink` y su MessagePort, sin cambiar su código.
import type { RomRow, SslinkApi } from '../src/preload/preload';
import { windowOptions } from './options';
import { pipe } from './pipe';

interface Hello {
  port: number;
  token: string;
  worker: boolean;
  /** Con lo que se ha abierto la app. */
  args?: string[];
}
declare const window: Window & { __ENGINE__?: Hello; sslink: SslinkApi };

const nothing = async () => {};
const dev = windowOptions(window.__ENGINE__?.args ?? []);
/** En un navegador (interfaz.mjs) cada partida pide su motor al abrirla: si se pidiera con la página, una precarga del navegador pararía el que se está usando. */
const engine = async (): Promise<Hello> => {
  if (window.__ENGINE__) return window.__ENGINE__;
  const answer = await fetch('motor', { method: 'POST' });
  if (!answer.ok) throw new Error(await answer.text());
  return (await answer.json()) as Hello;
};
/** El único juego que hay, para poder volver a él desde la portada. */
const ONLY: RomRow = { id: 'prototipo', path: 'prototipo', name: 'Prototipo', game: 'prototipo', savedAt: null, missing: false, verified: true };
window.sslink = {
  library: {
    cover: async () => null,
    catalog: async () =>
      window.__ENGINE__ ? { games: [], entries: [] } : { games: [{ id: ONLY.game!, name: 'Prototipo', system: 'prototipo' }], entries: [ONLY] },
    preview: async () => null,
    accept: async () => null,
    remove: nothing,
    path: async (id) => id,
  },
  language: { choice: 'es', locale: 'es' } as unknown as SslinkApi['language'],
  setLanguage: async () => window.sslink.language,
  changeGame: async () => {
    sessionStorage.setItem('portada', '1'); // como en la app, la ventana se vuelve a cargar, y esta vez se queda en la portada
    location.reload();
  },
  loadRom: async (_path, resolution) => {
    const { port, token, worker } = await engine();
    const url = `ws://127.0.0.1:${port}/${token}?resolution=${dev.resolution ?? resolution}`;
    const { port1, port2 } = new MessageChannel();
    if (worker) {
      const thread = new Worker('pipe-worker.js');
      thread.postMessage(url, [port1]);
      const failure = await new Promise((r) => (thread.onmessage = (e) => r(e.data)));
      if (failure) throw new Error(String(failure));
    } else await pipe(url, port1);
    window.postMessage('engine-port', '*', [port2]);
    return 'prototipo';
  },
  onEngineCrashed() {},
  onAutoload: (cb) => {
    if (!sessionStorage.getItem('portada')) setTimeout(() => cb('prototipo'), 0);
    sessionStorage.removeItem('portada');
  },
  appInfo: async () => ({ version: 'prototipo-tauri', roomsUrl: dev.roomsUrl, joinRoom: dev.joinRoom, speed: dev.speed }),
  onUpdateReady() {},
  openUpdateNews: nothing,
  openDiscord: nothing,
  restartToUpdate: nothing,
  reportFailure: (f) => console.error(f),
};
