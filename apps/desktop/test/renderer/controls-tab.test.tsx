// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buttonLabel, keyLabel } from '../../src/renderer/control-names';
import { ControlsTab } from '../../src/renderer/ControlsTab';
import { DEFAULT_CONTROLS, type Action, type Controls } from '../../src/renderer/controls';
import { SettingsWindow } from '../../src/renderer/SettingsWindow';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** La pestaña dentro de la ventana Ajustes, con estado de verdad, y un mando de mentira al que se le pueden pulsar botones. */
function show({ padName = null as string | null, stick = false, useless = [] as Action[] } = {}) {
  const listeners = new Set<(b: number) => void>();
  const onClose = vi.fn();
  let latest: Controls = DEFAULT_CONTROLS;
  function Host() {
    const [controls, setControls] = useState(DEFAULT_CONTROLS);
    latest = controls;
    return (
      <SettingsWindow
        locale="es"
        onClose={onClose}
        tabs={[
          {
            id: 'controls',
            label: 'Controles',
            content: (
              <ControlsTab
                locale="es"
                controls={controls}
                onChange={setControls}
                padName={padName}
                stick={stick}
                useless={useless}
                onPadPress={(cb) => {
                  listeners.add(cb);
                  return { dispose: () => listeners.delete(cb) };
                }}
              />
            ),
          },
          { id: 'other', label: 'Otra', content: null },
        ]}
      />
    );
  }
  render(<Host />);
  return {
    onClose,
    controls: () => latest,
    padPress: (b: number) => act(() => listeners.forEach((cb) => cb(b))),
    listening: () => listeners.size,
  };
}
const cell = (name: string) => screen.getByRole('button', { name });
const key = (code: string, type = 'keydown') =>
  act(() => void window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Escape' ? 'Escape' : code, bubbles: true, cancelable: true })));

describe('nombres', () => {
  test('teclas legibles; si no se conoce, el código', () => {
    expect([
      keyLabel('ArrowUp', 'es'),
      keyLabel('KeyX', 'es'),
      keyLabel('Digit5', 'es'),
      keyLabel('ShiftRight', 'es'),
      keyLabel('Comma', 'es'),
      keyLabel('IntlRo', 'es'),
      keyLabel(null, 'es'),
    ]).toEqual(['Flecha arriba', 'X', '5', 'Mayús dcha.', ',', 'IntlRo', '—']);
  });

  test('botones del mando por su posición, con las letras de Xbox y PlayStation', () => {
    expect([buttonLabel(0, 'es'), buttonLabel(1, 'es'), buttonLabel(7, 'es'), buttonLabel(12, 'es'), buttonLabel(20, 'es'), buttonLabel(null, 'es')]).toEqual([
      'Abajo (A / ✕)',
      'Derecha (B / ○)',
      'RT',
      'Cruceta ↑',
      'Botón 20',
      '—',
    ]);
  });
});

describe('pestaña Controles', () => {
  test('enseña cada acción con su tecla y su botón, los atajos aparte, y el mando conectado', () => {
    show({ padName: 'Xbox Controller' });
    expect(screen.getByRole('tabpanel', { name: 'Controles' })).toBeTruthy();
    expect(cell('A, teclado: X')).toBeTruthy();
    expect(cell('A, mando: Derecha (B / ○)')).toBeTruthy();
    expect(cell('Acelerar, teclado: .')).toBeTruthy();
    expect(screen.getByText('Atajos')).toBeTruthy();
    expect(screen.getByText('Mando: Xbox Controller')).toBeTruthy();
  });

  test('las direcciones del joystick, solo con una consola que lo tenga; en el mando es el stick izquierdo', () => {
    show();
    expect(screen.queryByText('Joystick arriba')).toBeNull();
    cleanup();
    const w = show({ stick: true });
    expect(cell('Joystick arriba, teclado: I')).toBeTruthy();
    expect(screen.getAllByText('Stick izquierdo')).toHaveLength(4);
    fireEvent.click(cell('Joystick arriba, teclado: I'));
    key('KeyT');
    expect(w.controls().keyboard.stickUp).toBe('KeyT');
  });

  test('no sale lo que no hace nada con esta consola', () => {
    const rows = () => screen.getAllByRole('rowheader').map((r) => r.textContent);
    show();
    expect(rows()).toEqual(expect.arrayContaining(['A', 'B', 'X', 'Y', 'L', 'Intercambiar pantallas']));
    cleanup();
    show({ useless: ['x', 'y', 'swap'] });
    expect(rows()).toEqual(expect.arrayContaining(['A', 'B', 'L']));
    expect(rows()).not.toContain('X');
    expect(rows()).not.toContain('Y');
    expect(rows()).not.toContain('Intercambiar pantallas');
  });

  test('sin mando, explica cómo hacer que aparezca', () => {
    show();
    expect(screen.getByText('No hay ningún mando: conéctalo y pulsa un botón')).toBeTruthy();
  });

  test('pulsar una casilla de teclado y luego una tecla la asigna', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
    key('KeyP');
    expect(w.controls().keyboard.a).toBe('KeyP');
    expect(cell('A, teclado: P')).toBeTruthy();
  });

  test('pulsar una casilla de mando y luego un botón lo asigna; el teclado no cuenta ahí', () => {
    const w = show();
    fireEvent.click(cell('A, mando: Derecha (B / ○)'));
    key('KeyP');
    expect(w.controls().keyboard.a).toBe('KeyX');
    w.padPress(16);
    expect(w.controls().gamepad.a).toBe(16);
  });

  test('en una casilla de teclado, el mando no cuenta', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    w.padPress(3);
    expect(w.controls().gamepad.a).toBe(1);
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
  });

  test('Esc cancela la captura; sin captura, cierra la ventana', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    key('Escape');
    expect(w.controls()).toEqual(DEFAULT_CONTROLS);
    expect(w.onClose).not.toHaveBeenCalled();
    key('Escape');
    expect(w.onClose).toHaveBeenCalledTimes(1);
  });

  test('después de pasar por otra pestaña, Esc también cancela la captura sin cerrar', () => {
    const w = show();
    fireEvent.click(screen.getByRole('tab', { name: 'Otra' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Controles' }));
    fireEvent.click(cell('A, teclado: X'));
    key('Escape');
    expect(screen.queryByText('Pulsa una tecla…')).toBeNull();
    expect(w.onClose).not.toHaveBeenCalled();
  });

  test('al irse a otra pestaña en mitad de una captura, la siguiente tecla ya no se asigna', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    fireEvent.click(screen.getByRole('tab', { name: 'Otra' }));
    key('KeyP');
    expect(w.controls()).toEqual(DEFAULT_CONTROLS);
    expect(w.listening()).toBe(0);
  });

  test('la Mayús izquierda no se asigna: se sigue esperando otra tecla', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    key('ShiftLeft');
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
    expect(w.controls().keyboard.a).toBe('KeyX');
  });

  test('en un Mac, Cmd no se asigna, y con otra tecla sigue siendo del sistema: Cmd+Q cierra la app (ADR 0081)', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    const { controls } = show();
    expect(screen.getByText(/^Esc cancela\. Esc, Cmd, Bloq Mayús, F1–F4/)).toBeTruthy();
    fireEvent.click(cell('A, teclado: X'));
    for (const code of ['MetaLeft', 'KeyQ']) expect(fireEvent.keyDown(window, { code, metaKey: true })).toBe(true); // nadie se la queda
    expect(controls()).toEqual(DEFAULT_CONTROLS);
    key('AltRight');
    expect(cell('A, teclado: Opción dcha.')).toBeTruthy(); // y las teclas se llaman como en su teclado
  });

  test('en un Mac, Bloq Mayús no se asigna: el botón se quedaría pulsado, y se sigue esperando otra tecla', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    const { controls } = show();
    fireEvent.click(cell('A, teclado: X'));
    key('CapsLock');
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
    key('KeyP');
    expect(controls().keyboard.a).toBe('KeyP');
  });

  test('en Windows no se habla de Cmd, y las teclas se llaman y se asignan como siempre, también con la de Windows pulsada', () => {
    const { controls } = show();
    expect(screen.getByText(/^Esc cancela\. Esc, F1–F4/)).toBeTruthy();
    fireEvent.click(cell('A, teclado: X'));
    expect(fireEvent.keyDown(window, { code: 'KeyP', metaKey: true })).toBe(false); // se la queda la casilla
    expect(controls().keyboard.a).toBe('KeyP');
    fireEvent.click(cell('A, teclado: P'));
    key('AltRight');
    expect(cell('A, teclado: Alt Gr')).toBeTruthy();
    fireEvent.click(cell('A, teclado: Alt Gr'));
    key('CapsLock');
    expect(controls().keyboard.a).toBe('CapsLock');
  });

  test('F1–F4 no se asignan: se sigue esperando otra tecla', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    key('F1');
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
    key('KeyP');
    expect(w.controls().keyboard.a).toBe('KeyP');
  });

  test('la × deja la casilla sin asignar', () => {
    const w = show();
    fireEvent.click(cell('Quitar Intercambiar pantallas del mando'));
    expect(w.controls().gamepad.swap).toBeNull();
    expect(cell('Intercambiar pantallas, mando: —')).toBeTruthy();
  });

  test('si la tecla era de otra acción, esa se queda en — y su fila se resalta', () => {
    vi.useFakeTimers();
    try {
      show();
      fireEvent.click(cell('B, teclado: Z'));
      key('Enter');
      expect(cell('Start, teclado: —').closest('tr')!.className).toContain('flash');
      act(() => vi.advanceTimersByTime(2000));
      expect(cell('Start, teclado: —').closest('tr')!.className).not.toContain('flash');
    } finally {
      vi.useRealTimers();
    }
  });

  test('restaurar vuelve a los de fábrica', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    key('KeyP');
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar valores de fábrica' }));
    expect(w.controls()).toEqual(DEFAULT_CONTROLS);
  });

  test('Cerrar cierra, y al desmontarse deja de escuchar el mando', () => {
    const w = show();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(w.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    expect(w.listening()).toBe(0);
  });
});
