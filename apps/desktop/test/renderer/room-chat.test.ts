import type { RoomState } from '@ss-link/adapter-network-websocket';
import type { Disposable, RoomPeer } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import {
  CHAT_BURST,
  CHAT_BURST_MS,
  CHAT_CHANNEL,
  CHAT_MAX_CHARS,
  CHAT_MAX_LINES,
  cleanChatText,
  fitChatText,
  parseChatMsg,
  RoomChat,
  type ChatRoom,
} from '../../src/renderer/room-chat';

describe('cleanChatText', () => {
  test('quita los espacios de los extremos y deja los emojis', () => {
    expect(cleanChatText('  hola 👋🔥 ')).toBe('hola 👋🔥');
  });

  test('vacío, solo espacios o algo que no es texto no vale', () => {
    expect(cleanChatText('')).toBeNull();
    expect(cleanChatText('   ')).toBeNull();
    expect(cleanChatText(42)).toBeNull();
    expect(cleanChatText(null)).toBeNull();
  });

  test(`como mucho ${CHAT_MAX_CHARS} caracteres (un emoji cuenta como uno)`, () => {
    expect(cleanChatText('a'.repeat(CHAT_MAX_CHARS))).toBe('a'.repeat(CHAT_MAX_CHARS));
    expect(cleanChatText('a'.repeat(CHAT_MAX_CHARS + 1))).toBeNull();
    expect(cleanChatText('😀'.repeat(CHAT_MAX_CHARS))).toBe('😀'.repeat(CHAT_MAX_CHARS));
  });

  test('quita los caracteres ocultos: controles, saltos de línea, anchura cero y dirección del texto', () => {
    expect(cleanChatText('a\u0000b\nc\u200Bd\u202Ee\u2028f')).toBe('abcdef');
  });

  test('un texto de solo caracteres ocultos no vale', () => {
    expect(cleanChatText('\u200B\u200D')).toBeNull();
  });

  test('los emojis compuestos siguen enteros', () => {
    for (const e of ['👨\u200D👩\u200D👧', '👩🏽\u200D💻', '❤\uFE0F\u200D🔥', '🏳\uFE0F\u200D🌈']) expect(cleanChatText(`x ${e} y`)).toBe(`x ${e} y`);
  });

  test('la unión de anchura cero fuera de un emoji se quita', () => {
    expect(cleanChatText('ho\u200Dla')).toBe('hola');
    expect(cleanChatText('😀\u200Da')).toBe('😀a');
  });
});

describe('parseChatMsg', () => {
  test('un mensaje válido da su texto limpio', () => {
    expect(parseChatMsg({ v: 1, text: ' hola 🎮 ' })).toEqual({ text: 'hola 🎮' });
  });

  test('otra versión, otra forma o un texto que no vale se descartan', () => {
    for (const m of [null, 'hola', [1], { v: 2, text: 'hola' }, { text: 'hola' }, { v: 1 }, { v: 1, text: '  ' }])
      expect(parseChatMsg(m), JSON.stringify(m)).toBeNull();
  });
});

const ana: RoomPeer = { id: 'a1', name: 'Ana', appVersion: '0.2.0', game: null };
const pablo: RoomPeer = { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: null };

/** La sala de mentira, con el orden real del cliente: al entrar, primero el estado y luego la lista. */
function fakeRoom() {
  const stateCbs = new Set<(s: RoomState) => void>();
  const peerCbs = new Set<(p: RoomPeer[]) => void>();
  const msgCbs = new Set<(from: string, ch: string, msg: unknown) => void>();
  const sent: { to: string; ch: string; msg: unknown }[] = [];
  const sub = <T>(set: Set<T>, cb: T): Disposable => (set.add(cb), { dispose: () => set.delete(cb) });
  let sendOk = true;
  const room: ChatRoom & { state: RoomState; peers: RoomPeer[] } = {
    state: { s: 'out' },
    peers: [],
    onState: (cb) => sub(stateCbs, cb),
    onPeers: (cb) => sub(peerCbs, cb),
    onMessage: (cb) => sub(msgCbs, cb),
    send: (to, ch, msg) => (sent.push({ to, ch, msg }), sendOk),
  };
  const setState = (s: RoomState) => ((room.state = s), stateCbs.forEach((cb) => cb(s)));
  const setPeers = (p: RoomPeer[]) => ((room.peers = p), peerCbs.forEach((cb) => cb(p)));
  return {
    room,
    sent,
    setState,
    setPeers,
    enter: (code: string, peers: RoomPeer[], you = 'me') => (setState({ s: 'in', code, you }), setPeers(peers)),
    message: (from: string, ch: string, msg: unknown) => msgCbs.forEach((cb) => cb(from, ch, msg)),
    failSends: () => void (sendOk = false),
  };
}

const at = new Date(2026, 11, 12, 14, 5);
const clock = () => at;

describe('RoomChat', () => {
  test('fuera de una sala está apagado y no envía', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    expect(chat.status).toBe('off');
    expect(chat.send('hola')).toBe('off');
    expect(r.sent).toEqual([]);
    expect(chat.lines).toEqual([]);
  });

  test('al entrar no anuncia a quien ya estaba', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.setState({ s: 'connecting', code: 'ABCDEF' });
    expect(chat.status).toBe('off');
    r.enter('ABCDEF', [ana, pablo]);
    expect(chat.status).toBe('live');
    expect(chat.lines).toEqual([]);
  });

  test('un mensaje que llega lleva la hora, el nombre de quien lo manda (según la sala) y el texto', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'hola 👋' });
    expect(chat.lines).toEqual([{ id: 1, kind: 'msg', at, name: 'Ana', text: 'hola 👋', mine: false, failed: false }]);
  });

  test('se descarta lo de otro canal, lo que no vale y lo de quien no está en la sala', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.message('a1', 'friend-panel', { v: 1, text: 'hola' });
    r.message('a1', CHAT_CHANNEL, { v: 1, text: '' });
    r.message('x9', CHAT_CHANNEL, { v: 1, text: 'hola' });
    expect(chat.lines).toEqual([]);
  });

  test('enviar manda el texto limpio a todos por el canal del chat y lo apunta como propio', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    expect(chat.send('  hola 🎮 ')).toBe('ok');
    expect(r.sent).toEqual([{ to: '*', ch: CHAT_CHANNEL, msg: { v: 1, text: 'hola 🎮' } }]);
    expect(chat.lines).toEqual([{ id: 1, kind: 'msg', at, text: 'hola 🎮', mine: true, failed: false }]);
  });

  test('un texto que no vale no se envía', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    expect(chat.send('   ')).toBe('empty');
    expect(r.sent).toEqual([]);
  });

  test('si la sala no lo puede enviar, queda marcado como no enviado', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.failSends();
    expect(chat.send('hola')).toBe('ok');
    expect(chat.lines[0]).toMatchObject({ mine: true, failed: true });
  });

  test('avisa de quien entra y de quien sale, con el nombre que tenía', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.setPeers([ana, pablo]);
    r.setPeers([pablo]);
    r.setPeers([{ ...pablo, game: null, appVersion: '0.3.0' }]); // cambiar otra cosa no se anuncia
    expect(chat.lines).toEqual([
      { id: 1, kind: 'joined', at, name: 'Pablo' },
      { id: 2, kind: 'left', at, name: 'Ana' },
    ]);
  });

  test('el nombre de un mensaje se queda aunque su autor se vaya', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'me voy' });
    r.setPeers([]);
    expect(chat.lines[0]).toMatchObject({ name: 'Ana', text: 'me voy' });
  });

  test('al reconectar a la misma sala se conservan los mensajes y no se anuncia a nadie de nuevo', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'hola' });
    r.setState({ s: 'reconnecting', code: 'ABCDEF', retryInMs: 1000 });
    r.setPeers([]);
    expect(chat.status).toBe('paused');
    expect(chat.send('¿hola?')).toBe('off');
    r.setState({ s: 'connecting', code: 'ABCDEF' });
    expect(chat.status).toBe('paused');
    r.enter('ABCDEF', [ana], 'me2');
    expect(chat.status).toBe('live');
    expect(chat.lines.map((l) => l.kind)).toEqual(['msg']);
  });

  test('al salir o al cambiar de sala se vacía', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'hola' });
    r.setState({ s: 'connecting', code: 'GHJKMN' });
    expect(chat.lines).toEqual([]);
    expect(chat.status).toBe('off'); // en una sala nueva no hay chat hasta estar dentro
    r.enter('GHJKMN', [ana]);
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'hola' });
    r.setState({ s: 'out' });
    expect(chat.lines).toEqual([]);
    expect(chat.status).toBe('off');
  });

  test('un rechazo lo apaga y lo vacía', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'hola' });
    r.setState({ s: 'refused', code: 'ABCDEF', reason: 'room-full' });
    expect(chat.status).toBe('off');
    expect(chat.lines).toEqual([]);
  });

  test(`guarda como mucho las ${CHAT_MAX_LINES} últimas líneas`, () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana]);
    for (let i = 0; i < CHAT_MAX_LINES + 5; i++) r.message('a1', CHAT_CHANNEL, { v: 1, text: `m${i}` });
    expect(chat.lines).toHaveLength(CHAT_MAX_LINES);
    expect(chat.lines[0]).toMatchObject({ text: 'm5' });
  });

  test('avisa de cada cambio y deja de escuchar a la sala al soltarlo', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    let changes = 0;
    chat.onChange(() => changes++);
    r.enter('ABCDEF', [ana]);
    const before = changes;
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'hola' });
    expect(changes).toBe(before + 1);
    chat.dispose();
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'otra' });
    expect(chat.lines).toHaveLength(1);
  });

  test('si ya está en la sala al crearlo, arranca encendido con esa lista', () => {
    const r = fakeRoom();
    r.room.state = { s: 'in', code: 'ABCDEF', you: 'me' };
    r.room.peers = [ana];
    const chat = new RoomChat(r.room, clock);
    expect(chat.status).toBe('live');
    r.message('a1', CHAT_CHANNEL, { v: 1, text: 'hola' });
    expect(chat.lines).toHaveLength(1);
  });
});

describe('cleanChatText y los sustitutos sueltos', () => {
  test('un sustituto UTF-16 suelto (medio emoji) se quita', () => {
    expect(cleanChatText('a' + String.fromCharCode(0xd83d) + 'b')).toBe('ab');
  });
});

describe('fitChatText', () => {
  test(`deja pasar hasta ${CHAT_MAX_CHARS} caracteres`, () => {
    expect(fitChatText('hola 👋')).toBe('hola 👋');
    expect(fitChatText('a'.repeat(CHAT_MAX_CHARS + 3))).toBe('a'.repeat(CHAT_MAX_CHARS));
  });

  test('cuenta los emojis como uno y nunca parte uno por la mitad', () => {
    expect(fitChatText('😀'.repeat(CHAT_MAX_CHARS + 1))).toBe('😀'.repeat(CHAT_MAX_CHARS));
    const family = '👨' + String.fromCharCode(0x200d) + '👩' + String.fromCharCode(0x200d) + '👧'; // 5 caracteres
    const fitted = fitChatText('a'.repeat(CHAT_MAX_CHARS - 3) + family);
    expect(fitted).toBe('a'.repeat(CHAT_MAX_CHARS - 3));
  });
});

describe('RoomChat y los nombres repetidos', () => {
  const ana2: RoomPeer = { id: 'b7c4e9f0', name: 'ana', appVersion: '0.2.0', game: null };
  const ana1: RoomPeer = { id: '3fa2d1c8', name: 'Ana', appVersion: '0.2.0', game: null };

  test('si dos jugadores se llaman igual (sin mirar mayúsculas ni tildes), cada uno lleva un trozo de su id', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana1, ana2]);
    r.message('3fa2d1c8', CHAT_CHANNEL, { v: 1, text: 'soy yo' });
    r.message('b7c4e9f0', CHAT_CHANNEL, { v: 1, text: 'no, yo' });
    expect(chat.lines.map((l) => 'name' in l && l.name)).toEqual(['Ana #3fa2', 'ana #b7c4']);
  });

  test('quien entra con un nombre que ya está se anuncia con su marca', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana1]);
    r.setPeers([ana1, ana2]);
    expect(chat.lines).toEqual([{ id: 1, kind: 'joined', at, name: 'ana #b7c4' }]);
  });

  test('un nombre único no lleva marca', () => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [ana1, { ...pablo, id: 'c0ffee00' }]);
    r.message('3fa2d1c8', CHAT_CHANNEL, { v: 1, text: 'hola' });
    expect(chat.lines[0]).toMatchObject({ name: 'Ana' });
  });

  test.each(['TU', 'you'])('quien se llama «Tú» en algún idioma (%s) siempre lleva marca, para no confundirse con los propios', (name) => {
    const r = fakeRoom();
    const chat = new RoomChat(r.room, clock);
    r.enter('ABCDEF', [{ ...pablo, id: 'dead0001', name }]);
    r.message('dead0001', CHAT_CHANNEL, { v: 1, text: 'hola' });
    expect(chat.lines[0]).toMatchObject({ name: `${name} #dead` });
  });
});

describe('RoomChat y el ritmo de envío', () => {
  test(`como mucho ${CHAT_BURST} mensajes cada ${CHAT_BURST_MS / 1000} s: el siguiente no se envía ni se apunta`, () => {
    const r = fakeRoom();
    let t = at.getTime();
    const chat = new RoomChat(r.room, () => new Date(t));
    r.enter('ABCDEF', [ana]);
    for (let i = 0; i < CHAT_BURST; i++) expect(chat.send(`m${i}`)).toBe('ok');
    expect(chat.send('uno más')).toBe('too-fast');
    expect(r.sent).toHaveLength(CHAT_BURST);
    expect(chat.lines).toHaveLength(CHAT_BURST);
    t += CHAT_BURST_MS;
    expect(chat.send('ya')).toBe('ok');
    expect(r.sent).toHaveLength(CHAT_BURST + 1);
  });
});

describe('RoomChat y un reloj que se atrasa', () => {
  test('si la hora del sistema va hacia atrás, el ritmo de envío no se queda bloqueado', () => {
    const r = fakeRoom();
    let t = at.getTime();
    const chat = new RoomChat(r.room, () => new Date(t));
    r.enter('ABCDEF', [ana]);
    for (let i = 0; i < CHAT_BURST; i++) chat.send(`m${i}`);
    t -= 60 * 60 * 1000; // el reloj se atrasa una hora
    expect(chat.send('sigo aquí')).toBe('ok');
  });
});
