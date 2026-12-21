// Los combates en pareja y el reparto de experiencia son un solo código para todas las versiones de HeartGold y
// SoulSilver (ADR 0038 y 0044): ni miran qué versión es ni llevan direcciones del juego, que se buscan por su huella.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const SRC = join(__dirname, '..', '..', 'packages', 'engines', 'pokemon-gen4', 'src');
const files = ['duo-battle', 'exp-share'].flatMap((dir) => readdirSync(join(SRC, dir)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => join(dir, f)));

test('hay algo que mirar', () => expect(files.length).toBeGreaterThan(2));

test.each(files)('%s no mira qué versión es ni lleva direcciones del juego', (file) => {
  const code = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  expect(code).not.toMatch(/versions|versionId|gameCode|sha1|IPG|IPK/);
  expect(code).not.toMatch(/0x02[0-3][0-9a-f]{5}/i);
});
