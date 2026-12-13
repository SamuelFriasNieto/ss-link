// Opciones de desarrollo para probar con dos copias de la app a la vez (tools/coop). La versión publicada las ignora.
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
}

export function devOptions(argv: readonly string[], { release }: { release: boolean }): DevOptions {
  if (release) return { room: null, side: null, muted: false };
  const [code, ...name] = option(argv, 'room')?.split(':') ?? [];
  const side = option(argv, 'side');
  return {
    room: code === undefined ? null : { code, name: name.join(':') },
    side: side === 'left' || side === 'right' ? side : null,
    muted: argv.includes('--muted'),
  };
}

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
