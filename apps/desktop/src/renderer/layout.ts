// Qué se ve en la columna (Ajustes → Aspecto): los paneles, y lo que llevan dentro «Dónde estás» y la sala. El orden es fijo.
import { IN_HERE } from './features';

/** Cada panel de la columna y lo que se le puede quitar. */
export const PARTS: Readonly<Record<string, readonly string[]>> = {
  here: Object.keys(IN_HERE),
  room: ['status-panel', 'chat'],
};
