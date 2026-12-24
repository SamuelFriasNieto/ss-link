import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from 'vitest';
import { FONT_PACKAGE, FONTS } from '../../src/build/fonts';

const require = createRequire(import.meta.url);

test('los estilos usan justo las letras que la app lleva dentro, y todas existen', () => {
  const css = readFileSync('src/renderer/style.css', 'utf8');
  const used = Array.from(css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g), (m) => m[1]);
  expect(FONTS.length).toBeGreaterThan(0);
  expect(used.sort()).toEqual([...FONTS].sort());
  for (const file of FONTS) expect(existsSync(require.resolve(`${FONT_PACKAGE}/files/${file}`)), file).toBe(true);
});
