// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MON_FIELDS } from '../mon-fields';
import { texts } from '../texts';
import { MonFieldsPicker } from './MonFieldsPicker';

afterEach(cleanup);

test('una casilla por dato, marcada si se ve', () => {
  render(<MonFieldsPicker locale="es" hidden={['ivs']} onChange={() => {}} />);
  const boxes = screen.getAllByRole('checkbox');
  expect(boxes.map((b) => b.parentElement?.textContent)).toEqual(MON_FIELDS.map((id) => texts.es.monFields[id]));
  expect((screen.getByRole('checkbox', { name: 'IVs' }) as HTMLInputElement).checked).toBe(false);
  expect((screen.getByRole('checkbox', { name: 'EVs' }) as HTMLInputElement).checked).toBe(true);
});

test('desmarcar oculta y marcar enseña, en el orden de las casillas', () => {
  const onChange = vi.fn();
  render(<MonFieldsPicker locale="es" hidden={['moves']} onChange={onChange} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Nivel' }));
  expect(onChange).toHaveBeenLastCalledWith(['level', 'moves']);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Movimientos' }));
  expect(onChange).toHaveBeenLastCalledWith([]);
});

test('desactivado, no se puede tocar', () => {
  render(<MonFieldsPicker locale="es" hidden={[]} onChange={() => {}} disabled />);
  for (const box of screen.getAllByRole('checkbox')) expect((box as HTMLInputElement).disabled).toBe(true);
});

test('con `label`, el grupo lleva ese nombre', () => {
  render(<MonFieldsPicker locale="es" hidden={[]} onChange={() => {}} label="Qué ver de los salvajes" />);
  expect(screen.getByRole('group', { name: 'Qué ver de los salvajes' })).toBeTruthy();
});
