// Cómo se llaman, para el jugador, las acciones, las teclas y los botones del mando.
import type { Locale } from '@ss-link/core';
import { lookup, texts } from '../texts';
import type { Action } from './controls';

/** Los botones de la consola con letra, y las teclas que son un signo: iguales en todos los idiomas. */
const BUTTONS = { a: 'A', b: 'B', x: 'X', y: 'Y', l: 'L', r: 'R', start: 'Start', select: 'Select' } as const;
const SIGNS = { Comma: ',', Period: '.', Minus: '-', Slash: '/' } as const;

export function actionName(action: Action, locale: Locale): string {
  const names: Record<Action, string> = { ...BUTTONS, ...texts[locale].controls.actions };
  return names[action];
}

/** Lo que escribe cada tecla en el teclado conectado, por su código: en uno francés, `KeyQ` es la «a». */
export type KeyboardLayout = Pick<ReadonlyMap<string, string>, 'get'>;

/** El teclado conectado, o null si el sistema no lo dice. TypeScript aún no conoce `navigator.keyboard`. */
export async function keyboardLayout(): Promise<KeyboardLayout | null> {
  const { keyboard } = navigator as { keyboard?: { getLayoutMap(): Promise<KeyboardLayout> } };
  return (await keyboard?.getLayoutMap().catch(() => null)) ?? null;
}

/** El nombre de una tecla (`KeyboardEvent.code`), con lo que lleva en ese teclado; si no se conoce, el propio código. */
export function keyLabel(code: string | null, locale: Locale, layout: KeyboardLayout | null = null): string {
  if (code === null) return '—';
  const written = code.startsWith('Digit') ? undefined : layout?.get(code); // las de los números llevan además su cifra
  if (written) {
    const upper = written.toUpperCase();
    return upper.toLowerCase() === written ? upper : written; // la «ß» serían dos letras y la «µ», una que parece la eme
  }
  const t = texts[locale].controls;
  const name = lookup(t.keys, code) ?? lookup(SIGNS, code);
  if (name) return name;
  const m = /^(?:Key|Digit)(.)$/.exec(code);
  if (m) return m[1];
  if (code.startsWith('Numpad')) return t.numpad(code.slice(6));
  return code;
}

/** Los botones de la distribución estándar, por posición, con las letras de Xbox y PlayStation. */
export function buttonLabel(index: number | null, locale: Locale): string {
  if (index === null) return '—';
  const t = texts[locale].controls;
  return t.buttons[index] ?? t.otherButton(index);
}
