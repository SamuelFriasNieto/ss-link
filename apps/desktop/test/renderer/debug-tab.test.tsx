// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DebugTab } from '../../src/renderer/DebugTab';
import { debugInfo } from '../../src/renderer/debug-info';
import { sessionOf } from './fake-engine';

afterEach(() => {
  cleanup();
  delete (navigator as { clipboard?: unknown }).clipboard;
});

const nothing = { version: '0.3.0', session: null, speed: 1, realSpeed: null, padName: null };
const game = sessionOf({
  level: 'code',
  features: [
    { id: 'status-panel', name: 'Tu equipo', available: true },
    { id: 'friends-on-map', name: 'Amigos en el mapa', available: false, reason: 'No hay mapa' },
    { id: 'friend-panel', name: 'Amigos', available: false },
  ],
  hello: { systemId: 'nds', familyId: 'pokemon', engineId: 'pokemon-gen4', versionId: 'soulsilver-es', label: 'SoulSilver', familyWire: 1, features: [] },
});

describe('debugInfo', () => {
  test('sin juego: la versión, que no hay juego y el mando', () => {
    expect(debugInfo(nothing)).toEqual([
      ['Versión de la app', '0.3.0'],
      ['Juego', 'Ninguno'],
      ['Mando', 'Ninguno'],
    ]);
  });

  test('mientras no se sabe la versión, lo dice', () => {
    expect(debugInfo({ ...nothing, version: null })).toContainEqual(['Versión de la app', 'Desconocida']);
  });

  test('con juego: qué es, cómo se ha reconocido, a cuánto va y qué funciona', () => {
    expect(debugInfo({ ...nothing, session: game, speed: 4, realSpeed: 3.2, padName: 'Xbox Controller' })).toEqual([
      ['Versión de la app', '0.3.0'],
      ['Juego', 'SoulSilver (IPGS)'],
      ['Reconocido', 'Por su código: versión sin comprobar'],
      ['Motor', 'pokemon-gen4 · soulsilver-es'],
      ['Velocidad', '4× (va a 3,2×)'],
      ['Resolución', '1×'],
      ['Tu equipo', 'Funciona'],
      ['Amigos en el mapa', 'No disponible: No hay mapa'],
      ['Amigos', 'No disponible'],
      ['Mando', 'Xbox Controller'],
    ]);
  });

  test('si el equipo no puede con la resolución pedida, lo dice', () => {
    expect(debugInfo({ ...nothing, session: { ...game, resolution: { wanted: 2, shown: 1 } } })).toContainEqual(['Resolución', '1× (este equipo no puede con 2×)']);
  });

  test.each([
    ['exact', 'Sí, versión comprobada'],
    ['prefix', 'Por el principio de su código: versión sin comprobar'],
    [null, 'No'],
  ] as const)('reconocido (%s)', (level, text) => {
    expect(debugInfo({ ...nothing, session: { ...game, level } })).toContainEqual(['Reconocido', text]);
  });

  test('sin motor ni velocidad medida, no se inventa nada', () => {
    const info = debugInfo({ ...nothing, session: sessionOf({ level: null }) });
    expect(info).toContainEqual(['Motor', 'Ninguno']);
    expect(info).toContainEqual(['Velocidad', '1×']);
  });
});

describe('pestaña Diagnóstico', () => {
  const clipboard = (writeText: (text: string) => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const copy = () => act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Copiar' })));

  test('enseña la información y la copia como texto, una línea por dato', async () => {
    const writeText = vi.fn(async () => {});
    clipboard(writeText);
    render(<DebugTab info={debugInfo(nothing)} />);
    expect(screen.getByText('Versión de la app').nextSibling!.textContent).toBe('0.3.0');
    await copy();
    expect(writeText).toHaveBeenCalledWith('Versión de la app: 0.3.0\nJuego: Ninguno\nMando: Ninguno');
    expect(screen.getByRole('status').textContent).toBe('Copiado');
  });

  test('si no se puede copiar, lo dice', async () => {
    clipboard(async () => Promise.reject(new Error('no')));
    render(<DebugTab info={debugInfo(nothing)} />);
    await copy();
    expect(screen.getByRole('status').textContent).toBe('No se ha podido copiar');
  });
});
