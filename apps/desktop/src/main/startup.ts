// El arranque del proceso principal, en orden (ADR 0016). No usa Electron: se lo pasa main.ts.
import { join } from 'node:path';
import type { ShortcutAction } from './shortcuts';

const SQUIRREL = ['install', 'updated', 'obsolete', 'uninstall'] as const;
export type SquirrelEvent = (typeof SQUIRREL)[number];

/** El aviso con el que Squirrel (el instalador) arranca la app para que se prepare y salga; null en una apertura normal. */
export function squirrelEvent(argv: readonly string[]): SquirrelEvent | null {
  return SQUIRREL.find((e) => argv[1] === `--squirrel-${e}`) ?? null;
}

/** El valor de `--nombre=valor`. */
export const option = (argv: readonly string[], name: string): string | undefined =>
  argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

export interface StartupDeps {
  argv: readonly string[];
  /** Crea, pone al día o quita los accesos directos. */
  shortcuts(action: ShortcutAction): Promise<void>;
  setDataDir(dir: string): void;
  /** Pide ser la única copia con esta carpeta de datos; false si ya hay otra. */
  lock(): boolean;
  onSecondInstance(cb: () => void): void;
  quit(): void;
  open(): void;
  /** Trae al frente la ventana ya abierta. */
  focus(): void;
}

export async function startApp(d: StartupDeps): Promise<void> {
  // Antes que nada: al actualizar, Squirrel lanza la versión nueva con la vieja aún abierta. Si pidiera el bloqueo, no
  // lo tendría y saldría sin hacer su trabajo.
  const event = squirrelEvent(d.argv);
  if (event) {
    try {
      if (event !== 'obsolete') await d.shortcuts(event === 'install' ? 'create' : event === 'updated' ? 'refresh' : 'remove');
    } catch (err) {
      console.error('No se pudieron cambiar los accesos directos:', err); // y se sale igual: Squirrel espera a que termine
    }
    d.quit();
    return;
  }

  const dataDir = option(d.argv, 'data-dir');
  if (dataDir) d.setDataDir(dataDir); // antes del bloqueo, que es de cada carpeta de datos

  // Dos copias con la misma carpeta de datos escribirían en la misma partida.
  if (!d.lock()) {
    d.quit();
    return;
  }
  d.onSecondInstance(d.focus);
  d.open();
}

/** Dónde está el núcleo: en los recursos de la app instalada o, en desarrollo, en cores/ (raíz del repositorio). */
export function corePath(at: { packaged: boolean; resources: string; appPath: string }): string {
  return join(at.packaged ? at.resources : join(at.appPath, '..', '..'), 'cores', 'melondsds_libretro.dll');
}
