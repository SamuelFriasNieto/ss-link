import type { PeerHello } from '@ss-link/core';
import { beforeEach, describe, expect, test } from 'vitest';
import { RoomLogic, type Conn, type PeerState } from './room';

/** Una conexión de mentira: guarda lo que recibe y si se ha cerrado. */
class FakeConn implements Conn {
  got: unknown[] = [];
  closedWith: { code: number; reason: string } | null = null;
  peer: PeerState | null = null;
  refused = false;
  send(text: string) {
    this.got.push(JSON.parse(text));
  }
  close(code: number, reason: string) {
    this.closedWith = { code, reason };
  }
}

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-gen4',
  versionId: 'soul-silver-es',
  label: 'SoulSilver',
  familyWire: 1,
  features: ['friend-panel'],
};
const json = (x: unknown) => JSON.stringify(x);

let conns: FakeConn[];
let room: RoomLogic;
let clock: number;
let ids: number;

beforeEach(() => {
  conns = [];
  clock = 0;
  ids = 0;
  room = new RoomLogic(() => conns, { newId: () => `p${++ids}`, now: () => clock });
});

/** Abre una conexión con la versión dada (la actual por defecto). */
function connect(version: string | null = '1'): FakeConn {
  const c = new FakeConn();
  conns.push(c);
  room.open(c, version);
  return c;
}

/** Abre una conexión y se presenta. */
function joined(name: string): FakeConn {
  const c = connect();
  room.message(c, json({ t: 'join', name, appVersion: '0.2.0' }));
  return c;
}

function disconnect(c: FakeConn) {
  conns.splice(conns.indexOf(c), 1);
  room.close(c);
}

describe('RoomLogic: entrar', () => {
  test('al presentarse recibe su id y los que ya estaban; a ellos les llega el nuevo', () => {
    const samuel = joined('Samuel');
    expect(samuel.got).toEqual([{ t: 'welcome', you: 'p1', peers: [] }]);
    const pablo = joined(' Pablo ');
    expect(pablo.got).toEqual([{ t: 'welcome', you: 'p2', peers: [{ id: 'p1', name: 'Samuel', appVersion: '0.2.0', game: null }] }]);
    expect(samuel.got.at(-1)).toEqual({ t: 'peer-joined', peer: { id: 'p2', name: 'Pablo', appVersion: '0.2.0', game: null } });
  });

  test('los que aún no se han presentado no aparecen en las listas ni reciben nada', () => {
    const pending = connect();
    const samuel = joined('Samuel');
    expect(samuel.got).toEqual([{ t: 'welcome', you: 'p1', peers: [] }]);
    expect(pending.got).toEqual([]);
  });

  test('rechaza versiones del protocolo que no entiende, con el motivo', () => {
    const old = connect('0');
    expect(old.got).toEqual([{ t: 'refused', reason: 'client-too-old' }]);
    expect(old.closedWith).not.toBeNull();
    const future = connect('2');
    expect(future.got).toEqual([{ t: 'refused', reason: 'server-too-old' }]);
  });

  test('caben 8; el noveno es rechazado y los demás no se enteran', () => {
    const eight = Array.from({ length: 8 }, (_, i) => joined(`J${i}`));
    const before = eight[0].got.length;
    const ninth = connect();
    expect(ninth.got).toEqual([{ t: 'refused', reason: 'room-full' }]);
    expect(ninth.closedWith).not.toBeNull();
    expect(eight[0].got.length).toBe(before);
  });

  test('rechaza un nombre no válido y cualquier otra cosa antes de presentarse', () => {
    const noName = connect();
    room.message(noName, json({ t: 'join', name: '   ', appVersion: '0.2.0' }));
    expect(noName.got).toEqual([{ t: 'refused', reason: 'bad-name' }]);
    expect(noName.closedWith).not.toBeNull();

    const rude = connect();
    room.message(rude, json({ t: 'send', to: '*', ch: 'x', msg: 1 }));
    expect(rude.got).toEqual([{ t: 'refused', reason: 'bad-message' }]);
    expect(rude.closedWith).not.toBeNull();
  });

  test('una segunda presentación se ignora', () => {
    const samuel = joined('Samuel');
    const pablo = joined('Pablo');
    room.message(samuel, json({ t: 'join', name: 'Otro', appVersion: '9' }));
    expect(samuel.peer?.name).toBe('Samuel');
    expect(pablo.got.at(-1)).toEqual({ t: 'welcome', you: 'p2', peers: [{ id: 'p1', name: 'Samuel', appVersion: '0.2.0', game: null }] });
  });
});

describe('RoomLogic: una conexión rechazada no entra nunca', () => {
  /** Lo que ve un jugador que ya estaba, y la conexión rechazada por cada motivo. */
  const cases: [string, () => FakeConn][] = [
    ['sala llena', () => (Array.from({ length: 7 }, (_, i) => joined(`J${i}`)), connect())],
    ['versión antigua', () => connect('0')],
    [
      'mensaje no válido',
      () => {
        const c = connect();
        room.message(c, json({ t: 'ping' }));
        return c;
      },
    ],
  ];

  test.each(cases)('tras un rechazo por %s, una presentación correcta no la deja entrar', (_why, rejected) => {
    const watcher = joined('Vigía');
    const c = rejected();
    const seen = watcher.got.length;
    room.message(c, json({ t: 'join', name: 'Colado', appVersion: '0.2.0' }));
    room.message(c, json({ t: 'send', to: '*', ch: 'x', msg: 1 }));
    expect(c.peer).toBeNull();
    expect(c.got).toHaveLength(1);
    expect(watcher.got.length).toBe(seen);
  });

  test('las conexiones rechazadas que aún no se han cerrado no ocupan sitio', () => {
    const eight = Array.from({ length: 8 }, (_, i) => joined(`J${i}`));
    connect(); // rechazada, pero el socket tarda en cerrarse
    disconnect(eight[0]);
    const late = connect();
    expect(late.got).toEqual([]);
    expect(late.closedWith).toBeNull();
  });

  test('un join con una versión de la app con caracteres ocultos se rechaza y nadie se entera', () => {
    const watcher = joined('Vigía');
    const seen = watcher.got.length;
    const c = connect();
    room.message(c, json({ t: 'join', name: 'Samuel', appVersion: '0.2.0\u202E' }));
    expect(c.got).toEqual([{ t: 'refused', reason: 'bad-message' }]);
    expect(c.peer).toBeNull();
    expect(watcher.got.length).toBe(seen);
  });

  test('un join con buen nombre pero sin versión de la app es un mensaje no válido, no un mal nombre', () => {
    const c = connect();
    room.message(c, json({ t: 'join', name: 'Samuel', appVersion: '' }));
    expect(c.got).toEqual([{ t: 'refused', reason: 'bad-message' }]);
  });
});

describe('RoomLogic: juego y mensajes', () => {
  test('el juego anunciado se guarda y les llega a los demás', () => {
    const samuel = joined('Samuel');
    const pablo = joined('Pablo');
    room.message(samuel, json({ t: 'game', hello }));
    const updated = { t: 'peer-updated', peer: { id: 'p1', name: 'Samuel', appVersion: '0.2.0', game: hello } };
    expect(pablo.got.at(-1)).toEqual(updated);
    expect(samuel.got.at(-1)).toEqual({ t: 'peer-joined', peer: { id: 'p2', name: 'Pablo', appVersion: '0.2.0', game: null } });
    expect(joined('Ana').got[0]).toEqual({ t: 'welcome', you: 'p3', peers: [updated.peer, { id: 'p2', name: 'Pablo', appVersion: '0.2.0', game: null }] });
  });

  test('a todos: les llega a los demás presentados, nunca al que lo envía', () => {
    const samuel = joined('Samuel');
    const pablo = joined('Pablo');
    const ana = joined('Ana');
    const pending = connect();
    room.message(samuel, json({ t: 'send', to: '*', ch: 'friend-panel', msg: { v: 1 } }));
    const msg = { t: 'msg', from: 'p1', ch: 'friend-panel', msg: { v: 1 } };
    expect(pablo.got.at(-1)).toEqual(msg);
    expect(ana.got.at(-1)).toEqual(msg);
    expect(samuel.got.some((m) => (m as { t: string }).t === 'msg')).toBe(false);
    expect(pending.got).toEqual([]);
  });

  test('a uno: solo le llega a ese; a un id que no existe, a nadie', () => {
    const samuel = joined('Samuel');
    const pablo = joined('Pablo');
    const ana = joined('Ana');
    const anaBefore = ana.got.length;
    room.message(samuel, json({ t: 'send', to: 'p2', ch: 'friend-panel', msg: 7 }));
    expect(pablo.got.at(-1)).toEqual({ t: 'msg', from: 'p1', ch: 'friend-panel', msg: 7 });
    expect(ana.got.length).toBe(anaBefore);
    const pabloBefore = pablo.got.length;
    room.message(samuel, json({ t: 'send', to: 'p99', ch: 'friend-panel', msg: 7 }));
    expect(pablo.got.length).toBe(pabloBefore);
  });

  test('descarta lo que no entiende, lo binario y lo que pasa de 16 KiB, sin echar a nadie', () => {
    const samuel = joined('Samuel');
    const pablo = joined('Pablo');
    const before = pablo.got.length;
    room.message(samuel, 'basura');
    room.message(samuel, new ArrayBuffer(8));
    room.message(samuel, json({ t: 'send', to: '*', ch: 'x', msg: 'ñ'.repeat(9000) })); // 18 000 bytes en UTF-8
    expect(pablo.got.length).toBe(before);
    expect(samuel.closedWith).toBeNull();
  });

  test('como mucho 40 mensajes por segundo y conexión: el resto se descarta', () => {
    const samuel = joined('Samuel');
    const pablo = joined('Pablo');
    const before = pablo.got.length;
    clock = 5000; // la presentación queda en otro segundo
    for (let i = 0; i < 50; i++) room.message(samuel, json({ t: 'send', to: '*', ch: 'x', msg: i }));
    expect(pablo.got.length - before).toBe(40);
    clock = 6000;
    room.message(samuel, json({ t: 'send', to: '*', ch: 'x', msg: 'otra vez' }));
    expect(pablo.got.at(-1)).toEqual({ t: 'msg', from: 'p1', ch: 'x', msg: 'otra vez' });
  });

  test('el ping no cuenta para el límite de mensajes: una funcionalidad con prisa no hace perder la conexión', () => {
    const samuel = joined('Samuel');
    joined('Pablo');
    clock = 5000;
    for (let i = 0; i < 40; i++) room.message(samuel, json({ t: 'send', to: '*', ch: 'x', msg: i }));
    room.message(samuel, json({ t: 'ping' }));
    expect(samuel.got.at(-1)).toEqual({ t: 'pong' });
  });

  test('responde al ping', () => {
    const samuel = joined('Samuel');
    room.message(samuel, json({ t: 'ping' }));
    expect(samuel.got.at(-1)).toEqual({ t: 'pong' });
  });
});

describe('RoomLogic: salir', () => {
  test('a los demás les llega la baja; la de alguien que no se presentó no se anuncia', () => {
    const samuel = joined('Samuel');
    const pablo = joined('Pablo');
    disconnect(pablo);
    expect(samuel.got.at(-1)).toEqual({ t: 'peer-left', id: 'p2' });
    const before = samuel.got.length;
    disconnect(connect());
    expect(samuel.got.length).toBe(before);
  });

  test('un envío a una conexión que falla no impide que les llegue a los demás', () => {
    const samuel = joined('Samuel');
    const broken = joined('Rota');
    const pablo = joined('Pablo');
    broken.send = () => {
      throw new Error('socket cerrado');
    };
    room.message(samuel, json({ t: 'send', to: '*', ch: 'x', msg: 1 }));
    expect(pablo.got.at(-1)).toEqual({ t: 'msg', from: 'p1', ch: 'x', msg: 1 });
  });
});
