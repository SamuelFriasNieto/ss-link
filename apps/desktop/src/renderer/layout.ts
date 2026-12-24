// Qué se ve y dónde (Ajustes → Disposición): los paneles de la columna, en su orden, lo que llevan «Dónde estás» y la sala, y los controles de la barra.
import { COLUMN } from './features';

export const PANEL_NAMES: Record<string, string> = {
  here: 'Dónde estás',
  room: 'Sala',
  'status-panel': 'Tu equipo',
  chat: 'Chat',
  'encounter-panel': 'Rival en combate',
  'wild-panel': 'Salvajes',
  'item-panel': 'Objetos',
  repel: 'Repelente',
};

/** Lo que se puede quitar de la sala. */
export const ROOM_PARTS = ['status-panel', 'chat'] as const;

/** Los controles que se pueden quitar de la barra, en su orden. El juego y Ajustes están siempre. */
export const TOOLS = [
  { id: 'states', label: 'Estados' },
  { id: 'speed', label: 'Velocidad' },
  { id: 'sound', label: 'Sonido' },
  { id: 'time', label: 'Hora' },
  { id: 'fullscreen', label: 'Pantalla completa' },
  { id: 'screens', label: 'Pantallas' },
  { id: 'column', label: 'Columna' },
] as const;
export type ToolId = (typeof TOOLS)[number]['id'];

/**
 * El orden de la columna según lo guardado, siempre con todos los paneles: lo que ya no existe se olvida, y un panel que
 * no estaba cuando se guardó entra detrás del que lleva delante de fábrica.
 */
export function panelOrder(saved: readonly string[]): string[] {
  const order = [...new Set(saved)].filter((id) => COLUMN.includes(id));
  COLUMN.forEach((id, i) => {
    if (!order.includes(id)) order.splice(i === 0 ? 0 : order.indexOf(COLUMN[i - 1]) + 1, 0, id);
  });
  return order;
}

/** El mismo orden con `id` en el sitio `to`, o en el extremo si se sale. */
export function movePanel(order: readonly string[], id: string, to: number): string[] {
  const rest = order.filter((p) => p !== id);
  rest.splice(Math.max(0, to), 0, id);
  return rest;
}
