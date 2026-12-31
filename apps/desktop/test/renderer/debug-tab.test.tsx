// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { DebugTab } from '../../src/renderer/DebugTab';
import { debugInfo } from '../../src/renderer/debug-info';
import { sessionOf } from './fake-engine';

afterEach(() => {
  cleanup();
  delete (navigator as { clipboard?: unknown }).clipboard;
});

const nothing = { locale: 'es' as const, version: '0.3.0', session: null, speed: 1, realSpeed: null, padName: null };
const game = sessionOf({
  level: 'code',
  features: [
    { id: 'status-panel', name: 'Tu equipo', available: true },
    { id: 'friends-on-map', name: 'Amigos en el mapa', available: false, reason: 'No hay mapa' },
    { id: 'friend-panel', name: 'Panel de amigos', available: false },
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

  test('en un Mac dice también que lo es, y de qué commit sale: allí la app la compila cada uno (ADR 0081)', () => {
    expect(debugInfo({ ...nothing, mac: { commit: 'e83ea53c' } })).toContainEqual(['Versión de la app', '0.3.0 · macOS · e83ea53c']);
    expect(debugInfo({ ...nothing, mac: { commit: null } })).toContainEqual(['Versión de la app', '0.3.0 · macOS']);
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
      ['Panel de amigos', 'No disponible'],
      ['Mando', 'Xbox Controller'],
    ]);
  });

  test('si el equipo no puede con la resolución pedida, lo dice', () => {
    expect(debugInfo({ ...nothing, session: { ...game, resolution: { wanted: 2, shown: 1 } } })).toContainEqual([
      'Resolución',
      '1× (este equipo no puede con 2×)',
    ]);
  });

  test('con una consola que no la puede subir, la resolución es siempre 1×', () => {
    expect(debugInfo({ ...nothing, session: { ...game, resolution: null } })).toContainEqual(['Resolución', '1×']);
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
    render(<DebugTab onReport={() => {}} locale="es" info={debugInfo(nothing)} />);
    expect(screen.getByText('Versión de la app').nextSibling!.textContent).toBe('0.3.0');
    await copy();
    expect(writeText).toHaveBeenCalledWith('Versión de la app: 0.3.0\nJuego: Ninguno\nMando: Ninguno');
    expect(screen.getByRole('status').textContent).toBe('Copiado');
  });

  test('si no se puede copiar, lo dice', async () => {
    clipboard(async () => Promise.reject(new Error('no')));
    render(<DebugTab onReport={() => {}} locale="es" info={debugInfo(nothing)} />);
    await copy();
    expect(screen.getByRole('status').textContent).toBe('No se ha podido copiar');
  });
});

test.each([
  ['es', /cuál es, la versión de la app y si es el primero del día\. Si algo va mal: el error/],
  ['en', /which one it is, the app version and whether it's the first one that day\. If something goes wrong: the error/],
] as const)('cuenta qué envía la app (%s)', (locale, text) => {
  render(<DebugTab onReport={() => {}} locale={locale} info={[]} />);
  expect(screen.getByText(text)).toBeTruthy();
});

test.each([
  ['es', /^En un Mac, ss-link no envía estadísticas ni errores\./, /avisos anónimos/],
  ['en', /^On a Mac, ss-link doesn't send any statistics or errors\./, /anonymous notices/],
] as const)('en un Mac no envía nada, y lo dice (%s)', (locale, text, elsewhere) => {
  const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  onTestFinished(() => platform.mockRestore());
  render(<DebugTab onReport={() => {}} locale={locale} info={[]} />);
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByText(elsewhere)).toBeNull();
});

test.each([
  ['es', 'Avisar de un fallo en Discord'],
  ['en', 'Report a bug on Discord'],
] as const)('lleva a donde se cuentan los fallos (%s)', (locale, name) => {
  const onReport = vi.fn();
  render(<DebugTab locale={locale} info={[]} onReport={onReport} />);
  fireEvent.click(screen.getByRole('button', { name }));
  expect(onReport).toHaveBeenCalledOnce();
});

test('los botones van antes que la lista: con un juego abierto no cabe entera, y debajo no se verían', () => {
  render(<DebugTab onReport={() => {}} locale="es" info={debugInfo(nothing)} />);
  for (const button of screen.getAllByRole('button')) {
    expect(button.compareDocumentPosition(screen.getByText('Versión de la app')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});
