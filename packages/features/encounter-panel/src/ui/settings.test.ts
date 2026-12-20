// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, ENCOUNTER_STORAGE_KEY, parseEncounterSettings, resetEncounterSettingsForTests, useEncounterSettings } from './settings';

beforeEach(() => {
  localStorage.clear();
  resetEncounterSettingsForTests();
});

describe('ajustes de qué se ve del rival', () => {
  test('de fábrica: los salvajes con todo; los entrenadores no se ven, y con «Ocultar» marcada', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      wild: { show: true, hidden: [] },
      trainer: { show: false, hidden: [], hideUnseen: true },
    });
  });

  test('lo guardado se lee dato a dato: lo que no cuadra vuelve al de fábrica', () => {
    expect(parseEncounterSettings({ wild: { show: false, hidden: ['ivs', 'nada', 'ivs'] }, trainer: { show: 'sí', hidden: 3, hideUnseen: false } })).toEqual({
      wild: { show: false, hidden: ['ivs'] },
      trainer: { show: false, hidden: [], hideUnseen: false },
    });
    expect(parseEncounterSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseEncounterSettings('basura')).toEqual(DEFAULT_SETTINGS);
    expect(parseEncounterSettings({ trainer: null })).toEqual(DEFAULT_SETTINGS);
  });

  test('sin nada guardado, los de fábrica', () => {
    const { result } = renderHook(() => useEncounterSettings());
    expect(result.current[0]).toEqual(DEFAULT_SETTINGS);
  });

  test('un JSON roto en lo guardado da los de fábrica', () => {
    localStorage.setItem(ENCOUNTER_STORAGE_KEY, '{roto');
    const { result } = renderHook(() => useEncounterSettings());
    expect(result.current[0]).toEqual(DEFAULT_SETTINGS);
  });

  test('un cambio se guarda en su clave y lo ven a la vez todos los que lo usan (el panel y la pestaña)', () => {
    const a = renderHook(() => useEncounterSettings());
    const b = renderHook(() => useEncounterSettings());
    const next = { ...DEFAULT_SETTINGS, trainer: { show: true, hidden: ['evs' as const], hideUnseen: true } };
    act(() => a.result.current[1](next));
    expect(b.result.current[0]).toEqual(next);
    expect(JSON.parse(localStorage.getItem(ENCOUNTER_STORAGE_KEY)!)).toEqual(next);
  });

  test('lo guardado se lee al empezar', () => {
    localStorage.setItem(ENCOUNTER_STORAGE_KEY, JSON.stringify({ wild: { show: false, hidden: [] } }));
    const { result } = renderHook(() => useEncounterSettings());
    expect(result.current[0].wild.show).toBe(false);
    expect(result.current[0].trainer).toEqual(DEFAULT_SETTINGS.trainer);
  });
});
