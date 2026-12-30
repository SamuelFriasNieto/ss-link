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
    return <LayoutTab locale="es" settings={settings} onChange={(patch) => set((s) => ({ ...s, ...patch }))} />;
  }
  render(<Host />);
  return () => latest;
}
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

test('la columna entera se oculta también desde aquí', () => {
  const now = show();
  fireEvent.click(box('Mostrar la columna'));
  expect(now().column).toBe(false);
});

test('cada panel se quita y se vuelve a poner, y también lo que lleva dentro', () => {
  const now = show({ hiddenPanels: ['chat'] });
  expect(screen.getAllByRole('checkbox').map((b) => b.closest('label')!.textContent)).toEqual([
    'Mostrar la columna',
    'Dónde estás',
    'Rival en combate',
    'Salvajes',
    'Objetos',
    'Repelente',
    'Sala',
    'Tu equipo',
    'Chat',
  ]);
  expect(box('Chat').checked).toBe(false);
  fireEvent.click(box('Objetos'));
  fireEvent.click(box('Chat'));
  expect(now().hiddenPanels).toEqual(['item-panel']);
});

test('lo de dentro de un panel oculto no se puede tocar, y conserva lo elegido', () => {
  const now = show({ hiddenPanels: ['chat'] });
  fireEvent.click(box('Sala'));
  expect([box('Tu equipo').disabled, box('Chat').disabled, box('Salvajes').disabled]).toEqual([true, true, false]);
  fireEvent.click(box('Sala'));
  expect(now().hiddenPanels).toEqual(['chat']);
});

test('sin la columna, no se puede tocar nada de ella', () => {
  show({ column: false });
  expect([box('Dónde estás').disabled, box('Salvajes').disabled, box('Sala').disabled, box('Mostrar la columna').disabled]).toEqual([true, true, true, false]);
});

test('en una ventana pequeña la columna se abre con su icono: aquí solo se elige qué lleva', () => {
  render(<LayoutTab locale="es" settings={{ ...DEFAULTS, column: false }} columnOver onChange={() => {}} />);
  expect(screen.queryByLabelText('Mostrar la columna')).toBeNull();
  expect(box('Dónde estás').disabled).toBe(false);
});
