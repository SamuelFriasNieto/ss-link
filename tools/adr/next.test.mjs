import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { nextAdrPath } from './next.mjs';

function repoWithAdrs(names) {
  const root = mkdtempSync(join(tmpdir(), 'sslink-adr-'));
  mkdirSync(join(root, 'docs', 'adr'), { recursive: true });
  for (const n of names) writeFileSync(join(root, 'docs', 'adr', n), '# x\n');
  return root;
}

test('usa el número siguiente al mayor existente', () => {
  const root = repoWithAdrs(['0000-plantilla.md', '0001-a.md', '0003-c.md']);
  expect(nextAdrPath(root, 'Usar Zustand para el estado')).toBe('docs/adr/0004-usar-zustand-para-el-estado.md');
});

test('sin ADRs empieza en 0001 y quita tildes y eñes del nombre', () => {
  expect(nextAdrPath(repoWithAdrs([]), 'Decisión ñandú')).toBe('docs/adr/0001-decision-nandu.md');
});

test('solo la plantilla también empieza en 0001', () => {
  expect(nextAdrPath(repoWithAdrs(['0000-plantilla.md']), '¿Qué red?')).toBe('docs/adr/0001-que-red.md');
});

test('funciona aunque no exista la carpeta', () => {
  expect(nextAdrPath(mkdtempSync(join(tmpdir(), 'sslink-adr-')), 'Primera')).toBe('docs/adr/0001-primera.md');
});
