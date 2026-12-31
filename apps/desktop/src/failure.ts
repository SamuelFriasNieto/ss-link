// Un error de cualquiera de los tres procesos (ventana, motor y principal), en la forma en que viaja hasta el principal,
// que es quien lo envía (ADR 0079). Sin nada de Node ni del navegador: lo usan los tres.

export interface Failure {
  /** Qué se estaba haciendo, si se sabe: lo que acompaña al error en el `console.error`. */
  context: string;
  type: string;
  message: string;
  stack: string;
}

/** Lo que va mal sin que haya un error en el código. */
export type Problem =
  | 'unsupported_rom'
  | 'unreadable_rom'
  | 'unverified_version'
  | 'feature_unavailable'
  | 'save_stuck'
  | 'save_not_repaired'
  | 'save_rejected'
  | 'state_rejected';

const text = (value: unknown): string => {
  try {
    return String(value);
  } catch {
    return '(sin texto)';
  }
};

/** El error que empezó todo: los de fuera suelen llevar un texto para el jugador, que cambia con el idioma. */
function root(err: Error): Error {
  let e = err;
  for (let i = 0; i < 5 && e.cause instanceof Error; i++) e = e.cause;
  return e;
}

/** De lo que se le pasa a `console.error`. */
export function toFailure(args: readonly unknown[]): Failure {
  const found = args.find((a) => a instanceof Error);
  if (!found) return { context: '', type: 'Error', message: args.map(text).join(' '), stack: '' };
  const err = root(found);
  const { code } = err as { code?: unknown };
  return {
    context: args.filter((a) => typeof a === 'string').join(' '),
    type: typeof code === 'string' ? code : err.name,
    message: text(err.message),
    stack: err.stack ?? '',
  };
}

/**
 * Un proceso que se ha caído: no deja un error, solo un código. Va en hexadecimal, como lo da Windows (0xC0000005: acceso a
 * memoria inválido), y en el tipo, para que cada uno sea un error distinto.
 */
export const crash = (name: string, code: number, reason = ''): Failure => ({
  context: '',
  type: `${name} 0x${(code >>> 0).toString(16).toUpperCase()}`,
  message: reason,
  stack: '',
});

const LIMIT = 20_000;

/** Lo que manda la ventana no es de fiar del todo: se comprueba. */
export function isFailure(value: unknown): value is Failure {
  if (typeof value !== 'object' || value === null) return false;
  const f = value as Record<string, unknown>;
  return ['context', 'type', 'message', 'stack'].every((k) => typeof f[k] === 'string' && f[k].length <= LIMIT);
}

/**
 * Todo `console.error` del proceso avisa además a `report`. Así llegan también los errores que un paquete atrapa y escribe
 * sin saber nada de estadísticas. `report` no puede usar `console.error`.
 */
export function watchConsole(target: { error(...args: unknown[]): void }, report: (f: Failure) => void): void {
  const write = target.error.bind(target);
  target.error = (...args) => {
    write(...args);
    try {
      report(toFailure(args));
    } catch {
      // avisar nunca estorba
    }
  };
}
