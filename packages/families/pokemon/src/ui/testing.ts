// Para los tests de interfaz de quien use la familia. No es parte de la API de la app.
import type { StripSlot } from './strip-slot';
export { resetGameNamesForTests } from './useGameNames';
export { resetEvYieldsForTests } from './useEvYields';

/** Un sitio en la tira con la tarjeta abierta (o cerrada), que apunta lo que la interfaz dice que enseña y lo que abre. */
export function testSlot(open = true) {
  const shown: string[] = [];
  const opened: boolean[] = [];
  const slot: StripSlot = { card: open ? (content) => content : null, open: (on) => void opened.push(on), shows: (what) => void shown.push(what) };
  return { slot, shown, opened };
}
