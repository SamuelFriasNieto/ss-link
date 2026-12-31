import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { listPackages } from '../layers/check.mjs';
import { checkNotes, readNotes } from './notes.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const names = listPackages(ROOT).map((p) => p.name);
const note = (changes) => ({ what: 'x', detail: 'y', packages: ['@ss-link/core'], date: '2026-12-30', sources: ['package.json'], ...changes });
const check = (changes) => checkNotes({ performance: [note(changes)], debt: [] }, ['@ss-link/core'], (path) => path === 'package.json');

describe('checkNotes', () => {
  test('una nota completa vale, también con una página como fuente', () => {
    expect(check({})).toEqual([]);
    expect(check({ sources: ['https://github.com/x/y/issues/1'] })).toEqual([]);
  });

  test('una nota que nombra un paquete que ya no existe se avisa', () => {
    expect(check({ packages: ['@ss-link/core', '@ss-link/old'] })).toEqual(["«x»: no existe el paquete '@ss-link/old'"]);
  });

  test('sin paquete, sin fecha, sin fuente o con una fuente que ya no está, tampoco vale', () => {
    expect(check({ packages: [] })).toEqual(['«x»: no dice de qué paquete es']);
    expect(check({ date: '30/12/2026' })).toEqual(["«x»: la fecha tiene que ser año-mes-día, y es '30/12/2026'"]);
    expect(check({ sources: [] })).toEqual(['«x»: no dice de dónde sale']);
    expect(check({ sources: ['docs/old.md'] })).toEqual(["«x»: no existe su fuente 'docs/old.md'"]);
  });
});

test('las notas de este repositorio nombran paquetes que existen, con su fecha y su fuente', () => {
  const notes = readNotes();
  expect(notes.performance.length + notes.debt.length).toBeGreaterThan(0);
  expect(checkNotes(notes, names)).toEqual([]);
});
