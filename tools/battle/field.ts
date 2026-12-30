// Quién está en el campo de verdad en un combate, sacado de lo que pasa y no de un byte de la memoria: el Pokémon del rival
// que pierde PS es el que está en el campo. Con eso se comprueba lo que lee el motor (`BattleSide.active`) y se busca en el
// contexto del combate el byte que lo sigue. No sabe nada de ningún juego: vale para integrar otro de la 4.ª generación
// (docs/herramientas.md, «Cómo encontrar direcciones»). Un entrenador que saca en orden no basta: el byte equivocado también acierta (#128).
import { scan } from '../scan/scan';

/** Una lectura del combate: los PS del equipo del rival, lo que dice el motor que está en el campo y el contexto entero. */
export interface Reading {
  hp: number[];
  active: number[];
  context: Uint8Array | null;
}

/** Un Pokémon del rival en el campo: su hueco, y lo que se leyó la primera vez que recibió un golpe. */
export interface Turn {
  slot: number;
  active: number[];
  context: Uint8Array | null;
}

/** El hueco cuyos PS bajan de una lectura a la siguiente; null si no baja ninguno, bajan varios o el equipo cambia. */
export function hit(before: number[], after: number[]): number | null {
  if (before.length !== after.length) return null;
  const down = after.flatMap((hp, i) => (hp < before[i] ? [i] : []));
  const up = after.some((hp, i) => hp > before[i]);
  return down.length === 1 && !up ? down[0] : null;
}

/** Los Pokémon del rival en el orden en que salen al campo: un turno cada vez que recibe golpes uno distinto. */
export function turns(readings: Reading[]): Turn[] {
  const out: Turn[] = [];
  readings.forEach((r, i) => {
    const slot = i === 0 ? null : hit(readings[i - 1].hp, r.hp);
    if (slot !== null && slot !== out.at(-1)?.slot) out.push({ slot, active: r.active, context: r.context });
  });
  return out;
}

/** Los turnos en los que el motor no dice que está en el campo el que recibe los golpes. */
export const misread = (list: Turn[]): Turn[] => list.filter((t) => JSON.stringify(t.active) !== JSON.stringify([t.slot]));

/**
 * Los desplazamientos del contexto donde empieza un campo de un byte por combatiente que, en cada turno, vale el hueco que
 * recibe los golpes (`battler`: el combatiente del rival, 1 en un combate de uno contra uno). Hacen falta varios turnos
 * fuera de orden para que quede uno solo.
 */
export function slotOffsets(list: Turn[], battler: number): number[] {
  const dumps = list.map((t) => t.context);
  if (dumps.length === 0 || dumps.some((d) => d === null)) return [];
  const found = scan(dumps as Uint8Array[], { width: 8, steps: [], values: list.map((t) => t.slot) });
  return found.map((at) => at - battler).filter((at) => at >= 0);
}

/** El campo ya puede haber cambiado cuando aún se pregunta si queremos cambiar de Pokémon.
 * Tras cada baja damos margen al diálogo con B (`margin` pasos de unos 16 fotogramas) antes de atacar. */
export function battleButton(margin = 60) {
  let fallen = 0;
  let wait = 0;
  return (hp: number[]) => {
    const count = hp.filter((value) => value === 0).length;
    if (count > fallen) {
      fallen = count;
      wait = count < hp.length ? margin : 0;
    }
    if (!wait) return 'A';
    wait--;
    return 'B';
  };
}

/** El hueco activo puede quedar vacío mientras el juego pide un sustituto. */
export function replacement(hp: number[], active: number[]) {
  if (!hp.includes(0) || active.some((i) => hp[i] > 0)) return -1;
  return hp.findIndex((value) => value > 0);
}
