import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { consecutiveBlockingRounds, latestReport, reportFor } from './reviews.mjs';

/** Carpeta de informes; cada informe con una fecha creciente para fijar el orden. */
function reviews(list) {
  const dir = join(mkdtempSync(join(tmpdir(), 'sslink-reviews-')), 'reviews');
  mkdirSync(dir);
  list.forEach((r, i) => {
    const file = join(dir, `${r.tree}.md`);
    writeFileSync(file, `---\ntree: ${r.tree}\nbase: ${r.base}\nround: ${r.round}\nblocking: ${r.blocking}\n---\n\n## Críticos\n\nNinguno.\n`);
    const t = new Date(2026, 11, 7, 10, i);
    utimesSync(file, t, t);
  });
  return dir;
}

describe('informes de revisión', () => {
  test('reportFor encuentra el informe de una huella', () => {
    const dir = reviews([{ tree: 'T1', base: 'B', round: 1, blocking: false }, { tree: 'T2', base: 'T1', round: 1, blocking: true }]);
    expect(reportFor(dir, 'T2')).toMatchObject({ tree: 'T2', base: 'T1', blocking: true, round: 1 });
    expect(reportFor(dir, 'T9')).toBeNull();
  });

  test('latestReport es el más reciente', () => {
    const dir = reviews([{ tree: 'T1', base: 'B', round: 1, blocking: false }, { tree: 'T2', base: 'T1', round: 1, blocking: false }]);
    expect(latestReport(dir)?.tree).toBe('T2');
  });

  test('sin carpeta no hay informes', () => {
    expect(latestReport(join(tmpdir(), 'no-existe-sslink'))).toBeNull();
    expect(consecutiveBlockingRounds(join(tmpdir(), 'no-existe-sslink'))).toBe(0);
  });

  test('cuenta las rondas bloqueantes seguidas desde la última aprobada', () => {
    const dir = reviews([
      { tree: 'T1', base: 'B', round: 1, blocking: true },
      { tree: 'T2', base: 'T1', round: 1, blocking: false },
      { tree: 'T3', base: 'T2', round: 1, blocking: true },
      { tree: 'T4', base: 'T3', round: 2, blocking: true },
    ]);
    expect(consecutiveBlockingRounds(dir)).toBe(2);
  });

  test('un informe sin frontmatter válido se ignora', () => {
    const dir = reviews([{ tree: 'T1', base: 'B', round: 1, blocking: false }]);
    writeFileSync(join(dir, 'roto.md'), 'sin frontmatter');
    expect(latestReport(dir)?.tree).toBe('T1');
  });
});
