import koffi from 'koffi';

/** Con el reloj sincronizado, melonDS DS pone en la consola, en cada fotograma, la hora local del PC (ADR 0026). */
export const SYNCED_CLOCK = { melonds_start_time_mode: 'sync' } as const;

/** La zona horaria con la que el núcleo calcula la hora local. */
export interface ZoneOfTheCore {
  /** Segundos que hay que restar a la hora universal, sin horario de verano. */
  set(secondsWest: number): void;
  /** Vuelve a la del PC. */
  restore(): void;
}

/**
 * La de `msvcrt.dll`, la biblioteca de C que usa el núcleo para saber la hora. Node y Electron llevan la suya aparte: la
 * hora del resto de la app no cambia. No se usa la variable de entorno `TZ` porque esa sí es de todo el proceso.
 */
export function msvcrtZone(): ZoneOfTheCore {
  const lib = koffi.load('msvcrt.dll');
  const timezone = lib.symbol('_timezone');
  const daylight = lib.symbol('_daylight');
  const tzset = lib.func('void _tzset()');
  return {
    set(secondsWest) {
      koffi.encode(timezone, 'long', secondsWest);
      koffi.encode(daylight, 'int', 0);
    },
    restore: () => void tzset(),
  };
}

/** Deja fija la hora que lee el núcleo, con la fecha, los minutos y los segundos del PC. */
export class CoreClock {
  private hour: number | null = null;
  /** Lo último que se le ha puesto al núcleo; null: la zona del PC. */
  private applied: number | null = null;

  constructor(
    private readonly zone: ZoneOfTheCore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** De 0 a 23, o null para seguir al PC. Se aplica en el siguiente `update`. */
  setHour(hour: number | null): void {
    this.hour = hour;
  }

  /**
   * Antes de cada fotograma: cada vez que el PC cambia de hora, el desfase es otro. Nunca antes de cargar el juego: la
   * biblioteca lee la zona del PC la primera vez que se le pide la hora, y borraría la puesta.
   */
  update(): void {
    const west = this.hour === null ? null : secondsWest(this.now(), this.hour);
    if (west === this.applied) return;
    if (west === null) this.zone.restore();
    else this.zone.set(west);
    this.applied = west;
  }

  /** El núcleo se descarga: todo queda como estaba. */
  release(): void {
    if (this.applied !== null) this.zone.restore();
    this.applied = null;
  }
}

/** La zona en la que ahora mismo es la hora `hour`, en la fecha del PC. */
function secondsWest(now: Date, hour: number): number {
  return now.getTimezoneOffset() * 60 - (hour - now.getHours()) * 3600;
}
