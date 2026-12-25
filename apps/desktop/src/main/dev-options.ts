// Opciones de desarrollo para las pruebas, con una copia de la app o con dos a la vez (tools/coop). La versión publicada las ignora.
import { RESOLUTIONS, SPEEDS } from '../engine/protocol';
import { option } from './startup';

/** La sala en la que entrar al abrir. Que el código y el nombre valgan lo comprueba la sala, que es quien sabe explicarlo. */
export interface JoinRoom {
  code: string;
  name: string;
}
export type Side = 'left' | 'right';

export interface DevOptions {
  /** `--room=<código>:<nombre>` */
  room: JoinRoom | null;
  /** `--side=left|right`: la mitad de la pantalla que ocupa la ventana. */
  side: Side | null;
  /** `--muted`: sin sonido, para no oír las dos copias a la vez. */
  muted: boolean;
  /** `--speed=5`: la velocidad del juego en esta sesión, sin guardarla en los ajustes. Null si falta o no es de `SPEEDS`. */
  speed: number | null;
  /** `--resolution=2`: la del dibujado en esta sesión, por encima de la de los ajustes. Null si falta o no es de `RESOLUTIONS`. */
  resolution: number | null;
}

export function devOptions(argv: readonly string[], { release }: { release: boolean }): DevOptions {
  if (release) return { room: null, side: null, muted: false, speed: null, resolution: null };
  const [code, ...name] = option(argv, 'room')?.split(':') ?? [];
  const side = option(argv, 'side');
  const speed = Number(option(argv, 'speed'));
  const resolution = Number(option(argv, 'resolution'));
  return {
    room: code === undefined ? null : { code, name: name.join(':') },
    side: side === 'left' || side === 'right' ? side : null,
    muted: argv.includes('--muted'),
    speed: SPEEDS.includes(speed) ? speed : null,
    resolution: RESOLUTIONS.includes(resolution) ? resolution : null,
  };
}

const PRESS_MS = 120;
/** Dos refrescos de una pantalla de 60 Hz: con menos, el juego podría no llegar a ver la tecla. */
const MIN_PRESS_MS = 34;

/** Cuánto dura cada tecla de `--press`: menos si el juego va acelerado, para que un toque no sean varios pasos. */
export const pressMs = (speed: number | null) => Math.max(MIN_PRESS_MS, Math.round(PRESS_MS / Math.max(1, speed ?? 1)));

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Media pantalla: una ventana tapada por la otra no se refresca, y su juego iría a tirones. */
export function half(area: Area, side: Side): Area {
  const width = Math.floor(area.width / 2);
  return { ...area, width, x: side === 'left' ? area.x : area.x + width };
}
