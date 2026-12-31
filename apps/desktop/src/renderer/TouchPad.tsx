// Los botones de la consola en la pantalla. Van dentro del hueco del juego, para que se vean también a pantalla completa.
import type { Locale } from '@ss-link/core';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { texts } from '../texts';
import { actionName } from './control-names';
import { BUTTON_BIT, type ConsoleButton } from './controls';
import { directionsAt, TOUCH_PAD_MODES, type PadPlace, type TouchPadMode } from './touch-pad';

export interface TouchPadProps {
  place: PadPlace;
  locale: Locale;
  /** La consola no tiene X ni Y (GBA). */
  withoutXY: boolean;
  /** Los que se están tocando, como máscara libretro, cada vez que cambian. */
  onButtons(buttons: number): void;
}

const DIRECTIONS = ['up', 'left', 'right', 'down'] as const;
const FACE = ['x', 'y', 'a', 'b'] as const;

export function TouchPad({ place, locale, withoutXY, onButtons }: TouchPadProps) {
  /** Lo que pulsa cada dedo. */
  const fingers = useRef(new Map<number, number>());
  const latest = useRef(onButtons);
  latest.current = onButtons;

  /** Para que se vea en la pantalla: `:active` no dice qué dirección, ni vale con varios dedos. */
  const [pressed, setPressed] = useState(0);
  const lit = (button: ConsoleButton) => (pressed & (1 << BUTTON_BIT[button]) ? `${button} on` : button);

  const tell = () => {
    const all = [...fingers.current.values()].reduce((sum, b) => sum | b, 0);
    setPressed(all);
    latest.current(all);
  };
  const press = (e: PointerEvent, buttons: number) => {
    if (fingers.current.get(e.pointerId) === buttons) return;
    fingers.current.set(e.pointerId, buttons);
    tell();
  };
  const lift = (e: PointerEvent) => {
    if (fingers.current.delete(e.pointerId)) tell();
  };
  // Si desaparece con algo pulsado (otra ROM, el ajuste), nadie avisaría de que se ha soltado.
  useEffect(() => () => latest.current(0), []);

  const key = (button: ConsoleButton) => (
    <button
      key={button}
      type="button"
      tabIndex={-1}
      className={lit(button)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId); // con ratón, para enterarse aunque se suelte fuera
        press(e, 1 << BUTTON_BIT[button]);
      }}
      onPointerUp={lift}
      onPointerCancel={lift}
      onLostPointerCapture={lift}
    >
      {actionName(button, locale)}
    </button>
  );

  /** La cruceta es una sola pieza: el dedo resbala de una dirección a otra sin levantarse. */
  const steer = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    press(e, directionsAt(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1));
  };
  const t = texts[locale].controls.touchPad;
  return (
    // Mantener el dedo no abre ningún menú, y tocar un botón no le quita el teclado al juego.
    <div className={`touch-pad ${place}`} role="group" aria-label={t.label} onContextMenu={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      {key('l')}
      {key('r')}
      <div
        className="cross"
        role="group"
        aria-label={t.cross}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          steer(e);
        }}
        onPointerMove={(e) => {
          if (fingers.current.has(e.pointerId)) steer(e);
        }}
        onPointerUp={lift}
        onPointerCancel={lift}
        onLostPointerCapture={lift}
      >
        {DIRECTIONS.map((d) => (
          <span key={d} className={lit(d)} />
        ))}
      </div>
      <div className="face">{FACE.filter((b) => !withoutXY || (b !== 'x' && b !== 'y')).map(key)}</div>
      {key('select')}
      {key('start')}
    </div>
  );
}

/** Ajustes → Controles: cuándo salen. */
export function TouchPadSetting({ locale, mode, onPick }: { locale: Locale; mode: TouchPadMode; onPick(mode: TouchPadMode): void }) {
  const t = texts[locale].controls.touchPad;
  return (
    <label>
      {t.label}
      <select value={mode} onChange={(e) => onPick(e.target.value as TouchPadMode)}>
        {TOUCH_PAD_MODES.map((m) => (
          <option key={m} value={m}>
            {t.modes[m]}
          </option>
        ))}
      </select>
    </label>
  );
}
