import {
  CapabilityRegistry,
  EventBus,
  PortRegistry,
  STORAGE,
  UI_BRIDGE,
  unavailable,
  type CoreEvents,
  type Locale,
  type SessionContext,
  type Storage,
  type Unavailable,
} from '@ss-link/core';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { EXP_SHARE, LEVEL_CAP, PARTY } from '@ss-link/family-pokemon';
import { beforeEach, expect, test } from 'vitest';
import type { ExpShareMsg, ExpShareRequest } from '../messages';
import { EXP_SHARE_KEY, expShareLogic } from './index';

let files: Map<string, Uint8Array>;
let can: true | Unavailable;
beforeEach(() => {
  files = new Map();
  can = true;
});
const settle = () => new Promise((r) => setTimeout(r, 0));
const saved = () => JSON.parse(new TextDecoder().decode(files.get(EXP_SHARE_KEY)));
const keep = (text: string) => files.set(EXP_SHARE_KEY, new TextEncoder().encode(text));

function open({
  locale = 'es' as Locale,
  level = (): number => 1,
  game = 'x',
  cap = false,
  offered = true,
  storage = { get: async (k) => files.get(k) ?? null, put: async (k, v) => void files.set(k, v), savedAt: async () => null } as Storage | null,
} = {}) {
  const posted: ExpShareMsg[] = [];
  const asked: number[] = [];
  let ask: (m: ExpShareRequest) => void = () => {};
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as ExpShareMsg),
      on: (cb: (m: M) => void) => ((ask = cb as typeof ask), { dispose: () => (ask = () => {}) }),
    }),
  });
  if (storage) ports.set(STORAGE, storage);
  const capabilities = new CapabilityRegistry();
  if (offered) capabilities.provide(EXP_SHARE, { share: (p) => (asked.push(p), can) }, 'engine');
  if (cap)
    capabilities.provide(
      PARTY,
      { read: () => ({ source: 'engine', mons: [partyMon({ level: level(), nickname: 'Poto', pid: 1, species: 158, hp: 12, maxHp: 12 })] }) },
      'engine',
    );
  if (cap)
    capabilities.provide(
      LEVEL_CAP,
      { apply: (offset) => (can !== true && offset !== null ? can : { leader: 'Pegaso', level: 13, limit: offset === null ? null : 13 + offset }) },
      'engine',
    );
  const events = new EventBus<CoreEvents>();
  const ctx: SessionContext = {
    locale,
    rom: { sha1: game, header: { title: 'T', gameCode: 'XXXX' }, systemId: 'nds' },
    match: null,
    capabilities,
    ports,
    events,
    memory: () => null,
  };
  const active = expShareLogic.activate(ctx);
  return { posted, asked, ask: (m: unknown) => ask(m as ExpShareRequest), frame: () => events.emit('frame', 1), active };
}

test('de fábrica está apagado, y se pide en cada fotograma', async () => {
  const s = open();
  s.frame();
  await settle();
  s.frame();
  expect(s.asked).toEqual([0, 0]);
  s.ask({ t: 'get' });
  expect(s.posted.at(-1)).toEqual({ percent: 0, reason: null });
});

test('lo elegido vale desde el siguiente fotograma y se recuerda en la siguiente sesión', async () => {
  const s = open();
  await settle();
  s.ask({ t: 'set', percent: 70 });
  s.frame();
  expect(s.asked).toEqual([70]);
  expect(s.posted.at(-1)).toEqual({ percent: 70, reason: null });
  expect(saved()).toEqual({ percent: 70 });

  const next = open(); // sin abrir Ajustes
  await settle();
  next.frame();
  expect(next.asked).toEqual([70]);
});

test('elegir antes de leer lo guardado gana', async () => {
  keep('{"percent":50}');
  const s = open();
  s.ask({ t: 'set', percent: 100 });
  await settle();
  s.frame();
  expect(s.asked).toEqual([100]);
});

test.each(['', 'null', '{"percent":55}', '{"percent":"50"}', '[]', '{'])('lo guardado que no vale cuenta como apagado: %s', async (text) => {
  keep(text);
  const s = open();
  await settle();
  s.frame();
  expect(s.asked).toEqual([0]);
});

test.each([{ t: 'set', percent: 55 }, { t: 'set', percent: '50' }, { t: 'set' }, null, 'x'])('lo que no se entiende no cambia nada: %j', async (m) => {
  const s = open();
  await settle();
  s.ask(m);
  s.frame();
  expect([s.asked, files.size]).toEqual([[0], 0]);
});

test('si en este juego no se puede, dice por qué, y una sola vez', async () => {
  can = unavailable('No hay sitio');
  const s = open();
  await settle();
  s.posted.length = 0;
  s.frame();
  s.frame();
  expect(s.posted).toEqual([{ percent: 0, reason: 'No hay sitio' }]);
});

test('con un juego que no lo ofrece, también', () => {
  const s = open({ offered: false });
  s.frame();
  s.ask({ t: 'get' });
  expect(s.posted.at(-1)?.reason).toBe('Este juego no permite repartir la experiencia');
});

test('sin almacenamiento, o si falla, vale para esta vez', async () => {
  const broken = { get: async () => Promise.reject(new Error('disco')), put: async () => Promise.reject(new Error('disco')), savedAt: async () => null };
  for (const storage of [null, broken]) {
    const s = open({ storage });
    s.ask({ t: 'set', percent: 60 });
    await settle();
    s.frame();
    expect(s.asked).toEqual([60]);
  }
});

test('al cerrar deja de pedirlo', async () => {
  const s = open();
  s.active.dispose();
  s.frame();
  expect(s.asked).toEqual([]);
});

test('el tope se recuerda por juego y rechaza desfases inválidos', async () => {
  const s = open({ cap: true });
  s.ask({ t: 'cap', offset: -10 });
  s.ask({ t: 'cap', offset: -51 });
  s.ask({ t: 'cap', offset: 1.5 });
  const a = open({ cap: true });
  const b = open({ cap: true, game: 'y' });
  await settle();
  a.frame();
  b.frame();
  expect(a.posted.at(-1)?.cap?.limit).toBe(3);
  expect(b.posted.at(-1)?.cap?.limit).toBeNull();
});

test('avisa solo la primera vez que se alcanza el tope', () => {
  let level = 2;
  const s = open({ cap: true, level: () => level });
  s.ask({ t: 'cap', offset: -10 });
  for (level of [2, 3, 2, 3]) for (let i = 0; i < 16; i++) s.frame();
  expect(s.posted.filter((m) => m.notice).map((m) => m.notice)).toEqual(['Poto ha llegado al tope de nivel (Nv. 3)']);
});

test('si falla la instalación del tope avisa una sola vez', () => {
  const s = open({ cap: true });
  s.frame();
  can = unavailable('Memoria ocupada');
  s.ask({ t: 'cap', offset: 0 });
  s.frame();
  s.frame();
  s.ask({ t: 'cap', offset: -3 });
  expect(s.posted.at(-1)?.cap?.offset).toBe(-3);
  expect(s.posted.filter((m) => m.failed)).toHaveLength(1);
  expect(s.posted.filter((m) => m.notice).map((m) => m.notice)).toEqual(['No se pudo aplicar el tope de nivel. Memoria ocupada']);
});

test('en inglés, el motivo y los avisos salen en inglés', () => {
  const none = open({ locale: 'en', offered: false });
  none.ask({ t: 'get' });
  expect(none.posted.at(-1)?.reason).toBe("This game doesn't support sharing Exp. Points");
  let level = 2;
  const s = open({ locale: 'en', cap: true, level: () => level });
  s.ask({ t: 'cap', offset: -10 });
  for (level of [2, 3]) for (let i = 0; i < 16; i++) s.frame();
  can = unavailable('Memory in use');
  s.frame();
  expect(s.posted.filter((m) => m.notice).map((m) => m.notice)).toEqual([
    'Poto has reached the level cap (Lv. 3)',
    "Couldn't apply the level cap. Memory in use",
  ]);
});
