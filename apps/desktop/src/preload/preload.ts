// Preload de la ventana (aislada, sin Node): solo expone lo mínimo y reenvía el canal del motor.
import type { Locale } from '@ss-link/core';
import { contextBridge, ipcRenderer } from 'electron';
import type { Failure } from '../failure';
import type { LanguageState } from '../locale';

export interface RomRow {
  id: string;
  path: string;
  name: string;
  game: string | null;
  code?: string;
  missing: boolean;
  verified?: boolean;
  /** Cuándo se guardó su partida por última vez; null si no hay. */
  savedAt: number | null;
}

export interface LibraryApi {
  cover(id: string): Promise<Uint8Array | null>;
  catalog(): Promise<{ games: { id: string; name: string; system: string }[]; entries: RomRow[] }>;
  preview(): Promise<{ game: string | null; verified: boolean; name: string } | null>;
  accept(locate?: string): Promise<string | null>;
  remove(id: string): Promise<void>;
  path(id: string): Promise<string>;
}

export interface SslinkApi {
  library: LibraryApi;
  /** El idioma al abrir la ventana (ADR 0075). */
  language: LanguageState;
  /** Elige el idioma (null: como el sistema), y lo recuerda. */
  setLanguage(choice: Locale | null): Promise<LanguageState>;
  changeGame(): Promise<void>;
  /** Abre el juego a esa resolución (una de `RESOLUTIONS`). Devuelve su id en la biblioteca. */
  loadRom(path: string, resolution: number): Promise<string>;
  onEngineCrashed(cb: (code: number) => void): void;
  onAutoload(cb: (path: string) => void): void;
  /** Versión de la app, servidor de salas (null si no hay ninguno configurado) y, solo en desarrollo, sala en la que entrar al abrir (`--room`) y velocidad de la sesión (`--speed`). */
  appInfo(): Promise<{ version: string; roomsUrl: string | null; joinRoom: { code: string; name: string } | null; speed: number | null }>;
  /** Hay una versión nueva descargada, lista para usarse. */
  onUpdateReady(cb: (version: string) => void): void;
  /** Abre en el navegador la página de la versión lista (la dirección la pone el proceso principal). */
  openUpdateNews(): Promise<void>;
  /** Abre en el navegador la invitación al Discord, donde se cuentan los fallos. */
  openDiscord(): Promise<void>;
  /** Guarda la partida, cierra y abre la versión nueva. Con un juego abierto, antes pregunta. */
  restartToUpdate(): Promise<void>;
  /** Un error de la ventana, para las estadísticas (ADR 0079). */
  reportFailure(failure: Failure): void;
}

const api: SslinkApi = {
  library: {
    cover: (id) => ipcRenderer.invoke('cover', id),
    catalog: () => ipcRenderer.invoke('catalog'),
    preview: () => ipcRenderer.invoke('preview-rom'),
    accept: (id) => ipcRenderer.invoke('accept-rom', id),
    remove: (id) => ipcRenderer.invoke('remove-rom', id),
    path: (id) => ipcRenderer.invoke('library-path', id),
  },
  language: ipcRenderer.sendSync('language'),
  setLanguage: (choice) => ipcRenderer.invoke('set-language', choice),
  changeGame: () => ipcRenderer.invoke('change-game'),
  loadRom: (path, resolution) => ipcRenderer.invoke('load-rom', path, resolution),
  onEngineCrashed: (cb) => void ipcRenderer.on('engine-crashed', (_e, code: number) => cb(code)),
  onAutoload: (cb) => void ipcRenderer.on('autoload', (_e, path: string) => cb(path)),
  appInfo: () => ipcRenderer.invoke('app-info'),
  onUpdateReady: (cb) => void ipcRenderer.on('update-ready', (_e, version: string) => cb(version)),
  openUpdateNews: () => ipcRenderer.invoke('update-news'),
  openDiscord: () => ipcRenderer.invoke('open-discord'),
  restartToUpdate: () => ipcRenderer.invoke('update-restart'),
  reportFailure: (failure) => ipcRenderer.send('failure', failure),
};

contextBridge.exposeInMainWorld('sslink', api);

// El menú de macOS se queda con el teclado, y la ventana no se entera de las teclas que se levantan: es como perder el foco.
ipcRenderer.on('menu-open', () => window.dispatchEvent(new Event('blur')));

// El MessagePort del motor no cruza contextBridge: se pasa a la página con window.postMessage.
ipcRenderer.on('engine-port', (e) => window.postMessage('engine-port', '*', e.ports));
