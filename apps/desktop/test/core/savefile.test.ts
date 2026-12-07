import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { SaveFile } from '../../src/core/savefile';

test('sin archivo no restaura nada', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-'));
  expect(new SaveFile(join(tmp, 'a.sav')).restoreInto(new Uint8Array(8))).toBe(false);
});

test('escribe solo si cambia y se puede restaurar', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-'));
  const s = new SaveFile(join(tmp, 'a.sav'));
  const mem = new Uint8Array(8);
  s.restoreInto(mem);
  mem[0] = 7;
  expect(s.flushIfChanged(mem)).toBe(true);
  expect(s.flushIfChanged(mem)).toBe(false);
  expect(existsSync(join(tmp, 'a.sav.tmp'))).toBe(false);

  const mem2 = new Uint8Array(8);
  expect(new SaveFile(join(tmp, 'a.sav')).restoreInto(mem2)).toBe(true);
  expect(mem2[0]).toBe(7);
});

test('flush escribe siempre (al cerrar)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-'));
  const s = new SaveFile(join(tmp, 'b.sav'));
  const mem = new Uint8Array(4);
  s.restoreInto(mem);
  s.flush(mem);
  expect(existsSync(join(tmp, 'b.sav'))).toBe(true);
});

test('crea la carpeta si no existe', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-'));
  const s = new SaveFile(join(tmp, 'sub', 'c.sav'));
  s.flush(new Uint8Array(2));
  expect(existsSync(join(tmp, 'sub', 'c.sav'))).toBe(true);
});
