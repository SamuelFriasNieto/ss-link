import { parseRoomPeer, type PeerHello } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { isRoomCode, newRoomCode, normalizeRoomCode, parseClientMsg, parseServerMsg, roomUrl, versionVerdict } from './protocol';

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-gen4',
  versionId: 'soul-silver-es',
  label: 'Pokémon Edición Plata SoulSilver (España)',
  familyWire: 1,
  features: ['status-panel', 'friend-panel'],
};

const json = (x: unknown) => JSON.stringify(x);

describe('códigos de sala', () => {
  test('un código nuevo son 6 caracteres del alfabeto sin ambiguos, sin sesgo (descarta los bytes que no caben)', () => {
    let calls = 0;
    // 255 y 248 no caben en un múltiplo de 31 símbolos: se descartan y se piden más.
    const random = (n: number) => {
      calls++;
      return calls === 1 ? Uint8Array.from([255, 0, 1, 248, 2, 3].slice(0, n)) : Uint8Array.from([4, 30, 0, 0, 0, 0].slice(0, n));
    };
    expect(newRoomCode(random)).toBe('ABCDE9');
  });

  test('normaliza lo que escribe el jugador: mayúsculas, sin espacios ni guiones', () => {
    expect(normalizeRoomCode(' k7q-x2m ')).toBe('K7QX2M');
  });

  test('solo valen 6 caracteres del alfabeto (sin O, 0, I, 1 ni L)', () => {
    expect(isRoomCode('K7QX2M')).toBe(true);
    expect(isRoomCode('K7QX20')).toBe(false);
    expect(isRoomCode('K7QXIM')).toBe(false);
    expect(isRoomCode('K7QX2')).toBe(false);
    expect(isRoomCode('k7qx2m')).toBe(false);
  });

  test('la dirección de una sala lleva el código y la versión del protocolo', () => {
    expect(roomUrl('wss://salas.example.dev/', 'K7QX2M')).toBe('wss://salas.example.dev/rooms/K7QX2M?v=1');
    expect(roomUrl('ws://localhost:8787', 'K7QX2M')).toBe('ws://localhost:8787/rooms/K7QX2M?v=1');
  });
});

describe('versión del protocolo al conectar', () => {
  test('acepta la versión actual', () => {
    expect(versionVerdict('1')).toBeNull();
  });

  test('una app más antigua, o sin versión, debe actualizarse; una más nueva necesita un servidor más nuevo', () => {
    expect(versionVerdict('0')).toBe('client-too-old');
    expect(versionVerdict(null)).toBe('client-too-old');
    expect(versionVerdict('abc')).toBe('client-too-old');
    expect(versionVerdict('2')).toBe('server-too-old');
  });
});

describe('mensajes de la app al servidor', () => {
  test('entrar en la sala', () => {
    expect(parseClientMsg(json({ t: 'join', name: ' Samuel ', appVersion: '0.2.0' }))).toEqual({ t: 'join', name: 'Samuel', appVersion: '0.2.0' });
    expect(parseClientMsg(json({ t: 'join', name: '', appVersion: '0.2.0' }))).toBeNull();
    expect(parseClientMsg(json({ t: 'join', name: 'Samuel' }))).toBeNull();
    expect(parseClientMsg(json({ t: 'join', name: 'Samuel', appVersion: '0.2.0\u202E' }))).toBeNull();
  });

  test('anunciar o retirar el juego, quedándose solo con los campos conocidos', () => {
    expect(parseClientMsg(json({ t: 'game', hello: { ...hello, extra: 'x' } }))).toEqual({ t: 'game', hello });
    expect(parseClientMsg(json({ t: 'game', hello: null }))).toEqual({ t: 'game', hello: null });
  });

  test('rechaza anuncios mal formados o demasiado grandes', () => {
    expect(parseClientMsg(json({ t: 'game', hello: { ...hello, familyWire: '1' } }))).toBeNull();
    expect(parseClientMsg(json({ t: 'game', hello: { ...hello, features: Array(17).fill('x') } }))).toBeNull();
    expect(parseClientMsg(json({ t: 'game', hello: { ...hello, label: 'x'.repeat(81) } }))).toBeNull();
    expect(parseClientMsg(json({ t: 'game', hello: { ...hello, systemId: undefined } }))).toBeNull();
    expect(parseClientMsg(json({ t: 'game' }))).toBeNull();
  });

  test('enviar a un jugador o a todos por el canal de una funcionalidad', () => {
    expect(parseClientMsg(json({ t: 'send', to: '*', ch: 'friend-panel', msg: { v: 1 } }))).toEqual({ t: 'send', to: '*', ch: 'friend-panel', msg: { v: 1 } });
    expect(parseClientMsg(json({ t: 'send', to: 'p1', ch: 'friend-panel', msg: 0 }))).toEqual({ t: 'send', to: 'p1', ch: 'friend-panel', msg: 0 });
    expect(parseClientMsg(json({ t: 'send', to: '*', ch: 'friend-panel' }))).toBeNull();
    expect(parseClientMsg(json({ t: 'send', to: 3, ch: 'friend-panel', msg: 1 }))).toBeNull();
    expect(parseClientMsg(json({ t: 'send', to: 'p1\u202E', ch: 'friend-panel', msg: 1 }))).toBeNull();
    expect(parseClientMsg(json({ t: 'send', to: '*', ch: 'friend\u202E', msg: 1 }))).toBeNull();
  });

  test('ping, y nada más: lo desconocido o lo que no es JSON se descarta', () => {
    expect(parseClientMsg(json({ t: 'ping' }))).toEqual({ t: 'ping' });
    expect(parseClientMsg(json({ t: 'otra-cosa' }))).toBeNull();
    expect(parseClientMsg('{no es json')).toBeNull();
    expect(parseClientMsg(json(['join']))).toBeNull();
    expect(parseClientMsg(json(null))).toBeNull();
  });
});

describe('el servidor y los clientes validan igual', () => {
  test('todo join que acepta el servidor da un jugador que aceptan los clientes', () => {
    for (const name of ['Samuel', ' Ñandú ', '😀'.repeat(24), 'a b', 'x'.repeat(24)]) {
      for (const appVersion of ['0.2.0', 'x'.repeat(40), '1.0.0-beta+7']) {
        const join = parseClientMsg(json({ t: 'join', name, appVersion }));
        if (join?.t !== 'join') continue;
        expect(parseRoomPeer({ id: 'p1', name: join.name, appVersion: join.appVersion, game: null }), `${name} / ${appVersion}`).not.toBeNull();
      }
    }
  });
});

describe('mensajes del servidor a la app', () => {
  const peer = { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: hello };

  test('bienvenida, altas, cambios y bajas de jugadores', () => {
    expect(parseServerMsg(json({ t: 'welcome', you: 'p0', peers: [peer] }))).toEqual({ t: 'welcome', you: 'p0', peers: [peer] });
    expect(parseServerMsg(json({ t: 'peer-joined', peer: { ...peer, game: null } }))).toEqual({ t: 'peer-joined', peer: { ...peer, game: null } });
    expect(parseServerMsg(json({ t: 'peer-updated', peer }))).toEqual({ t: 'peer-updated', peer });
    expect(parseServerMsg(json({ t: 'peer-left', id: 'p1' }))).toEqual({ t: 'peer-left', id: 'p1' });
  });

  test('un jugador mal formado invalida el mensaje entero', () => {
    expect(parseServerMsg(json({ t: 'welcome', you: 'p0', peers: [{ ...peer, name: 7 }] }))).toBeNull();
    expect(parseServerMsg(json({ t: 'peer-joined', peer: { ...peer, game: { ...hello, features: 'x' } } }))).toBeNull();
  });

  test('mensajes de una funcionalidad, rechazos (también motivos que aún no conocemos) y pong', () => {
    expect(parseServerMsg(json({ t: 'msg', from: 'p1', ch: 'friend-panel', msg: { a: 1 } }))).toEqual({
      t: 'msg',
      from: 'p1',
      ch: 'friend-panel',
      msg: { a: 1 },
    });
    expect(parseServerMsg(json({ t: 'refused', reason: 'room-full' }))).toEqual({ t: 'refused', reason: 'room-full' });
    expect(parseServerMsg(json({ t: 'refused', reason: 'algo-nuevo' }))).toEqual({ t: 'refused', reason: 'algo-nuevo' });
    expect(parseServerMsg(json({ t: 'pong' }))).toEqual({ t: 'pong' });
    expect(parseServerMsg(json({ t: 'msg', from: 'p1', ch: 'friend-panel' }))).toBeNull();
    expect(parseServerMsg(json({ t: 'msg', from: 'p1\u202E', ch: 'friend-panel', msg: 1 }))).toBeNull();
    expect(parseServerMsg(json({ t: 'peer-left', id: 'p1\u202E' }))).toBeNull();
    expect(parseServerMsg('basura')).toBeNull();
  });
});
