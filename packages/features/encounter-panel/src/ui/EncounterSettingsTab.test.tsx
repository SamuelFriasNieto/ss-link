// @vitest-environment jsdom
import { MON_FIELDS } from '@ss-link/family-pokemon';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { useEvYields } from '@ss-link/family-pokemon/ui';
import { resetEvYieldsForTests } from '@ss-link/family-pokemon/ui/testing';
import { EncounterSettingsTab } from './EncounterSettingsTab';
import { DEFAULT_SETTINGS, resetEncounterSettingsForTests, useEncounterSettings } from './settings';

beforeEach(() => {
  localStorage.clear();
  resetEncounterSettingsForTests();
});
afterEach(cleanup);

const group = (name: string) => screen.getByRole('group', { name });
const box = (scope: HTMLElement, name: string) => within(scope).getByRole('checkbox', { name }) as HTMLInputElement;
const settings = () => renderHook(() => useEncounterSettings()).result;

describe('pestaña de qué se ve del rival', () => {
  test('de fábrica: los salvajes se ven con todo y los entrenadores no, con sus casillas apagadas', () => {
    render(<EncounterSettingsTab locale="es" />);
    expect(screen.getByRole('heading', { name: 'Rival en combate' })).toBeTruthy();
    const wild = group('Salvajes');
    expect(box(wild, 'Verlos').checked).toBe(true);
    expect(box(wild, 'IVs').checked).toBe(true);
    expect(box(wild, 'IVs').disabled).toBe(false);
    const trainer = group('Entrenadores');
    expect(box(trainer, 'Verlos').checked).toBe(false);
    expect(box(trainer, 'IVs').disabled).toBe(true);
    expect(box(trainer, 'Ocultar los que aún no han salido').checked).toBe(true);
    expect(within(wild).queryByRole('checkbox', { name: 'Ocultar los que aún no han salido' })).toBeNull();
  });

  test('«Verlos» enciende los entrenadores y se guarda', () => {
    render(<EncounterSettingsTab locale="es" />);
    fireEvent.click(box(group('Entrenadores'), 'Verlos'));
    expect(box(group('Entrenadores'), 'IVs').disabled).toBe(false);
    expect(settings().current[0].trainer.show).toBe(true);
  });

  test('una casilla oculta ese dato solo en su grupo', () => {
    render(<EncounterSettingsTab locale="es" />);
    fireEvent.click(box(group('Salvajes'), 'EVs'));
    expect(settings().current[0]).toEqual({ ...DEFAULT_SETTINGS, wild: { show: true, hidden: ['evs'] } });
  });

  test('«Desmarcar todo» y «Marcar todo» cambian los datos pero no tocan «Ocultar»', () => {
    render(<EncounterSettingsTab locale="es" />);
    const trainer = group('Entrenadores');
    fireEvent.click(box(trainer, 'Verlos'));
    fireEvent.click(within(trainer).getByRole('button', { name: 'Desmarcar todo' }));
    expect(settings().current[0].trainer).toEqual({ show: true, hidden: [...MON_FIELDS], hideUnseen: true });
    fireEvent.click(within(trainer).getByRole('button', { name: 'Marcar todo' }));
    expect(settings().current[0].trainer).toEqual({ show: true, hidden: [], hideUnseen: true });
  });

  test('«Ocultar los que aún no han salido» se desmarca', () => {
    render(<EncounterSettingsTab locale="es" />);
    const trainer = group('Entrenadores');
    fireEvent.click(box(trainer, 'Verlos'));
    fireEvent.click(box(trainer, 'Ocultar los que aún no han salido'));
    expect(settings().current[0].trainer.hideUnseen).toBe(false);
  });

  test('un cambio hecho en otro sitio se ve en la pestaña', () => {
    render(<EncounterSettingsTab locale="es" />);
    const s = settings();
    act(() => s.current[1]({ ...DEFAULT_SETTINGS, wild: { show: false, hidden: [] } }));
    expect(box(group('Salvajes'), 'Verlos').checked).toBe(false);
  });
});

describe('los puntos de esfuerzo', () => {
  beforeEach(resetEvYieldsForTests);
  const evBox = () => screen.getByRole('checkbox', { name: /puntos de esfuerzo/ }) as HTMLInputElement;

  test('de fábrica, marcada; al desmarcarla se apagan en toda la ventana', () => {
    render(<EncounterSettingsTab locale="es" />);
    expect(evBox().checked).toBe(true);
    fireEvent.click(evBox());
    expect(evBox().checked).toBe(false);
    expect(renderHook(() => useEvYields()).result.current[0]).toBe(false);
  });

  test('no depende de «Verlos»: también vale para el panel de salvajes', () => {
    render(<EncounterSettingsTab locale="es" />);
    fireEvent.click(box(group('Salvajes'), 'Verlos'));
    expect(evBox().disabled).toBe(false);
  });
});

test('los grupos de casillas dicen de quién son', () => {
  render(<EncounterSettingsTab locale="es" />);
  expect(group('Datos de salvajes')).toBeTruthy();
  expect(group('Datos de entrenadores')).toBeTruthy();
});

test('en inglés, los títulos, las casillas y los botones salen en inglés', () => {
  render(<EncounterSettingsTab locale="en" />);
  expect(screen.getByRole('heading').textContent).toBe('Opponent in battle');
  for (const [name, fields] of [
    ['Wild Pokémon', 'Wild Pokémon details'],
    ['Trainers', 'Trainer details'],
  ]) {
    expect(box(group(name), 'Show them')).toBeTruthy();
    expect(within(group(name)).getByRole('group', { name: fields })).toBeTruthy();
    expect(
      within(group(name))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Select all', 'Clear all']);
  }
  expect(box(group('Trainers'), "Hide the ones that haven't appeared yet")).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Show the EVs you get for defeating it (for wild Pokémon too)' })).toBeTruthy();
});
