import { afterEach, describe, expect, test, vi } from 'vitest';
import worker, { route, RoomObject, type HibernatableSocket, type RoomObjectState } from './worker';

/** Un socket de Cloudflare de mentira, con su attachment (lo que sobrevive a la hibernación). */
class FakeSocket implements HibernatableSocket {
  got: unknown[] = [];
  closed: { code?: number; reason?: string } | null = null;
  private attachment: string | null = null;
  send(text: string) {
    this.got.push(JSON.parse(text));
  }
  close(code?: number, reason?: string) {
    this.closed = { code, reason };
  }
  serializeAttachment(v: unknown) {
    const text = JSON.stringify(v); // Cloudflare lo copia: nunca se comparte el objeto
    if (new TextEncoder().encode(text).length > 2048) throw new Error('attachment demasiado grande');
    this.attachment = text;
  }
  deserializeAttachment(): unknown {
    return this.attachment === null ? null : JSON.parse(this.attachment);
  }
}

class FakeState implements RoomObjectState {
  sockets: FakeSocket[] = [];
  autoResponse: unknown = null;
  acceptWebSocket(ws: HibernatableSocket) {
    this.sockets.push(ws as FakeSocket);
  }
  getWebSockets() {
    return [...this.sockets];
  }
  setWebSocketAutoResponse(pair: unknown) {
    this.autoResponse = pair;
  }
}

const join = (name: string) => JSON.stringify({ t: 'join', name, appVersion: '0.2.0' });

afterEach(() => vi.unstubAllGlobals());

describe('RoomObject (Durable Object de una sala)', () => {
  test('el jugador presentado queda guardado en el attachment de su socket', () => {
    const state = new FakeState();
    const room = new RoomObject(state);
    const ws = new FakeSocket();
    room.accept(ws, '1');
    room.webSocketMessage(ws, join('Samuel'));
    expect(ws.got).toEqual([{ t: 'welcome', you: expect.any(String), peers: [] }]);
    expect(ws.deserializeAttachment()).toMatchObject({ name: 'Samuel', game: null });
  });

  test('tras hibernar, un objeto nuevo recupera a los jugadores desde los attachments', () => {
    const state = new FakeState();
    const before = new RoomObject(state);
    const samuel = new FakeSocket();
    const pablo = new FakeSocket();
    before.accept(samuel, '1');
    before.webSocketMessage(samuel, join('Samuel'));
    before.accept(pablo, '1');
    before.webSocketMessage(pablo, join('Pablo'));
    const samuelId = (samuel.got[0] as { you: string }).you;

    const after = new RoomObject(state); // Cloudflare lo reconstruye al despertar
    after.webSocketMessage(samuel, JSON.stringify({ t: 'send', to: '*', ch: 'friend-panel', msg: 1 }));
    expect(pablo.got.at(-1)).toEqual({ t: 'msg', from: samuelId, ch: 'friend-panel', msg: 1 });
  });

  test('al cerrarse un socket, la baja les llega a los demás y no al que se va', () => {
    const state = new FakeState();
    const room = new RoomObject(state);
    const samuel = new FakeSocket();
    const pablo = new FakeSocket();
    room.accept(samuel, '1');
    room.webSocketMessage(samuel, join('Samuel'));
    room.accept(pablo, '1');
    room.webSocketMessage(pablo, join('Pablo'));
    const pabloId = (pablo.got[0] as { you: string }).you;
    const pabloGot = pablo.got.length;
    room.webSocketClose(pablo); // Cloudflare aún lo puede listar
    expect(samuel.got.at(-1)).toEqual({ t: 'peer-left', id: pabloId });
    expect(pablo.got.length).toBe(pabloGot);
  });

  test('el rechazo sobrevive a la hibernación: tras despertar, la conexión rechazada sigue sin poder entrar', () => {
    const state = new FakeState();
    const watcher = new FakeSocket();
    const before = new RoomObject(state);
    before.accept(watcher, '1');
    before.webSocketMessage(watcher, join('Vigía'));
    const old = new FakeSocket();
    before.accept(old, '0');
    const seen = watcher.got.length;

    const after = new RoomObject(state);
    after.webSocketMessage(old, join('Colado'));
    expect(old.got).toEqual([{ t: 'refused', reason: 'client-too-old' }]);
    expect(watcher.got.length).toBe(seen);
  });

  test('al cerrarse, una conexión rechazada sigue marcada', () => {
    const state = new FakeState();
    const room = new RoomObject(state);
    const watcher = new FakeSocket();
    room.accept(watcher, '1');
    room.webSocketMessage(watcher, join('Vigía'));
    const old = new FakeSocket();
    room.accept(old, '0');
    room.webSocketClose(old);
    const seen = watcher.got.length;
    new RoomObject(state).webSocketMessage(old, join('Colado'));
    expect(old.got).toEqual([{ t: 'refused', reason: 'client-too-old' }]);
    expect(watcher.got.length).toBe(seen);
  });

  test('un jugador que se ha ido no vuelve a entrar con un mensaje tardío ni ocupa sitio, aunque Cloudflare aún lo liste', () => {
    const state = new FakeState();
    const room = new RoomObject(state);
    const watcher = new FakeSocket();
    room.accept(watcher, '1');
    room.webSocketMessage(watcher, join('Vigía'));
    const gone = new FakeSocket();
    room.accept(gone, '1');
    room.webSocketMessage(gone, join('Pablo'));
    room.webSocketClose(gone);
    const seen = watcher.got.length;
    room.webSocketMessage(gone, join('Pablo otra vez'));
    expect(watcher.got.length).toBe(seen);
    const others = Array.from({ length: 7 }, () => new FakeSocket());
    others.forEach((s, i) => (room.accept(s, '1'), room.webSocketMessage(s, join(`J${i}`))));
    expect(others.at(-1)!.got[0]).toMatchObject({ t: 'welcome' });
  });

  test('si el jugador no se puede guardar en el attachment, se le rechaza en vez de dejarlo a medias', () => {
    const state = new FakeState();
    const room = new RoomObject(state);
    const watcher = new FakeSocket();
    room.accept(watcher, '1');
    room.webSocketMessage(watcher, join('Vigía'));
    const seen = watcher.got.length;
    const forgetful = new FakeSocket();
    forgetful.serializeAttachment = () => {}; // no guarda nada
    room.accept(forgetful, '1');
    room.webSocketMessage(forgetful, join('Samuel'));
    expect(forgetful.got).toEqual([{ t: 'refused', reason: 'bad-message' }]);
    expect(watcher.got.length).toBe(seen);
  });

  test('un anuncio que no cabe en el attachment se ignora sin romper la sala', () => {
    const state = new FakeState();
    const room = new RoomObject(state);
    const samuel = new FakeSocket();
    const pablo = new FakeSocket();
    room.accept(samuel, '1');
    room.webSocketMessage(samuel, join('Samuel'));
    room.accept(pablo, '1');
    room.webSocketMessage(pablo, join('Pablo'));
    const seen = pablo.got.length;
    const huge = { systemId: 'nds', familyId: null, engineId: null, versionId: null, label: 'x', familyWire: null, features: Array.from({ length: 16 }, () => '😀'.repeat(40)) };
    expect(() => room.webSocketMessage(samuel, JSON.stringify({ t: 'game', hello: huge }))).not.toThrow();
    expect(pablo.got.length).toBe(seen);
    room.webSocketMessage(samuel, JSON.stringify({ t: 'send', to: '*', ch: 'x', msg: 1 }));
    expect(pablo.got.at(-1)).toMatchObject({ t: 'msg', msg: 1 });
  });

  test('una versión que no entiende se rechaza al aceptar el socket', () => {
    const room = new RoomObject(new FakeState());
    const ws = new FakeSocket();
    room.accept(ws, '7');
    expect(ws.got).toEqual([{ t: 'refused', reason: 'server-too-old' }]);
    expect(ws.closed).not.toBeNull();
  });

  test('responde a los ping sin despertar al objeto', () => {
    class Pair {
      constructor(
        readonly request: string,
        readonly response: string,
      ) {}
    }
    vi.stubGlobal('WebSocketRequestResponsePair', Pair);
    const state = new FakeState();
    new RoomObject(state);
    expect(state.autoResponse).toEqual(new Pair('{"t":"ping"}', '{"t":"pong"}'));
  });
});

describe('Worker', () => {
  const env = (forward: (r: Request) => Promise<Response>) => ({
    ROOMS: { idFromName: (name: string) => `id:${name}`, get: (id: unknown) => ({ fetch: (r: Request) => (gotId.push(id), forward(r)) }) },
  });
  let gotId: unknown[] = [];
  const req = (path: string, upgrade = true) =>
    new Request(`https://salas.example.dev${path}`, { headers: upgrade ? { Upgrade: 'websocket' } : {} });

  test('la raíz dice que está vivo; lo que no existe da 404; una sala sin WebSocket, 426', async () => {
    gotId = [];
    const e = env(async () => new Response('objeto'));
    expect((await worker.fetch(req('/', false), e)).status).toBe(200);
    expect((await worker.fetch(req('/otra'), e)).status).toBe(404);
    expect((await worker.fetch(req('/rooms/K7QX2M', false), e)).status).toBe(426);
    expect(gotId).toEqual([]);
  });

  test('un código no válido se rechaza por el propio WebSocket, con el motivo', async () => {
    const server = new FakeSocket() as FakeSocket & { accepted?: boolean; accept(): void };
    server.accept = () => void (server.accepted = true);
    const clientSide = new FakeSocket();
    class Pair {
      0 = clientSide;
      1 = server;
    }
    class UpgradeResponse {
      constructor(
        readonly body: unknown,
        readonly init: { status: number; webSocket: unknown },
      ) {}
    }
    vi.stubGlobal('WebSocketPair', Pair);
    vi.stubGlobal('Response', UpgradeResponse); // en Node no existe la respuesta 101
    const res = (await worker.fetch(req('/rooms/K7QX20'), env(async () => new Response('objeto')))) as unknown as UpgradeResponse;
    expect(res.init).toEqual({ status: 101, webSocket: clientSide });
    expect(server.accepted).toBe(true);
    expect(server.got).toEqual([{ t: 'refused', reason: 'bad-code' }]);
    expect(server.closed).not.toBeNull();
  });

  test('cada sala va a su Durable Object, por su código', async () => {
    gotId = [];
    const res = await worker.fetch(req('/rooms/K7QX2M?v=1'), env(async () => new Response('objeto')));
    expect(await res.text()).toBe('objeto');
    expect(gotId).toEqual(['id:K7QX2M']);
  });
});

describe('route', () => {
  const at = (path: string) => route(new URL(`https://salas.example.dev${path}`));

  test('una sala con código válido', () => {
    expect(at('/rooms/K7QX2M?v=1')).toEqual({ room: 'K7QX2M' });
  });

  test('un código no válido se rechaza; la raíz responde que está vivo; lo demás no existe', () => {
    expect(at('/rooms/K7QX20')).toEqual({ refuse: 'bad-code' });
    expect(at('/rooms/')).toEqual({ refuse: 'bad-code' });
    expect(at('/')).toEqual({ health: true });
    expect(at('/otra-cosa')).toEqual({ notFound: true });
  });
});
