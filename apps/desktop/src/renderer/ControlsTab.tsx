// Ajustes → Controles: qué tecla y qué botón del mando hacen cada cosa.
import type { Disposable, Locale } from '@ss-link/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { texts } from '../texts';
import { actionName, buttonLabel, keyLabel } from './control-names';
import { APP_SHORTCUTS, assign, DEFAULT_CONTROLS, CONSOLE_BUTTONS, RESERVED_KEYS, STICK_DIRECTIONS, type Action, type Controls, type Device } from './controls';
import { isMac } from './platform';

export interface ControlsTabProps {
  controls: Controls;
  locale: Locale;
  onChange(controls: Controls): void;
  /** El nombre del mando conectado, o null. */
  padName: string | null;
  /** La consola que está abierta tiene joystick (ADR 0076): se enseñan sus direcciones. */
  stick: boolean;
  /** Lo que con ella no hace nada, y no se enseña: X e Y si no los tiene, y cambiar las pantallas si solo hay una. */
  useless: readonly Action[];
  /** Avisa de cada botón del mando que se pulsa mientras la pestaña está a la vista. */
  onPadPress(listener: (button: number) => void): Disposable;
}

type Capture = { device: Device; action: Action } | null;

/** Lo que dura resaltada la fila que se ha quedado sin tecla. */
const FLASH_MS = 1500;

export function ControlsTab(p: ControlsTabProps) {
  const t = texts[p.locale].controls;
  const [capturing, setCapturing] = useState<Capture>(null);
  const [flash, setFlash] = useState<Action | null>(null);
  const latest = useRef(p);
  latest.current = p;
  // Los avisos del teclado y del mando llegan fuera de React: leen la captura de aquí, siempre al día.
  const waiting = useRef<Capture>(null);
  const capture = (c: Capture) => {
    waiting.current = c;
    setCapturing(c);
  };
  /** La tecla recién asignada: su keyup no debe pulsar el botón que tiene el foco (Espacio lo haría). */
  const swallowUp = useRef<string | null>(null);

  const set = (device: Device, action: Action, code: string | number | null) => {
    const { controls, lost } = assign(latest.current.controls, device, action, code);
    latest.current.onChange(controls);
    setFlash(lost);
    capture(null);
  };

  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = waiting.current;
      if (e.code === 'Escape') {
        if (!c) return; // sin captura, cierra la ventana
        e.preventDefault();
        e.stopImmediatePropagation();
        capture(null);
        return;
      }
      if (c?.device !== 'keyboard' || (e.metaKey && isMac())) return; // Cmd es del sistema (ver input.ts)
      e.preventDefault(); // la tecla es para asignar: ni mueve el foco ni pulsa botones
      // Un Mac no avisa de cuándo se suelta Bloq Mayús, solo de cuándo se enciende y se apaga: el botón se quedaría pulsado.
      if (e.repeat || RESERVED_KEYS.includes(e.code) || (e.code === 'CapsLock' && isMac())) return;
      swallowUp.current = e.code;
      set('keyboard', c.action, e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== swallowUp.current) return;
      e.preventDefault();
      swallowUp.current = null;
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    const pad = latest.current.onPadPress((button) => {
      const c = waiting.current;
      if (c?.device === 'gamepad') set('gamepad', c.action, button);
    });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
      pad.dispose();
    };
  }, []);

  const cell = (device: Device, action: Action) => {
    const code = p.controls[device][action];
    const name = device === 'keyboard' ? keyLabel(code as string | null, p.locale) : buttonLabel(code as number | null, p.locale);
    const here = capturing?.device === device && capturing.action === action;
    return (
      <td>
        <span className="binding">
          <button
            type="button"
            aria-label={t.binding[device](actionName(action, p.locale), here ? t.waiting : name)}
            aria-pressed={here}
            onClick={() => capture(here ? null : { device, action })}
          >
            {here ? t.press[device] : name}
          </button>
          {code !== null && !here && (
            <button
              type="button"
              className="clear"
              aria-label={t.clear[device](actionName(action, p.locale))}
              title={t.clearHint}
              onClick={() => set(device, action, null)}
            >
              ×
            </button>
          )}
        </span>
      </td>
    );
  };
  const line = (action: Action, pad: ReactNode) => (
    <tr key={action} className={flash === action ? 'flash' : undefined}>
      <th scope="row">{actionName(action, p.locale)}</th>
      {cell('keyboard', action)}
      {pad}
    </tr>
  );
  const useful = (action: Action) => !p.useless.includes(action);
  const row = (action: Action) => line(action, cell('gamepad', action));
  const stickRow = (action: Action) => line(action, <td className="muted">{t.leftStick}</td>);

  return (
    <div className="controls">
      <p className="muted">{p.padName ? t.pad(p.padName) : t.noPad}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">{t.columns.button}</th>
            <th scope="col">{t.columns.keyboard}</th>
            <th scope="col">{t.columns.gamepad}</th>
          </tr>
        </thead>
        <tbody>
          {CONSOLE_BUTTONS.filter(useful).map(row)}
          {p.stick && STICK_DIRECTIONS.map(stickRow)}
        </tbody>
        <tbody>
          <tr>
            <th colSpan={3} scope="colgroup">
              {t.shortcuts}
            </th>
          </tr>
          {APP_SHORTCUTS.filter(useful).map(row)}
        </tbody>
      </table>
      <p className="muted">{isMac() ? t.macReserved : t.reserved}</p>
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            p.onChange(DEFAULT_CONTROLS);
            capture(null);
            setFlash(null);
          }}
        >
          {t.reset}
        </button>
      </div>
    </div>
  );
}
