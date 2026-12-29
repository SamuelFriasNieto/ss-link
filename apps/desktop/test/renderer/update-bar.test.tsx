// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { UpdateBar } from '../../src/renderer/UpdateBar';

let ready: (version: string) => void = () => {};
const api = { onUpdateReady: (cb: (v: string) => void) => void (ready = cb), openUpdateNews: vi.fn(async () => {}), restartToUpdate: vi.fn(async () => {}) };

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  render(<UpdateBar locale="es" api={api} />);
});

test('sin versión nueva no se ve nada', () => {
  expect(document.body.textContent).toBe('');
});

test('avisa de la versión lista y deja ver las novedades o reiniciar', () => {
  act(() => ready('0.4.0'));
  expect(screen.getByRole('status').textContent).toContain('La versión 0.4.0 está lista. Se usará la próxima vez que abras la app.');
  fireEvent.click(screen.getByText('Novedades'));
  expect(api.openUpdateNews).toHaveBeenCalledOnce();
  expect(api.restartToUpdate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Reiniciar ahora'));
  expect(api.restartToUpdate).toHaveBeenCalledOnce();
});

test('«Ahora no» la quita', () => {
  act(() => ready('0.4.0'));
  fireEvent.click(screen.getByText('Ahora no'));
  expect(document.body.textContent).toBe('');
  expect(api.restartToUpdate).not.toHaveBeenCalled();
});

test('ni al aparecer ni al hacer clic se queda con el foco: Enter es Start y pulsaría el botón', () => {
  act(() => ready('0.4.0'));
  expect(document.activeElement).toBe(document.body);
  for (const name of ['Novedades', 'Ahora no', 'Reiniciar ahora']) {
    expect(fireEvent.mouseDown(screen.getByText(name)), name).toBe(false); // evento cancelado: el navegador no mueve el foco
  }
});
