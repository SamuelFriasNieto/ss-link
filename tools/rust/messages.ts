// Lo que se dicen una herramienta que corre dentro del motor (program.ts) y su lanzador (launch.ts).
export interface Start {
  argv: string[];
  execPath: string;
  execArgv: string[];
  platform: string;
  /** Cuántos procesadores hay. */
  cpus: number;
  cwd: string;
  /** Si quien lo lanza lo ha hecho con `fork`: hay `process.send`. */
  ipc: boolean;
}
/** Las opciones de `spawn` y `fork` que usan las herramientas. */
export interface ChildOptions {
  stdio?: ('ignore' | 'pipe' | 'inherit' | 'ipc')[] | 'inherit';
  env?: Record<string, string | undefined>;
  cwd?: string;
  execArgv?: string[];
}
export type FromProgram =
  /** Ya ha leído su código. */
  | { t: 'started' }
  | { t: 'out' | 'err'; text: string }
  | { t: 'exit'; code: number }
  | { t: 'ipc'; m: unknown }
  | { t: 'ws-open'; id: number; url: string }
  | { t: 'ws-send'; id: number; data: string | Uint8Array }
  | { t: 'ws-close'; id: number }
  | { t: 'child'; id: number; kind: 'spawn' | 'fork'; file: string; args: string[]; options: ChildOptions }
  | { t: 'child-send'; id: number; m: unknown }
  | { t: 'child-kill'; id: number };
export type ToProgram =
  | { t: 'ipc'; m: unknown }
  | { t: 'ws'; id: number; e: 'open' | 'message' | 'close' | 'error'; data?: unknown; code?: number }
  | { t: 'child'; id: number; e: 'stdout' | 'stderr' | 'message' | 'error' | 'exit' | 'close'; data?: unknown };
