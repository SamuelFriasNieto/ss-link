import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { lostSession, openSession, sessionFiles } from './session';

const files = sessionFiles(`prueba-${process.pid}`);
const write = (pid: number) => writeFileSync(files.session, JSON.stringify({ pid, players: [{ name: 'A', port: 1 }], shots: '' }));
beforeEach(() => void mkdirSync(files.dir, { recursive: true }));
afterEach(() => rmSync(files.dir, { recursive: true, force: true }));

/** Un número que ningún proceso tiene. */
const DEAD = 2 ** 30;

test('sin archivo no hay ninguna', () => {
  expect([openSession(files), lostSession(files)]).toEqual([null, null]);
});

test('con su proceso vivo, está abierta', () => {
  write(process.pid);
  expect(openSession(files)?.players).toEqual([{ name: 'A', port: 1 }]);
  expect(lostSession(files)).toBeNull();
});

test('con su proceso muerto no vale, pero sus ventanas pueden seguir ahí', () => {
  write(DEAD);
  expect(openSession(files)).toBeNull();
  expect(lostSession(files)?.players).toEqual([{ name: 'A', port: 1 }]);
});

test('cada copia del repositorio tiene la suya', () => {
  expect(sessionFiles('C:/a').dir).not.toBe(sessionFiles('C:/b').dir);
});
