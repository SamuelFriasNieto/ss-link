import {
  CapabilityRegistry,
  EventBus,
  PortRegistry,
  UI_BRIDGE,
  unavailable,
  type CoreEvents,
  type Locale,
  type SessionContext,
  type Unavailable,
} from '@ss-link/core';
import { REPEL, type RepelMode } from '@ss-link/family-pokemon';
import { beforeEach, expect, test } from 'vitest';
import type { RepelMsg, RepelRequest } from '../messages';
import { repelLogic } from './index';

let can: true | Unavailable;
beforeEach(() => void (can = true));

function open({ offered = true, locale = 'es' as Locale } = {}) {
  const posted: RepelMsg[] = [];
  const asked: RepelMode[] = [];
  let ask: (m: RepelRequest) => void = () => {};
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as RepelMsg),
      on: (cb: (m: M) => void) => ((ask = cb as typeof ask), { dispose: () => (ask = () => {}) }),
    }),
  });
  const capabilities = new CapabilityRegistry();
  if (offered) capabilities.provide(REPEL, { apply: (mode) => (asked.push(mode), can) }, 'engine');
  const events = new EventBus<CoreEvents>();
  const ctx: SessionContext = {
    locale,
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'XXXX' }, systemId: 'nds' },
    match: null,
    capabilities,
    ports,
    events,
    memory: () => null,
  };
  const active = repelLogic.activate(ctx);
  return { posted, asked, ask: (m: unknown) => ask(m as RepelRequest), frame: () => events.emit('frame', 1), active };
}

test('empieza apagado: lo dice una vez y se lo pide al motor en cada fotograma', () => {
  const s = open();
  s.frame();
  s.frame();
  expect(s.asked).toEqual(['off', 'off']);
  expect(s.posted).toEqual([{ mode: 'off', reason: null }]);
});

test('lo elegido vale desde el siguiente fotograma', () => {
  const s = open();
  s.ask({ t: 'set', mode: 'all' });
  expect(s.posted.at(-1)).toEqual({ mode: 'all', reason: null });
  s.frame();
  s.ask({ t: 'set', mode: 'weak' });
  s.frame();
  expect(s.asked).toEqual(['all', 'weak']);
});

test('contesta cómo está, y no hace caso de lo que no entiende', () => {
  const s = open();
  s.ask({ t: 'set', mode: 'all' });
  for (const odd of [null, 'x', {}, { t: 'set', mode: 'más' }, { t: 'set' }]) s.ask(odd);
  s.ask({ t: 'get' });
  expect(s.posted.at(-1)).toEqual({ mode: 'all', reason: null });
});

test('si el motor dice que no, manda el motivo, y lo quita cuando se puede', () => {
  const s = open();
  can = unavailable('Esta versión no');
  s.frame();
  expect(s.posted.at(-1)).toEqual({ mode: 'off', reason: 'Esta versión no' });
  can = true;
  s.frame();
  expect(s.posted.at(-1)).toEqual({ mode: 'off', reason: null });
});

test('sin la capacidad, el motivo', () => {
  const s = open({ offered: false });
  s.frame();
  expect(s.posted).toEqual([{ mode: 'off', reason: 'Este juego no permite el repelente constante' }]);
});

test('al cerrarse deja de pedirlo', () => {
  const s = open();
  s.active.dispose();
  s.frame();
  expect(s.asked).toEqual([]);
});

test('en inglés, el motivo sale en inglés', () => {
  const s = open({ offered: false, locale: 'en' });
  s.frame();
  expect(s.posted).toEqual([{ mode: 'off', reason: "This game doesn't support the constant Repel" }]);
});
