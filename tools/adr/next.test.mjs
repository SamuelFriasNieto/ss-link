import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import { fillTemplate, nextAdrPath } from './next.mjs';

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-adr-'));
  dirs.push(dir);
  return dir;
};

function repoWithAdrs(names) {
  const root = tempDir();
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
  expect(nextAdrPath(tempDir(), 'Primera')).toBe('docs/adr/0001-primera.md');
});

test('rellena la plantilla con el número, el título y la fecha, sin estado', () => {
  const template = readFileSync(fileURLToPath(new URL('../../docs/adr/0000-plantilla.md', import.meta.url)), 'utf8');
  const adr = fillTemplate(template, 'docs/adr/0056-usar-zustand.md', 'Usar Zustand', '2026-12-19');
  expect(adr).toMatch(/^# 0056\. Usar Zustand\n/);
  expect(adr).toContain('- Fecha: 2026-12-19');
  expect(adr).not.toMatch(/Estado|AAAA/);
});
