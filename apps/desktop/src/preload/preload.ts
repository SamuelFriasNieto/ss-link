// Preload de la ventana (aislada, sin Node): solo expone lo mínimo y reenvía el canal del motor.
import { contextBridge, ipcRenderer } from 'electron';

export interface SslinkApi {
  pickRom(): Promise<string | null>;
  lastRom(): Promise<string | null>;
  loadRom(path: string): Promise<void>;
  onEngineCrashed(cb: (code: number) => void): void;
  onAutoload(cb: (path: string) => void): void;
  /** Versión de la app, servidor de salas (null si no hay ninguno configurado) y sala en la que entrar al abrir (`--room`, solo en desarrollo). */
  appInfo(): Promise<{ version: string; roomsUrl: string | null; joinRoom: { code: string; name: string } | null }>;
  /** Hay una versión nueva descargada, lista para usarse. */
  onUpdateReady(cb: (version: string) => void): void;
  /** Abre en el navegador la página de la versión lista (la dirección la pone el proceso principal). */
  openUpdateNews(): Promise<void>;
  /** Guarda la partida, cierra y abre la versión nueva. Con un juego abierto, antes pregunta. */
  restartToUpdate(): Promise<void>;
}

const api: SslinkApi = {
  pickRom: () => ipcRenderer.invoke('pick-rom'),
  lastRom: () => ipcRenderer.invoke('last-rom'),
  loadRom: (path) => ipcRenderer.invoke('load-rom', path),
  onEngineCrashed: (cb) => void ipcRenderer.on('engine-crashed', (_e, code: number) => cb(code)),
  onAutoload: (cb) => void ipcRenderer.on('autoload', (_e, path: string) => cb(path)),
  appInfo: () => ipcRenderer.invoke('app-info'),
  onUpdateReady: (cb) => void ipcRenderer.on('update-ready', (_e, version: string) => cb(version)),
  openUpdateNews: () => ipcRenderer.invoke('update-news'),
  restartToUpdate: () => ipcRenderer.invoke('update-restart'),
};

contextBridge.exposeInMainWorld('sslink', api);

// El MessagePort del motor no cruza contextBridge: se pasa a la página con window.postMessage.
ipcRenderer.on('engine-port', (e) => window.postMessage('engine-port', '*', e.ports));
