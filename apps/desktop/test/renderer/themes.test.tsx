// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { THEMES } from '../../src/renderer/themes';
import { texts } from '../../src/texts';
import { ThemeTab } from '../../src/renderer/ThemeTab';

afterEach(cleanup);

test('hay ocho temas, claros y oscuros, y el primero es el de fábrica', () => {
  expect(THEMES.map((id) => texts.es.look.themes[id])).toEqual(['Noche', 'Plata', 'Carbón', 'Bosque', 'Uva', 'Papel', 'Cielo', 'Alto contraste']);
});

test('se ve cuál está puesto, y pulsar otro lo elige', () => {
  const onPick = vi.fn();
  render(<ThemeTab locale="es" theme="night" onPick={onPick} />);
  expect(screen.getByRole('button', { pressed: true }).textContent).toBe('Noche');
  fireEvent.click(screen.getByRole('button', { name: 'Papel' }));
  expect(onPick).toHaveBeenCalledWith('paper');
});

describe('los colores (style.css)', () => {
  const css = readFileSync('src/renderer/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const blockOf = (selector: string) => {
    const at = css.indexOf(selector);
    return at < 0 ? '' : css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  };
  const colors = (id: string) =>
    Object.fromEntries(Array.from(blockOf(`[data-theme='${id}']`).matchAll(/(--[\w-]+|color-scheme):\s*([^;]+);/g), (m) => [m[1], m[2]]));
  /** Los que cambian con claro u oscuro: light-dark(claro, oscuro). */
  const shared = Object.fromEntries(Array.from(css.matchAll(/(--[\w-]+):\s*light-dark\((#\w+),\s*(#\w+)\);/g), (m) => [m[1], { light: m[2], dark: m[3] }]));

  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };

  test.each(THEMES)('%s define los mismos colores que el de fábrica', (id) => {
    expect(Object.keys(colors('night')).length).toBeGreaterThan(8);
    if (id === 'high-contrast') {
      expect(Object.keys(colors('night')).every((key) => Object.hasOwn(colors(id), key))).toBe(true);
    } else {
      expect(Object.keys(colors(id)).sort()).toEqual(Object.keys(colors('night')).sort());
    }
  });

  test.each(THEMES)('%s: los textos se leen sobre todos los fondos', (id) => {
    const c = colors(id);
    const mode = c['color-scheme'] as 'light' | 'dark';
    const texts = {
      text: c['--text'],
      muted: c['--muted'],
      ...Object.fromEntries(['--warn', '--up', '--down', '--error-text', '--me'].map((n) => [n, c[n] ?? shared[n][mode]])),
    };
    for (const [name, text] of Object.entries(texts)) {
      for (const bg of ['--bg', '--panel', '--well']) expect(contrast(text, c[bg]), `${name} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(c['--text'], c['--control']), 'texto de los botones').toBeGreaterThanOrEqual(4.5);
    expect(contrast(c['--on-accent'], c['--accent']), 'texto del botón principal').toBeGreaterThanOrEqual(4.5);
  });

  test('alto contraste sobrescribe los colores compartidos', () => {
    expect(css.indexOf("[data-theme='high-contrast']")).toBeGreaterThan(css.lastIndexOf(':root'));
  });

  test('alto contraste alcanza al menos 7:1 en textos principales y fondos, y 3:1 en bordes', () => {
    const c = colors('high-contrast');
    for (const name of ['--text', '--muted', '--disabled', '--warn', '--iv', '--me', '--up', '--down', '--error-text', '--note-text', '--accent', '--nurse']) {
      for (const bg of ['--bg', '--panel', '--well']) expect(contrast(c[name], c[bg]), `${name} sobre ${bg}`).toBeGreaterThanOrEqual(7);
    }
    for (const bg of ['--bg', '--panel', '--well', '--control']) {
      expect(contrast(c['--border'], c[bg]), `borde sobre ${bg}`).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(c['--text'], c['--picked']), 'texto seleccionado').toBeGreaterThanOrEqual(7);
    expect(contrast(c['--track'] ?? c['--bg'], c['--panel']), 'fondo de las barras').toBeGreaterThanOrEqual(3);
    for (const hp of ['--hp-good', '--hp-low', '--hp-danger', '--iv'])
      expect(contrast(c[hp], c['--track'] ?? c['--bg']), `${hp} sobre la barra`).toBeGreaterThanOrEqual(3);
  });

  describe('alto contraste no depende del fondo, que es negro en todas partes', () => {
    /** Las reglas que solo valen con este tema, sin la de sus colores. */
    const rules = css
      .split('}')
      .map((rule) => rule.split('{'))
      .filter(([selector, body]) => body && /\[data-theme='high-contrast'\]\s/.test(selector));
    const withRule = (part: string, style: RegExp) => rules.some(([selector, body]) => selector.includes(part) && style.test(body));

    test.each([
      '.modal',
      '.popover',
      '#side section',
      '.mon-card',
      '.home-panel',
      '.update',
      '.error',
      "[role='alert']",
      '.choices label',
      '.mon-fields label',
    ])('%s tiene borde', (part) => {
      expect(withRule(part, /border: 1px solid var\(--border\)/)).toBe(true);
    });

    test('ningún :is() lleva un pseudoelemento: el navegador lo descartaría sin avisar', () => {
      for (const [selector] of rules) expect(selector).not.toMatch(/:is\([^{]*::[^{]*\)/);
    });

    test.each([':disabled', "[aria-disabled='true']"])('lo que no se puede usar (%s) no se ve igual que lo demás', (part) => {
      expect(withRule(part, /border-style: dashed/)).toBe(true);
    });

    test.each([".mon-card-tabs button[aria-pressed='true']", '.wild-mon[data-pinned]', '.wild-species[data-pinned]'])('se ve cuál está elegido: %s', (part) => {
      expect(withRule(part, /box-shadow: inset .*var\(--accent\)/)).toBe(true);
    });
  });

  test('el nombre de cada tipo de movimiento se lee sobre su color', () => {
    const types = Object.fromEntries(Array.from(css.matchAll(/--type-(\w+):\s*(#\w+);/g), (m) => [m[1], m[2]]));
    const { text, ...backgrounds } = types;
    expect(Object.keys(backgrounds)).toHaveLength(19); // Los 18 tipos de X e Y y el «???» de DS.
    expect(backgrounds).toHaveProperty('fairy');
    for (const [name, bg] of Object.entries(backgrounds)) expect(contrast(text, bg), name).toBeGreaterThanOrEqual(4.5);
  });

  test('fuera de los temas no quedan colores sueltos, salvo sobre la imagen del juego y las sombras', () => {
    const rest = css.split('}').filter((rule) => !/data-theme|:root/.test(rule.split('{')[0]));
    const loose = rest.filter((rule) => /#[0-9a-f]{3,8}\b|rgb\(/i.test((rule.split('{')[1] ?? '').replace(/box-shadow:[^;]+;/g, '')));
    expect(loose.map((r) => r.split('{')[0].trim())).toEqual([
      '#game > canvas',
      '#game .wide-sides',
      '#game:fullscreen',
      '#game .alert',
      '#game .notice',
      '#game .notice.failed',
      '.modal-backdrop',
    ]);
  });
});
