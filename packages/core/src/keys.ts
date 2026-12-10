/** Clave tipada de una capacidad o un puerto. El tipo solo existe para el compilador. */
export interface Key<T> {
  readonly id: string;
  /** Marca de tipo; nunca tiene valor. */
  readonly __type?: T;
}

export function defineKey<T>(id: string): Key<T> {
  return { id };
}

/** Algo que no está disponible, con un motivo legible para la interfaz. */
export interface Unavailable {
  unavailable: true;
  reason: string;
}

export function unavailable(reason: string): Unavailable {
  return { unavailable: true, reason };
}

export function isUnavailable(x: unknown): x is Unavailable {
  return typeof x === 'object' && x !== null && (x as Unavailable).unavailable === true;
}

/** Algo que se puede desactivar o soltar. */
export interface Disposable {
  dispose(): void;
}

export const noop: Disposable = { dispose: () => {} };
