// Atajos de la app: no son botones de la consola (esos están en input.ts).
import type { Disposable } from '@ss-link/core';
import { isTyping } from './input';

export type Shortcut = 'slower' | 'faster' | 'swap' | { t: 'state'; action: 'save' | 'load'; slot: number };

/** KeyboardEvent.code → atajo. Documentados en el README. */
const KEYS: Record<string, Shortcut> = { Comma: 'slower', Period: 'faster', KeyE: 'swap' };
/** Estados de guardado (ADR 0025): cada tecla carga su hueco, y con la Mayús izquierda guarda en él. */
const STATE_KEYS: Record<string, number> = { F1: 1, F2: 2, F3: 3, F4: 4 };

export function listenShortcuts(target: EventTarget, run: (s: Shortcut) => void): Disposable {
  /**
   * La Mayús derecha es Select, y ya le ha llegado al juego cuando se pulsa la F: el estado se guardaría con lo que
   * Select haya abierto. Con ella pulsada, las F no hacen nada.
   */
  let selectHeld = false;
  const watchSelect = (e: KeyboardEvent, down: boolean) => {
    if (e.code === 'ShiftRight') selectHeld = down;
    else if (!e.shiftKey) selectHeld = false; // con las dos Mayúsculas, Windows puede no avisar de que se ha soltado la derecha
  };
  const shortcutOf = (e: KeyboardEvent): Shortcut | null => {
    const slot = STATE_KEYS[e.code];
    if (!slot) return KEYS[e.code] ?? null;
    return selectHeld ? null : { t: 'state', action: e.shiftKey ? 'save' : 'load', slot };
  };
  const onKey = (event: Event) => {
    const e = event as KeyboardEvent;
    watchSelect(e, true);
    const shortcut = shortcutOf(e);
    if (!shortcut || e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e)) return;
    e.preventDefault();
    run(shortcut);
  };
  const onKeyUp = (e: Event) => watchSelect(e as KeyboardEvent, false);
  const onBlur = () => {
    selectHeld = false; // si se suelta con la ventana sin foco, no llega ningún aviso
  };
  target.addEventListener('keydown', onKey);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);
  return {
    dispose: () => {
      target.removeEventListener('keydown', onKey);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}
