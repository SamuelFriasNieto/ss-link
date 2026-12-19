// Cómo se llaman, para el jugador, las acciones, las teclas y los botones del mando.
import type { Action } from './controls';

export const ACTION_NAMES: Record<Action, string> = {
  a: 'A',
  b: 'B',
  x: 'X',
  y: 'Y',
  l: 'L',
  r: 'R',
  start: 'Start',
  select: 'Select',
  up: 'Arriba',
  down: 'Abajo',
  left: 'Izquierda',
  right: 'Derecha',
  slower: 'Frenar',
  faster: 'Acelerar',
  swap: 'Intercambiar pantallas',
  emote1: 'Emote: !',
  emote2: 'Emote: ?',
  emote3: 'Emote: corazón',
  emote4: 'Emote: sonrisa',
  emote5: 'Emote: no',
  emote6: 'Emote: sí',
  emote7: 'Emote: …',
  emote8: 'Emote: Zzz',
};

const KEYS: Record<string, string> = {
  ArrowUp: 'Flecha arriba',
  ArrowDown: 'Flecha abajo',
  ArrowLeft: 'Flecha izquierda',
  ArrowRight: 'Flecha derecha',
  Enter: 'Enter',
  NumpadEnter: 'Enter (num.)',
  Space: 'Espacio',
  Tab: 'Tab',
  Backspace: 'Retroceso',
  ShiftLeft: 'Mayús izda.',
  ShiftRight: 'Mayús dcha.',
  ControlLeft: 'Ctrl izda.',
  ControlRight: 'Ctrl dcha.',
  AltLeft: 'Alt',
  AltRight: 'Alt Gr',
  Comma: ',',
  Period: '.',
  Minus: '-',
  Slash: '/',
};

/** El nombre de una tecla (`KeyboardEvent.code`); si no se conoce, el propio código. */
export function keyLabel(code: string | null): string {
  if (code === null) return '—';
  if (KEYS[code]) return KEYS[code];
  const m = /^(?:Key|Digit)(.)$/.exec(code);
  if (m) return m[1];
  if (code.startsWith('Numpad')) return `${code.slice(6)} (num.)`;
  return code;
}

/** Los botones de la distribución estándar, por posición, con las letras de Xbox y PlayStation. */
const BUTTONS = [
  'Abajo (A / ✕)',
  'Derecha (B / ○)',
  'Izquierda (X / □)',
  'Arriba (Y / △)',
  'LB',
  'RB',
  'LT',
  'RT',
  'Back',
  'Start',
  'L3',
  'R3',
  'Cruceta ↑',
  'Cruceta ↓',
  'Cruceta ←',
  'Cruceta →',
  'Guía',
];

export function buttonLabel(index: number | null): string {
  if (index === null) return '—';
  return BUTTONS[index] ?? `Botón ${index}`;
}
