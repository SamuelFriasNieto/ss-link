// Cómo se llaman, para el jugador, las acciones, las teclas y los botones del mando.
import type { Locale } from '@ss-link/core';
import { lookup, texts } from '../texts';
import type { Action } from './controls';
import { isMac } from './platform';

/** Los botones de la consola con letra, y las teclas que son un signo: iguales en todos los idiomas. */
const BUTTONS = { a: 'A', b: 'B', x: 'X', y: 'Y', l: 'L', r: 'R', start: 'Start', select: 'Select' } as const;
const SIGNS = { Comma: ',', Period: '.', Minus: '-', Slash: '/' } as const;

export function actionName(action: Action, locale: Locale): string {
  const names: Record<Action, string> = { ...BUTTONS, ...texts[locale].controls.actions };
  return names[action];
}

/** El nombre de una tecla (`KeyboardEvent.code`); si no se conoce, el propio código. */
export function keyLabel(code: string | null, locale: Locale): string {
  if (code === null) return '—';
  const t = texts[locale].controls;
  const name = (isMac() ? lookup(t.macKeyNames, code) : undefined) ?? lookup(t.keys, code) ?? lookup(SIGNS, code);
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
