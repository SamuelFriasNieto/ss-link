import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync('src/renderer/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const radii = Array.from(css.matchAll(/border(?:-\w+){0,2}-radius:\s*([^;]+);/g), (m) => m[1]);

test('los radios salen de las variables --radius-*: así los de dentro siguen a los de fuera', () => {
  expect(radii.length).toBeGreaterThan(40);
  // Sin variables ni calc() solo quedan el círculo (50%) y las esquinas rectas (0).
  const loose = radii.filter((r) =>
    /\d/.test(
      r
        .replace(/(calc|max)\(.*var\(--radius-[\w-]+\).*\)/g, '')
        .replace(/var\(--radius-[\w-]+\)/g, '')
        .replace(/\b50%|\b0\b/g, ''),
    ),
  );
  expect(loose).toEqual([]);
});

test('todas las variables de radio que se usan están definidas', () => {
  const used = new Set(Array.from(css.matchAll(/var\((--radius-[\w-]+)/g), (m) => m[1]));
  expect(used.size).toBeGreaterThan(0);
  for (const name of used) expect(css, name).toMatch(new RegExp(`${name}:\\s*\\d+px;`));
});
