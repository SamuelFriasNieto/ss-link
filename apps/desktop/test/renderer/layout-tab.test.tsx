// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, test } from 'vitest';
import { LayoutTab } from '../../src/renderer/LayoutTab';
import { DEFAULTS, type Settings } from '../../src/renderer/settings';

afterEach(cleanup);

function show(over: Partial<Settings> = {}) {
  let latest: Settings = DEFAULTS;
  function Host() {
    const [settings, set] = useState<Settings>({ ...DEFAULTS, ...over });
    latest = settings;
    return <LayoutTab settings={settings} onChange={(patch) => set((s) => ({ ...s, ...patch }))} />;
  }
  render(<Host />);
  return () => latest;
}
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
const rows = () => screen.getAllByRole('listitem').map((li) => li.querySelector('label')!.textContent);

test('la barra: cada control se quita y se vuelve a poner', () => {
  const now = show();
  expect(['Estados', 'Velocidad', 'Sonido', 'Hora', 'Pantalla completa', 'Pantallas', 'Columna'].map((n) => box(n).checked)).toEqual(Array(7).fill(true));
  fireEvent.click(box('Sonido'));
  fireEvent.click(box('Estados'));
  expect(now().hiddenTools).toEqual(['sound', 'states']);
  fireEvent.click(box('Sonido'));
  expect(now().hiddenTools).toEqual(['states']);
});

test('la columna entera se oculta también desde aquí: su botón puede no estar en la barra', () => {
  const now = show();
  fireEvent.click(box('Mostrar la columna'));
  expect(now().column).toBe(false);
});

test('los paneles salen en su orden, y cada uno se oculta', () => {
  const now = show({ panelOrder: ['room', 'here'], hiddenPanels: ['room'] });
  expect(rows()).toEqual(['Sala', 'Dónde estás']);
  expect(box('Sala').checked).toBe(false);
  fireEvent.click(box('Dónde estás'));
  expect(now().hiddenPanels).toEqual(['room', 'here']);
});

test('los paneles se mueven con sus botones, sin salirse', () => {
  show();
  const up = screen.getByRole('button', { name: 'Subir Sala' });
  fireEvent.click(up);
  expect(rows()[0]).toBe('Sala');
  fireEvent.click(screen.getByRole('button', { name: 'Subir Sala' }));
  expect(rows()[0]).toBe('Sala');
  fireEvent.click(screen.getByRole('button', { name: 'Bajar Sala' }));
  expect(rows().slice(0, 2)).toEqual(['Dónde estás', 'Sala']);
});

test('los paneles se arrastran: pasan al sitio de aquel sobre el que están', () => {
  const now = show();
  const row = (name: string) => box(name).closest('li')!;
  fireEvent.dragStart(row('Sala'));
  fireEvent.dragOver(row('Dónde estás'));
  expect(rows()).toEqual(['Sala', 'Dónde estás']);
  fireEvent.dragEnd(row('Sala'));
  const before = now().panelOrder;
  fireEvent.dragOver(row('Dónde estás')); // ya no se arrastra ninguno (un archivo, por ejemplo)
  expect(now().panelOrder).toEqual(before);
});

test('restaurar la disposición no toca los demás ajustes', () => {
  const now = show({ panelOrder: ['room', 'here'], hiddenPanels: ['room'], hiddenTools: ['sound'], column: false, volume: 30, size: 70 });
  fireEvent.click(screen.getByRole('button', { name: 'Restaurar disposición' }));
  expect(now()).toEqual({ ...DEFAULTS, volume: 30, size: 70 });
});

test('lo que lleva «Dónde estás» se quita y se vuelve a poner, sin orden', () => {
  const now = show();
  expect(['Rival en combate', 'Salvajes', 'Objetos', 'Repelente'].map((n) => box(n).checked)).toEqual(Array(4).fill(true));
  fireEvent.click(box('Objetos'));
  expect(now().hiddenPanels).toEqual(['item-panel']);
  expect(screen.queryByRole('button', { name: 'Subir Objetos' })).toBeNull();
});

test('lo que lleva la sala también se quita: tu equipo y el chat', () => {
  const now = show();
  fireEvent.click(box('Tu equipo'));
  fireEvent.click(box('Chat'));
  expect(now().hiddenPanels).toEqual(['status-panel', 'chat']);
  expect(screen.queryByRole('button', { name: 'Subir Chat' })).toBeNull();
});
