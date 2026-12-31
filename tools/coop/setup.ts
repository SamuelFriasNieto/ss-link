// Lo que prepara tools/coop antes de abrir las dos copias de la app: opciones, partidas y argumentos de cada una.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { SPEEDS } from '../../apps/desktop/src/engine/protocol';

/** La sala de las pruebas. Es fija porque el servidor es local, en un puerto libre y solo para esta sesión. */
const ROOM = 'PRUEBA';

export interface CoopOptions {
  rom?: string;
  /** La de la segunda copia, si juega a otro juego (salas mixtas). */
  romB?: string;
  savA?: string;
  savB?: string;
  /** La velocidad del juego en las dos copias; sin ella, la de los ajustes de cada una. */
  speed?: number;
  reset: boolean;
}

const PATHS = { '--rom': 'rom', '--rom-b': 'romB', '--sav-a': 'savA', '--sav-b': 'savB' } as const;

/** `from`: la carpeta desde la que se lanzó el comando, para las rutas relativas. */
export function parseArgs(argv: readonly string[], from: string): CoopOptions {
  const options: CoopOptions = { reset: false };
  for (const arg of argv) {
    if (arg === '--') continue; // lo deja pasar pnpm
    if (arg === '--reset') {
      options.reset = true;
      continue;
    }
    const [, name, value] = /^(--[a-z-]+)=(.+)$/.exec(arg) ?? [];
    if (name === '--speed' && SPEEDS.includes(Number(value))) {
      options.speed = Number(value);
      continue;
    }
    if (!name || !Object.hasOwn(PATHS, name)) throw new Error(`No entiendo «${arg}»`);
    options[PATHS[name as keyof typeof PATHS]] = resolve(from, value);
  }
  return options;
}

/** La última ROM que se abrió en la app de verdad, o null. */
export function lastRom(appData: string): string | null {
  try {
    const { lastRom } = JSON.parse(readFileSync(join(appData, 'config.json'), 'utf8')) as { lastRom?: unknown };
    return typeof lastRom === 'string' ? lastRom : null;
  } catch {
    return null;
  }
}

/** A qué juega cada copia: la segunda, a lo mismo que la primera si no se dice otra cosa. */
export function romOf(player: 'A' | 'B', options: CoopOptions, last: string | null): string | null {
  return (player === 'B' ? options.romB : undefined) ?? options.rom ?? last;
}

/** Dónde guarda la app la partida de una ROM. */
export const saveFile = (dataDir: string, rom: string) => join(dataDir, 'saves', `${basename(rom, extname(rom))}.sav`);

export interface PlayerSetup {
  /** La carpeta de datos de esta copia de la app. */
  dataDir: string;
  rom: string;
  /** La partida de la que parte. Solo se lee. */
  source: string;
  reset: boolean;
}

/** Si hay una copia de la app abierta con esa carpeta de datos: Chromium deja ahí una marca mientras corre. */
function inUse(dataDir: string): boolean {
  if (existsSync(join(dataDir, 'lockfile'))) return true; // el de Windows, que lo borra al cerrarse la app
  try {
    // En macOS es un enlace a «equipo-proceso», que no existe. Si la app se cae, se queda: hay que mirar si el proceso sigue.
    process.kill(Number(readlinkSync(join(dataDir, 'SingletonLock')).split('-').pop()), 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Deja lista la partida de un jugador. `copied`: copiada de `source`; `kept`: sigue con la de las pruebas anteriores;
 * `new`: no hay ninguna, y el juego empieza de cero.
 */
export function preparePlayer({ dataDir, rom, source, reset }: PlayerSetup): 'copied' | 'kept' | 'new' {
  if (inUse(dataDir)) throw new Error(`Ya hay una copia de la app abierta con ${dataDir}: ciérrala antes`);
  const target = saveFile(dataDir, rom);
  const exists = existsSync(target);
  if (exists && !reset) return 'kept';
  if (!existsSync(source) || resolve(source) === resolve(target)) return exists ? 'kept' : 'new';
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  rmSync(join(dataDir, 'duo'), { recursive: true, force: true }); // la pareja recordada era la de la partida anterior
  return 'copied';
}

export function instanceArgs(player: 'A' | 'B', at: { rom: string; roomsUrl: string; dataDir: string; speed?: number }): string[] {
  return [
    `--rom=${at.rom}`,
    `--rooms-url=${at.roomsUrl}`,
    `--data-dir=${at.dataDir}`,
    `--room=${ROOM}:Jugador ${player}`,
    ...(player === 'A' ? ['--side=left'] : ['--side=right', '--muted']),
    ...(at.speed === undefined ? [] : [`--speed=${at.speed}`]),
  ];
}
