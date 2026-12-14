// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { SettingsWindow } from '../../src/renderer/SettingsWindow';

afterEach(cleanup);

function show() {
  const onClose = vi.fn();
  render(
    <SettingsWindow
      tabs={[
        { id: 'one', label: 'Una', content: <p>contenido uno</p> },
        { id: 'two', label: 'Dos', content: <p>contenido dos</p> },
        { id: 'none', label: 'Vacía', content: null },
      ]}
      onClose={onClose}
    />,
  );
  return { onClose };
}
const tab = (name: string) => screen.getByRole('tab', { name });
const selected = () => screen.getByRole('tab', { selected: true }).textContent;

test('se abre en la primera pestaña, y solo enseña esa', () => {
  show();
  expect(screen.getByRole('dialog', { name: 'Ajustes' })).toBeTruthy();
  expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Una', 'Dos', 'Vacía']);
  expect(screen.getByRole('tabpanel', { name: 'Una' }).textContent).toBe('contenido uno');
  expect(screen.queryByText('contenido dos')).toBeNull();
});

test('pulsar otra pestaña cambia el contenido', () => {
  show();
  fireEvent.click(tab('Dos'));
  expect(screen.getByRole('tabpanel', { name: 'Dos' }).textContent).toBe('contenido dos');
  expect(screen.queryByText('contenido uno')).toBeNull();
});

test('una pestaña sin nada dice que aún no tiene ajustes', () => {
  show();
  fireEvent.click(tab('Vacía'));
  expect(screen.getByText('Todavía no hay ajustes aquí.')).toBeTruthy();
});

test('con las flechas, Inicio y Fin se pasa de pestaña, dando la vuelta, y el foco va con ella', () => {
  show();
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  tab('Una').focus();
  press('ArrowRight');
  expect(selected()).toBe('Dos');
  expect(document.activeElement).toBe(tab('Dos'));
  press('End');
  expect(selected()).toBe('Vacía');
  press('ArrowRight');
  expect(selected()).toBe('Una');
  press('ArrowLeft');
  expect(selected()).toBe('Vacía');
  press('Home');
  expect(selected()).toBe('Una');
});

test('el tabulador solo para en la pestaña elegida', () => {
  show();
  fireEvent.click(tab('Dos'));
  expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
});

test('se cierra con su botón y con Esc', () => {
  const { onClose } = show();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', cancelable: true })));
  expect(onClose).toHaveBeenCalledTimes(2);
});
