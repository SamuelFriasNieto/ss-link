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
import { REMATCH, type Rematch } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { REMATCH_KEY, rematchLogic } from './index';

const flush = () => new Promise((r) => setTimeout(r, 0));
const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const FALKNER = { trainer: 20, leader: true };

function start({ saved, engine = true, broken = false, locale = 'es' }: { locale?: Locale; saved?: Uint8Array; engine?: boolean; broken?: boolean } = {}) {
  const posted: unknown[] = [];
  const updates: boolean[] = [];
  const answers: boolean[] = [];
  const stored = new Map<string, Uint8Array>(saved ? [[REMATCH_KEY, saved]] : []);
  let now: ReturnType<Rematch['update']> = null;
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
  if (engine) capabilities.provide(REMATCH, { update: (on) => (updates.push(on), now), answer: (yes) => void answers.push(yes) }, 'engine');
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
  const plugin = rematchLogic.activate(ctx);
  return { posted, updates, answers, stored, plugin, send: (m: unknown) => hear(m), frame: () => events.emit('frame', 1), says: (a: typeof now) => (now = a) };
}

test('de serie, apagada', async () => {
  const s = start();
  await flush();
  s.frame();
  expect(s.updates).toEqual([false]);
  s.send({ t: 'get' });
  expect(s.posted.at(-1)).toEqual({ on: false, reason: null, ask: null });
});

test('lo elegido se pide en cada fotograma y se recuerda para todas las partidas', async () => {
  const s = start();
  await flush();
  s.send({ t: 'set', on: true });
  s.frame();
  s.frame();
  expect(s.updates).toEqual([true, true]);
  const again = start({ saved: s.stored.get(REMATCH_KEY) });
  await flush();
  again.frame();
  expect(again.updates).toEqual([true]);
  expect(again.posted).toEqual([{ on: true, reason: null, ask: null }]);
});

test('la pregunta sale una vez, y se quita cuando ya no espera nadie', async () => {
  const s = start({ saved: json({ on: true }) });
  await flush();
  const before = s.posted.length;
  s.says({ ...FALKNER });
  s.frame();
  s.says({ ...FALKNER });
  s.frame();
  s.says(null);
  s.frame();
  s.frame();
  expect(s.posted.slice(before)).toEqual([
    { on: true, reason: null, ask: FALKNER },
    { on: true, reason: null, ask: null },
  ]);
});

test('la respuesta llega al motor; sin pregunta, no', async () => {
  const s = start({ saved: json({ on: true }) });
  await flush();
  s.send({ t: 'answer', yes: true });
  expect(s.answers).toEqual([]);
  s.says(FALKNER);
  s.frame();
  s.send({ t: 'answer', yes: 'sí' });
  s.send({ t: 'answer', yes: true });
  s.send({ t: 'answer', yes: false }); // un segundo clic
  expect(s.answers).toEqual([true]);
  expect(s.posted.at(-1)).toEqual({ on: true, reason: null, ask: null });
});

test('si el motor no puede, o no lo hay, dice por qué', async () => {
  const s = start();
  await flush();
  s.says(unavailable('Todavía no está hecho para este juego'));
  s.frame();
  expect(s.posted.at(-1)).toEqual({ on: false, reason: 'Todavía no está hecho para este juego', ask: null });
  const none = start({ engine: false });
  none.frame();
  none.send({ t: 'get' });
  expect(none.posted.at(-1)).toEqual({ on: false, reason: 'Este juego no permite la revancha', ask: null });
});

test('con el disco roto, o algo raro guardado, vale para esta vez', async () => {
  const s = start({ broken: true });
  await flush();
  s.send({ t: 'set', on: true });
  s.send({ t: 'set', on: 'no' });
  s.send(null);
  await flush();
  s.frame();
  expect(s.updates).toEqual([true]);
  const odd = start({ saved: json({ on: 'x' }) });
  await flush();
  odd.frame();
  expect(odd.updates).toEqual([false]);
});

test('lo elegido antes de leer lo guardado manda', async () => {
  const s = start({ saved: json({ on: true }) });
  s.send({ t: 'set', on: false });
  await flush();
  s.frame();
  expect(s.updates).toEqual([false]);
});

test('al cerrarse deja de pedir', () => {
  const s = start();
  s.plugin.dispose();
  s.frame();
  expect(s.updates).toEqual([]);
});

test('en inglés, el motivo sale en inglés', () => {
  const s = start({ engine: false, locale: 'en' });
  s.send({ t: 'get' });
  expect(s.posted.at(-1)).toEqual({ on: false, reason: "This game doesn't support rematches", ask: null });
});
