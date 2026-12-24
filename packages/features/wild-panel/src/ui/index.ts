// La interfaz del panel (corre en la ventana).
export { WildPanel } from './WildPanel';

/** El sitio que dice un mensaje del canal (null: no se sabe), si habla de eso: para enseñarlo sin el juego (la portada). */
export function placeIn(m: unknown): string | null | undefined {
  if (typeof m !== 'object' || m === null) return undefined;
  if ('reason' in m) return null;
  return 'place' in m && typeof m.place === 'string' ? m.place : 'place' in m ? null : undefined;
}
