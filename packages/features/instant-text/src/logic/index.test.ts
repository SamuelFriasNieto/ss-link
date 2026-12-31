import {
  CapabilityRegistry,
  type CoreEvents,
  EventBus,
  type Locale,
  PortRegistry,
  type SessionContext,
  STORAGE,
  type Storage,
  UI_BRIDGE,
  type UiBridge,
  unavailable,
} from '@ss-link/core';
import { INSTANT_TEXT, type InstantText } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { INSTANT_TEXT_KEY, instantTextLogic } from './index';

const flush = () => new Promise((r) => setTimeout(r, 0));
const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

function start({ saved, engine = true, broken = false, locale = 'es' }: { locale?: Locale; saved?: Uint8Array; engine?: boolean; broken?: boolean } = {}) {
  const posted: unknown[] = [];
  const asked: boolean[] = [];
  const stored = new Map<string, Uint8Array>(saved ? [[INSTANT_TEXT_KEY, saved]] : []);
  let answer: ReturnType<InstantText['apply']> = true;
  let hear: (m: unknown) => void = () => {};
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, {
    channel: () => ({ post: (m: unknown) => void posted.push(m), on: (cb: (m: never) => void) => ((hear = cb as typeof hear), { dispose() {} }) }),
  } as UiBridge);
  ports.set(STORAGE, {
    get: async (key: string) => {
      if (broken) throw new Error('disco');
      return stored.get(key) ?? null;
    },
    put: async (key: string, bytes: Uint8Array) => {
      if (broken) throw new Error('disco');
      stored.set(key, bytes);
    },
  } as unknown as Storage);
  const capabilities = new CapabilityRegistry();
  if (engine) capabilities.provide(INSTANT_TEXT, { apply: (on) => (asked.push(on), answer) }, 'engine');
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
  const plugin = instantTextLogic.activate(ctx);
  return { posted, asked, stored, plugin, send: (m: unknown) => hear(m), frame: () => events.emit('frame', 1), answers: (a: typeof answer) => (answer = a) };
}

test('de serie, apagado: también se le dice al juego, que puede venir de un estado con el cambio', async () => {
  const s = start();
  await flush();
  s.frame();
  expect(s.asked).toEqual([false]);
  s.send({ t: 'get' });
  expect(s.posted.at(-1)).toEqual({ on: false, reason: null });
});

test('lo elegido se aplica en cada fotograma, se enseña y se recuerda', async () => {
  const s = start();
  await flush();
  s.send({ t: 'set', on: true });
  s.frame();
  s.frame();
  expect(s.asked).toEqual([true, true]);
  expect(s.posted.at(-1)).toEqual({ on: true, reason: null });
  const again = start({ saved: s.stored.get(INSTANT_TEXT_KEY) });
  await flush();
  again.frame();
  expect(again.asked).toEqual([true]);
  expect(again.posted).toEqual([{ on: true, reason: null }]);
});

test('lo elegido antes de leer lo guardado manda', async () => {
  const s = start({ saved: json({ on: true }) });
  s.send({ t: 'set', on: false });
  await flush();
  s.frame();
  expect(s.asked).toEqual([false]);
});

test('lo guardado que no vale, o un disco que falla, es apagado, y elegirlo sirve para esta vez', async () => {
  for (const s of [start({ saved: json({ on: 'sí' }) }), start({ saved: json(null) }), start({ saved: new Uint8Array([1]) }), start({ broken: true })]) {
    await flush();
    s.frame();
    s.send({ t: 'set', on: true });
    await flush();
    s.frame();
    expect(s.asked).toEqual([false, true]);
  }
});

test('dice por qué no se puede, y solo cuando cambia', async () => {
  const none = start({ engine: false });
  none.frame();
  none.send({ t: 'get' });
  expect(none.posted.at(-1)).toEqual({ on: false, reason: 'Este juego no permite el texto instantáneo' });
  const s = start();
  await flush();
  s.posted.length = 0;
  s.answers(unavailable('No cabe'));
  s.frame();
  s.frame();
  expect(s.posted).toEqual([{ on: false, reason: 'No cabe' }]);
});

test('no hace caso a mensajes que no conoce, y al cerrar deja de pedirlo', async () => {
  const s = start();
  await flush();
  s.posted.length = 0;
  for (const m of [null, 3, {}, { t: 'otro' }, { t: 'set' }, { t: 'set', on: 1 }]) s.send(m);
  expect(s.posted).toEqual([]);
  if (s.plugin) s.plugin.dispose();
  s.frame();
  expect(s.asked).toEqual([]);
});

test('en inglés, el motivo sale en inglés', () => {
  const s = start({ engine: false, locale: 'en' });
  s.send({ t: 'get' });
  expect(s.posted.at(-1)).toEqual({ on: false, reason: "This game doesn't support instant text" });
});
