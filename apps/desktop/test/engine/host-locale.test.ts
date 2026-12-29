// Lo que el motor le dice al jugador, en el idioma de la app (ADR 0075).
import { expect, test } from 'vitest';
import { missingCoreMessage } from '../../src/engine/missing-core';
import { runEngineProcess, type ParentLike, type PortMainLike } from '../../src/engine/process';
import { setup } from './fakes';

test('el resultado de una orden de estados', async () => {
  const s = setup({ locale: 'en' });
  await s.host.handle({ t: 'load', romPath: 'juego.nds' });
  await s.host.handle({ t: 'state', action: 'load', slot: 2 });
  await s.host.handle({ t: 'state', action: 'save', slot: 2 });
  await s.host.handle({ t: 'state', action: 'undo' });
  expect(s.posted.filter((m) => m.t === 'state-done').map((m) => m.text)).toEqual(['Slot 2 is empty', 'State 2 saved', 'There is no load to undo']);
});

test('una ROM que no se reconoce', async () => {
  const s = setup({ locale: 'en' });
  await s.host.handle({ t: 'load', romPath: 'juego.zip' });
  expect(s.posted).toContainEqual({ t: 'error', message: 'No system recognizes this ROM' });
});

test('si falta el núcleo', () => {
  expect(missingCoreMessage('x.dll', { release: true, locale: 'en' })).toMatch(/^The emulator core is missing \(x\.dll\)/);
});

test('si el motor no se puede crear', async () => {
  let fromMain: (e: { data: unknown; ports: PortMainLike[] }) => void = () => {};
  const posted: unknown[] = [];
  const parent: ParentLike = { on: (_e, cb) => void (fromMain = cb), postMessage() {} };
  runEngineProcess(parent, () => {
    throw new Error('x');
  });
  fromMain({ data: { t: 'config', locale: 'en' }, ports: [] });
  fromMain({ data: { t: 'port' }, ports: [{ on() {}, start() {}, postMessage: (m) => posted.push(m) }] });
  fromMain({ data: { t: 'load', romPath: 'a.nds' }, ports: [] });
  await new Promise((r) => setTimeout(r, 0));
  expect(posted).toEqual([{ t: 'error', message: 'Engine error: x' }]);
});
