// Lo que rodea al motor en la app, sin ventana: el panel de amigos, que lleva los combates en pareja, y la sala por WebSocket.
import { type CoreEvents, type Disposable, EventBus, NETWORK, type PeerHello, PortRegistry, type SessionContext, STORAGE, UI_BRIDGE } from '@ss-link/core';
import { RoomClient } from '../../packages/adapters/network-websocket/src/client';
import { friendPanelLogic } from '../../packages/features/friend-panel/src/logic/index';
import type { FriendPanelMsg, FriendPanelRequest } from '../../packages/features/friend-panel/src/messages';

export interface App {
  /** Lo último que se enseña en el panel. */
  panel(): FriendPanelMsg | null;
  /** Lo que se contaría debajo de la pareja, todo. */
  news(): string[];
  click(request: FriendPanelRequest): void;
  frame(): void;
  join(code: string): void;
  leave(): void;
  /** Cuántos mensajes ha mandado en el segundo en que más. */
  busiest(): number;
}

export function openApp(ctx: { ports: PortRegistry; events: EventBus<CoreEvents> } & SessionContext, url: string, name: string, label: string): App {
  const client = new RoomClient({ serverUrl: url, appVersion: '0.0.0' });
  const sentAt: number[] = [];
  const hello: PeerHello = { systemId: 'nds', familyId: 'pokemon', engineId: 'pokemon-hgss', versionId: null, label, familyWire: 1, features: ['friend-panel'] };
  client.setGame(hello);
  ctx.ports.set(NETWORK, {
    peers: () => client.peers,
    onPeers: (cb) => client.onPeers(cb),
    channel: (id) => ({
      send: (to, msg) => void (client.send(to, id, msg) && sentAt.push(Date.now())),
      on: (cb): Disposable => client.onMessage((from, ch, msg) => ch === id && cb(from, msg)),
    }),
  });
  const files = new Map<string, Uint8Array>();
  ctx.ports.set(STORAGE, { get: async (k) => files.get(k) ?? null, put: async (k, v) => void files.set(k, v), savedAt: async () => null });
  let panel: FriendPanelMsg | null = null;
  const news: string[] = [];
  let toLogic: (m: unknown) => void = () => {};
  ctx.ports.set(UI_BRIDGE, {
    channel: <M>() => ({
      post: (m: M) => {
        if (!('friends' in (m as object))) return;
        panel = m as FriendPanelMsg;
        const now = panel.duo?.partner?.news;
        if (now && now !== news.at(-1)) news.push(now);
      },
      on: (cb: (m: M) => void) => ((toLogic = cb as (m: unknown) => void), { dispose() {} }),
    }),
  });
  friendPanelLogic.activate(ctx);
  let frames = 0;
  return {
    panel: () => panel,
    news: () => news,
    click: (request) => toLogic(request),
    frame: () => ctx.events.emit('frame', ++frames),
    join: (code) => client.join(code, name),
    leave: () => client.leave(),
    busiest: () => Math.max(0, ...sentAt.map((t, i) => sentAt.slice(i).filter((u) => u < t + 1000).length)),
  };
}
