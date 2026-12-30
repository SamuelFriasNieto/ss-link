// Atajos de la app: no son botones de la consola (esos están en input.ts). Las teclas de frenar, acelerar e intercambiar
// salen de las asignaciones (controls.ts); las de los estados de guardado son fijas.
import type { Disposable } from '@ss-link/core';
import { APP_SHORTCUTS, DEFAULT_CONTROLS, type AppShortcut, type Controls } from './controls';
import { isTyping, opensList } from './input';
import { isMac } from './platform';

export type Shortcut = AppShortcut | { t: 'state'; action: 'save' | 'load'; slot: number };

export interface ShortcutListener extends Disposable {
  /** Otras teclas (ventana Ajustes). */
  setKeys(keyboard: Controls['keyboard']): void;
  /** Mientras la ventana Ajustes está abierta, las teclas no son atajos ni se les quita su efecto. */
  setSuspended(on: boolean): void;
}

/** Estados de guardado (ADR 0025): cada tecla carga su hueco, y con la Mayús izquierda guarda en él. */
const STATE_KEYS: Record<string, number> = { F1: 1, F2: 2, F3: 3, F4: 4 };

export function listenShortcuts(target: EventTarget, run: (s: Shortcut) => void, keyboard: Controls['keyboard'] = DEFAULT_CONTROLS.keyboard): ShortcutListener {
  let keys = keyboard;
  let suspended = false;
  /**
   * La tecla de Select ya le ha llegado al juego cuando se pulsa la F: el estado se guardaría con lo que Select haya
   * abierto. Con ella pulsada, las F no hacen nada.
   */
  let selectHeld = false;
  const watchSelect = (e: KeyboardEvent, down: boolean) => {
    if (e.metaKey && isMac()) selectHeld = false; // si se suelta ahora, no se sabrá (ver input.ts)
    else if (keys.select !== null && e.code === keys.select) selectHeld = down;
    // Con las dos Mayúsculas, Windows puede no avisar de que se ha soltado una: sin Mayús, Select (si es una) no está.
    else if (keys.select?.startsWith('Shift') && !e.shiftKey) selectHeld = false;
  };
  const shortcutOf = (e: KeyboardEvent): Shortcut | null => {
    const slot = STATE_KEYS[e.code];
    if (!slot) return APP_SHORTCUTS.find((s) => keys[s] === e.code) ?? null;
    return selectHeld ? null : { t: 'state', action: e.shiftKey ? 'save' : 'load', slot };
  };
  const onKey = (event: Event) => {
    const e = event as KeyboardEvent;
    watchSelect(e, true);
    if (suspended) return;
    const shortcut = shortcutOf(e);
    if (!shortcut || e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e)) return;
    e.preventDefault();
    run(shortcut);
  };
  const onKeyUp = (e: Event) => watchSelect(e as KeyboardEvent, false);
  const onBlur = () => {
    selectHeld = false; // si se suelta con la ventana sin foco, no llega ningún aviso
  };
  const onMouseDown = (e: Event) => opensList(e) && onBlur();
  target.addEventListener('keydown', onKey);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);
  target.addEventListener('mousedown', onMouseDown);
  return {
    setKeys(keyboard) {
      keys = keyboard;
      selectHeld = false;
    },
    setSuspended(on) {
      suspended = on;
    },
    dispose: () => {
      target.removeEventListener('keydown', onKey);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
      target.removeEventListener('mousedown', onMouseDown);
    },
  };
}
