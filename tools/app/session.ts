// La app que queda abierta entre una orden y la siguiente: una por copia del repositorio, para que dos agentes en
// worktrees distintos no se pisen.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OpenOptions, PlayerName } from './actions';

/** Sin órdenes durante este tiempo, la app se cierra sola. */
export const IDLE_MS = 15 * 60_000;

export interface AppSession {
  /** El proceso que la vigila (serve.ts). */
  pid: number;
  players: { name: PlayerName; port: number; rom: string }[];
  shots: string;
}

export function sessionFiles(root: string) {
  const dir = join(tmpdir(), 'ss-link-app', createHash('sha1').update(root.toLowerCase()).digest('hex').slice(0, 10));
  return {
    dir,
    session: join(dir, 'session.json'),
    options: join(dir, 'options.json'),
    close: join(dir, 'cerrar'),
    log: join(dir, 'app.log'),
    dataDir: (p: PlayerName) => join(dir, p.toLowerCase()),
  };
}
export type SessionFiles = ReturnType<typeof sessionFiles>;
export type ServeOptions = Pick<OpenOptions, 'rom' | 'romB' | 'two' | 'speed'> & { shots: string };

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const written = (files: SessionFiles) => (existsSync(files.session) ? (JSON.parse(readFileSync(files.session, 'utf8')) as AppSession) : null);

/** La que está abierta, o null. */
export function openSession(files: SessionFiles): AppSession | null {
  const session = written(files);
  return session && alive(session.pid) ? session : null;
}

/** La que se quedó sin quien la vigile (alguien cerró su proceso): sus ventanas se cierran solas, pero quedan sus copias. */
export function lostSession(files: SessionFiles): AppSession | null {
  const session = written(files);
  return session && !alive(session.pid) ? session : null;
}

/** Apunta que se está usando. */
export function touchSession(files: SessionFiles): void {
  const now = new Date();
  if (existsSync(files.session)) utimesSync(files.session, now, now);
}

/** Lo de la ventana sigue en uso un momento después de cerrarla. Con `rmSync` no vale: en Node 24, en Windows, no lo reintenta. */
export const removeSession = (files: SessionFiles) => rm(files.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });

export const askClose = (files: SessionFiles) => writeFileSync(files.close, '');
