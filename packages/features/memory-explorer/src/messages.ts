import type { Filter, Width } from './logic/scanner';

export type { Filter, Width };

export interface Candidate {
  addr: number;
  value: number;
  previous: number;
}

/** Órdenes de la interfaz a la lógica (que corre en el motor, donde está la memoria). */
export type ExplorerCmd = { t: 'start'; width: Width } | { t: 'apply'; filter: Filter } | { t: 'pointers'; target: number };

/** Respuestas de la lógica a la interfaz. */
export type ExplorerMsg =
  | { t: 'count'; count: number; candidates: Candidate[] }
  | { t: 'pointers'; target: number; found: { addr: number; offset: number }[] }
  | { t: 'error'; message: string };
