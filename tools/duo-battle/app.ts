// Lo que rodea al motor en la app, sin ventana: el panel de amigos, que lleva los combates en pareja, los amigos en el mapa y
// la sala por WebSocket.
import { type CoreEvents, type Disposable, EventBus, NETWORK, type PeerHello, PortRegistry, type SessionContext, STORAGE, UI_BRIDGE } from '@ss-link/core';
import { RoomClient } from '../../packages/adapters/network-websocket/src/client';
import { FRIEND_PANEL_ID, friendPanelLogic } from '../../packages/features/friend-panel/src/logic/index';
import { friendsOnMapLogic } from '../../packages/features/friends-on-map/src/logic/index';
import { packetsSent } from './stall';
import type { FriendPanelMessage, FriendPanelMsg, FriendPanelRequest } from '../../packages/features/friend-panel/src/messages';

export interface App {
  /** Lo último que se enseña en el panel. */
  panel(): FriendPanelMsg | null;
  /** Las notificaciones del panel de amigos, todas. */
  news(): string[];
  click(request: FriendPanelRequest): void;
  frame(): void;
  join(code: string): void;
  leave(): void;
  /** Cuántos mensajes ha mandado en el segundo en que más. */
  busiest(): number;
  /** Cuántos paquetes del combate ha mandado: si no sube, el combate no avanza. */
  packets(): number;
}

/** `onMap`: también los amigos en el mapa, como en la app (cada uno ve al otro como un personaje de su juego). */
export function openApp(
  ctx: { ports: PortRegistry; events: EventBus<CoreEvents> } & SessionContext,
  url: string,
  name: string,
  label: string,
  onMap = false,
): App {
  const client = new RoomClient({ serverUrl: url, appVersion: '0.0.0', locale: 'es' });
  const sentAt: number[] = [];
  let packets = 0;
  const hello: PeerHello = {
    systemId: ctx.rom.systemId,
    familyId: 'pokemon',
    engineId: ctx.match?.engineId ?? null,
    versionId: ctx.match?.versionId ?? null,
    label,
    familyWire: 1,
    features: ['friend-panel', ...(onMap ? ['friends-on-map'] : [])],
  };
  client.setGame(hello);
  ctx.ports.set(NETWORK, {
    peers: () => client.peers,
    onPeers: (cb) => client.onPeers(cb),
    channel: (id) => ({
      send: (to, msg) => {
        if (!client.send(to, id, msg)) return;
        sentAt.push(Date.now());
        packets = packetsSent(packets, id, msg);
      },
      on: (cb): Disposable => client.onMessage((from, ch, msg) => ch === id && cb(from, msg)),
    }),
  });
  const files = new Map<string, Uint8Array>();
  ctx.ports.set(STORAGE, { get: async (k) => files.get(k) ?? null, put: async (k, v) => void files.set(k, v), savedAt: async () => null });
  let panel: FriendPanelMsg | null = null;
  const news: string[] = [];
  let toLogic: (m: unknown) => void = () => {};
  ctx.ports.set(UI_BRIDGE, {
    channel: <M>(id: string) => ({
      post: (m: M) => {
        if (id !== FRIEND_PANEL_ID) return;
        const msg = m as FriendPanelMessage;
        if ('friends' in msg) panel = msg;
        else if ('notice' in msg) news.push(msg.notice);
      },
      on: (cb: (m: M) => void) => {
        if (id === FRIEND_PANEL_ID) toLogic = cb as (m: unknown) => void;
        return { dispose() {} };
      },
    }),
  });
  friendPanelLogic.activate(ctx);
  if (onMap) friendsOnMapLogic.activate(ctx);
  let frames = 0;
  return {
    panel: () => panel,
    news: () => news,
    click: (request) => toLogic(request),
    frame: () => ctx.events.emit('frame', ++frames),
    join: (code) => client.join(code, name),
    leave: () => client.leave(),
    packets: () => packets,
    busiest: () => Math.max(0, ...sentAt.map((t, i) => sentAt.slice(i).filter((u) => u < t + 1000).length)),
  };
}
