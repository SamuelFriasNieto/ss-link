// Los siete temas: que ninguno se deje un color y que los textos se lean (contraste de 4,5 o más).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { THEMES } from '../src/themes';

const css = readFileSync('src/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (selector: string) => {
  const at = css.indexOf(selector);
  return at < 0 ? '' : css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
};
const colors = (id: string) =>
  Object.fromEntries(Array.from(block(`[data-theme='${id}']`).matchAll(/(--[\w-]+|color-scheme):\s*([^;]+);/g), (m) => [m[1], m[2]]));

const luminance = (hex: string) => {
  const long = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(long.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const readable = (text: string, on: string, what: string) => expect(contrast(text, on), what).toBeGreaterThanOrEqual(4.5);

test('son los siete de la app, y se empieza por Noche', () => {
  expect(THEMES).toEqual(['night', 'silver', 'coal', 'forest', 'grape', 'paper', 'sky']);
});

describe.each(THEMES)('%s', (id) => {
  const c = colors(id);

  test('define los mismos colores que los demás', () => {
    expect(Object.keys(c).length).toBeGreaterThan(15);
    expect(Object.keys(c).sort()).toEqual(Object.keys(colors('night')).sort());
  });

  test('los textos de la página se leen, también los que van en oro y en plata', () => {
    for (const text of ['--ink', '--soft', '--gold-text', '--silver']) readable(c[text], c['--page'], text);
  });

  test('los de las ventanas y las tarjetas de la app, también', () => {
    for (const on of ['--bg', '--panel', '--well', '--control']) for (const text of ['--text', '--muted']) readable(c[text], c[on], `${text} sobre ${on}`);
    for (const text of ['--accent', '--up', '--down', '--gold-text']) readable(c[text], c['--panel'], text);
    readable(c['--on-accent'], c['--accent'], 'el botón principal');
  });
});

test('lo que va sobre el oro de la marca se lee', () => {
  const root = Object.fromEntries(Array.from(css.matchAll(/(--(?:on-)?brand[\w-]*):\s*(#\w+);/g), (m) => [m[1], m[2]]));
  for (const text of ['--on-brand', '--on-brand-soft']) readable(root[text], root['--brand'], text);
});

test('el nombre de cada tipo se lee sobre su color', () => {
  const types = Array.from(css.matchAll(/\.(water|ghost|poison|normal|psychic)\s*\{\s*--type:\s*(#\w+)/g), (m) => [m[1], m[2]]);
  expect(types).toHaveLength(5);
  for (const [name, color] of types) readable('#14161b', color, name);
});

test('cada tema tiene su muestra en el botón que lo elige', () => {
  for (const id of THEMES) expect(block(`[data-pick='${id}']`), id).toMatch(/--x:.*--y:/s);
});
