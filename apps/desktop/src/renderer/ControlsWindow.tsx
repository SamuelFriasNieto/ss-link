// La ventana Controles: qué tecla y qué botón del mando hacen cada cosa. Es de la app: se abre también sin juego.
import type { Disposable } from '@ss-link/core';
import { useEffect, useRef, useState } from 'react';
import { ACTION_NAMES, buttonLabel, keyLabel } from './control-names';
import { APP_SHORTCUTS, assign, DEFAULT_CONTROLS, DS_BUTTONS, RESERVED_KEYS, type Action, type Controls, type Device } from './controls';

export interface ControlsWindowProps {
  controls: Controls;
  onChange(controls: Controls): void;
  /** El nombre del mando conectado, o null. */
  padName: string | null;
  /** Avisa de cada botón del mando que se pulsa mientras la ventana está abierta. */
  onPadPress(listener: (button: number) => void): Disposable;
  onClose(): void;
}

type Capture = { device: Device; action: Action } | null;

/** Lo que dura resaltada la fila que se ha quedado sin tecla. */
const FLASH_MS = 1500;
const WHERE: Record<Device, string> = { keyboard: 'teclado', gamepad: 'mando' };

export function ControlsWindow(p: ControlsWindowProps) {
  const [capturing, setCapturing] = useState<Capture>(null);
  const [flash, setFlash] = useState<Action | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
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

  useEffect(() => dialog.current?.focus(), []);

  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = waiting.current;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (c) capture(null);
        else latest.current.onClose();
        return;
      }
      if (c?.device !== 'keyboard') return;
      e.preventDefault(); // la tecla es para asignar: ni mueve el foco ni pulsa botones
      if (e.repeat || RESERVED_KEYS.includes(e.code)) return;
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
    const name = device === 'keyboard' ? keyLabel(code as string | null) : buttonLabel(code as number | null);
    const here = capturing?.device === device && capturing.action === action;
    return (
      <td>
        <span className="binding">
          <button type="button" aria-label={`${ACTION_NAMES[action]}, ${WHERE[device]}: ${here ? 'esperando' : name}`} aria-pressed={here} onClick={() => capture(here ? null : { device, action })}>
            {here ? (device === 'keyboard' ? 'Pulsa una tecla…' : 'Pulsa un botón…') : name}
          </button>
          {code !== null && !here && (
            <button type="button" className="clear" aria-label={`Quitar ${ACTION_NAMES[action]} del ${WHERE[device]}`} title="Dejar sin asignar" onClick={() => set(device, action, null)}>
              ×
            </button>
          )}
        </span>
      </td>
    );
  };
  const row = (action: Action) => (
    <tr key={action} className={flash === action ? 'flash' : undefined}>
      <th scope="row">{ACTION_NAMES[action]}</th>
      {cell('keyboard', action)}
      {cell('gamepad', action)}
    </tr>
  );

  return (
    <div className="modal-backdrop">
      <div className="modal controls" role="dialog" aria-modal="true" aria-labelledby="controls-title" tabIndex={-1} ref={dialog}>
        <h2 id="controls-title">Controles</h2>
        <p className="muted">{p.padName ? `Mando: ${p.padName}` : 'No hay ningún mando: conéctalo y pulsa un botón'}</p>
        <table>
          <thead>
            <tr>
              <th scope="col">Botón DS</th>
              <th scope="col">Teclado</th>
              <th scope="col">Mando</th>
            </tr>
          </thead>
          <tbody>{DS_BUTTONS.map(row)}</tbody>
          <tbody>
            <tr>
              <th colSpan={3} scope="colgroup">
                Atajos
              </th>
            </tr>
            {APP_SHORTCUTS.map(row)}
          </tbody>
        </table>
        <p className="muted">Esc cancela. Esc, F1–F4 (estados de guardado) y Mayús izquierda no se pueden asignar.</p>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              p.onChange(DEFAULT_CONTROLS);
              capture(null);
              setFlash(null);
            }}
          >
            Restaurar valores de fábrica
          </button>
          <button type="button" onClick={p.onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
