// El mosaico de la consola: con él pasa de una escena a otra. Aquí, solo de qué tamaño son los bloques; pintarlos es de window.ts.
import type { Scene } from './scenes';

/** Lo que dura el cambio de un capítulo a otro, en milisegundos: la mitad deshace la escena de antes y la otra rehace la nueva. */
export const CHANGE = 460;
const LARGEST = 16;

/** El bloque (en píxeles de la consola) que tapa los cortes de un clip que pasa por varios sitios. 1: se ve entero. */
export function mosaicAt(scene: Scene, time: number): number {
  if (!scene.cuts) return 1;
  const near = Math.min(...scene.cuts.map((cut) => Math.abs(time - cut)));
  return near < 0.16 ? 1 + (1 - near / 0.16) * 13 : 1;
}

/** Cómo va el cambio de escena a los `elapsed` milisegundos: si aún toca la de antes y con qué bloque. null: ya ha terminado. */
export function transition(elapsed: number): { old: boolean; block: number } | null {
  const done = elapsed / CHANGE;
  if (done >= 1) return null;
  const old = done < 0.5;
  return { old, block: 1 + (old ? done : 1 - done) * 2 * (LARGEST - 1) };
}
