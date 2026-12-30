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
  const write = (secondsWest: number, summer: number) => {
    koffi.encode(timezone, 'long', secondsWest);
    koffi.encode(daylight, 'int', summer);
  };
  /** La del PC, leída antes de cambiarla. Pedirle que la vuelva a calcular (`_tzset`) no sirve si la variable `TZ` está definida. */
  let original: [number, number] | null = null;
  return {
    set(secondsWest) {
      original ??= [koffi.decode(timezone, 'long'), koffi.decode(daylight, 'int')];
      write(secondsWest, 0);
    },
    restore() {
      if (original) write(...original);
    },
  };
}

/**
 * La que lleva el propio núcleo, compilado para macOS (ADR 0081): allí todo el proceso comparte la biblioteca de C, y
 * cambiarle la zona movería también la hora de la app.
 */
export function zoneOfItsOwn(set: (fixed: boolean, secondsWest: number) => void): ZoneOfTheCore {
  return { set: (secondsWest) => set(true, secondsWest), restore: () => set(false, 0) };
}

/** La hora de la consola, a partir de la del PC (ADR 0026). Cada núcleo la recibe a su manera. */
export interface ConsoleClock {
  /** De 0 a 23, o null para seguir al PC. Se aplica en el siguiente `update`. */
  setHour(hour: number | null): void;
  /** La hora que tiene ahora la consola: la elegida, o la del PC. */
  currentHour(): number;
  /** Antes de cada fotograma, con el juego cargado. */
  update(): void;
  /** El núcleo se descarga: todo queda como estaba. */
  release(): void;
}

/** Deja fija la hora que lee el núcleo, con la fecha, los minutos y los segundos del PC. */
export class CoreClock implements ConsoleClock {
  private hour: number | null = null;
  /** Lo último que se le ha puesto al núcleo; null: la zona del PC. */
  private applied: number | null = null;

  constructor(
    private readonly zone: ZoneOfTheCore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  setHour(hour: number | null): void {
    this.hour = hour;
  }

  currentHour(): number {
    return this.hour ?? this.now().getHours();
  }

  /**
   * Antes de cada fotograma: cada vez que el PC cambia de hora, el desfase es otro. Nunca antes de cargar el juego: la
   * biblioteca lee la zona del PC la primera vez que se le pide la hora. Antes no se sabe cuál es, y borraría la puesta.
   */
  update(): void {
    const west = this.hour === null ? null : secondsWest(this.now(), this.hour);
    if (west === this.applied) return;
    if (west === null) this.zone.restore();
    else this.zone.set(west);
    this.applied = west;
  }

  release(): void {
    if (this.applied !== null) this.zone.restore();
    this.applied = null;
  }
}

/** La zona en la que ahora mismo es la hora `hour`, en la fecha del PC. */
function secondsWest(now: Date, hour: number): number {
  return now.getTimezoneOffset() * 60 - (hour - now.getHours()) * 3600;
}

/** El reloj de Azahar cuenta desde aquí, en hora local. */
const YEAR_2000 = Date.UTC(2000, 0, 1);

/**
 * El de Azahar (ADR 0073), que se pone directamente. En cada fotograma, porque entre uno y otro corre con el juego:
 * acelerado se adelantaría, y un estado de guardado no lo lleva.
 */
export class AzaharClock implements ConsoleClock {
  private hour: number | null = null;

  constructor(
    /** Milisegundos desde el año 2000, en hora local. */
    private readonly set: (milliseconds: number) => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  setHour(hour: number | null): void {
    this.hour = hour;
  }

  currentHour(): number {
    return this.hour ?? this.now().getHours();
  }

  update(): void {
    const n = this.now();
    this.set(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), this.hour ?? n.getHours(), n.getMinutes(), n.getSeconds(), n.getMilliseconds()) - YEAR_2000);
  }

  release(): void {}
}
