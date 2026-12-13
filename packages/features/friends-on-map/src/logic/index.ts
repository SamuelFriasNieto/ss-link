// Amigos en el mapa (ADR 0028 y 0029): manda por la sala cómo se te ve en el mapa y pide al motor que ponga en el tuyo a
// los demás jugadores. Aquí se decide a quién; cuándo y cómo es seguro tocar el juego lo decide el motor.
import { type FeaturePlugin, isUnavailable, NETWORK, type RoomPeer, UI_BRIDGE } from '@ss-link/core';
import { type Actor, type Facing, OVERWORLD, parseWireActor, pokemonFamily, POSITION, toWireActor, WIRE_PROTOCOL, type WireActor } from '@ss-link/family-pokemon';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';

export const FRIENDS_ON_MAP_ID = 'friends-on-map';
/** Versión de los mensajes de esta funcionalidad. */
const MESSAGE_VERSION = 1;
/** Entre un envío y otro pasan al menos estos fotogramas (15 por segundo): la sala tiene un límite para todos los canales. */
const SEND_EVERY_FRAMES = 4;
/** Sin `OVERWORLD`, cada cuánto se lee la posición de la partida, que cuesta más. */
const POSITION_EVERY_FRAMES = 10;

/** `actor` es null si no hay que dibujar a ese jugador. */
interface ActorMessage {
  v: typeof MESSAGE_VERSION;
  actor: WireActor | null;
}

/** Lo que manda otro jugador; si no se entiende, como si pidiera que no se le dibuje. */
function parseActor(x: unknown): WireActor | null {
  const msg = x as Partial<ActorMessage> | null;
  return typeof msg === 'object' && msg !== null && msg.v === MESSAGE_VERSION ? parseWireActor(msg.actor) : null;
}

const compatible = ({ game }: RoomPeer) =>
  game !== null && game.features.includes(FRIENDS_ON_MAP_ID) && game.familyId === pokemonFamily.id && game.familyWire === WIRE_PROTOCOL;

export const friendsOnMapLogic: FeaturePlugin = {
  kind: 'feature',
  id: FRIENDS_ON_MAP_ID,
  name: 'Amigos en el mapa',
  requires: [OVERWORLD],
  requiresPorts: [UI_BRIDGE, NETWORK],
  activate(ctx) {
    const ui = ctx.ports.get(UI_BRIDGE)!.channel<FriendsOnMapMsg | FriendsOnMapRequest>(FRIENDS_ON_MAP_ID);
    const net = ctx.ports.get(NETWORK)!;
    const channel = net.channel(FRIENDS_ON_MAP_ID);
    const overworld = ctx.capabilities.get(OVERWORLD);
    if (isUnavailable(overworld)) throw new Error(overworld.reason); // `requires` ya lo comprueba

    let enabled = false;
    let mine: ActorMessage | null = null;
    let mineJson = '';
    let sentJson = '';
    let lastSent = -Infinity;
    /** Los jugadores con los que se puede, y el personaje de quien lo haya mandado. */
    const friends = new Map<string, { name: string; actor: WireActor | null }>();
    let state: FriendsOnMapMsg = { seen: [], reason: null };

    /** En una versión que no se reconoce: se sabe dónde estás, pero no cómo se te ve. */
    let lastPlace: Actor | null = null;
    const fromPosition = (): Actor | null => {
      const reader = ctx.capabilities.get(POSITION);
      const at = isUnavailable(reader) ? reader : reader.read();
      if (isUnavailable(at)) return null;
      let facing: Facing = lastPlace?.facing ?? 'down';
      if (lastPlace && lastPlace.mapId === at.mapId) {
        const [dx, dy] = [at.x - lastPlace.x, at.y - lastPlace.y];
        if (dx !== 0) facing = dx > 0 ? 'right' : 'left';
        else if (dy !== 0) facing = dy > 0 ? 'down' : 'up';
      }
      return (lastPlace = { world: at.world, mapId: at.mapId, x: at.x, y: at.y, outdoors: false, facing, look: 'boy', pace: 'walk' });
    };

    const setMine = (actor: Actor | null) => {
      mine = { v: MESSAGE_VERSION, actor: actor && toWireActor(actor) };
      mineJson = JSON.stringify(mine);
    };

    const publish = (next: FriendsOnMapMsg) => {
      if (JSON.stringify(next) === JSON.stringify(state)) return;
      state = next;
      ui.post(state);
    };

    const meet = (peers: RoomPeer[]) => {
      const able = peers.filter(compatible);
      const ids = new Set(able.map((p) => p.id));
      for (const id of [...friends.keys()]) if (!ids.has(id)) friends.delete(id);
      for (const { id, name } of able) {
        const known = friends.get(id);
        friends.set(id, { name, actor: known?.actor ?? null });
        if (!known && mine) channel.send(id, mine);
      }
    };

    /** Un fotograma: el juego se atiende siempre, aunque no haya a quién enseñar, para que el motor limpie los restos. */
    const step = (frame: number) => {
      const self = overworld.self();
      if (isUnavailable(self)) {
        const place = frame % POSITION_EVERY_FRAMES === 0 ? fromPosition() : null;
        if (place) setMine(place);
      } else if (self !== 'away') setMine(self === 'hidden' ? null : self); // fuera del mapa, sigues donde estabas
      if (mine && mineJson !== sentJson && frame - lastSent >= SEND_EVERY_FRAMES) {
        channel.send('*', mine);
        [sentJson, lastSent] = [mineJson, frame];
      }

      const wanted = new Map<string, Actor>();
      if (enabled) for (const [id, { actor }] of friends) if (actor) wanted.set(id, actor);
      const seen = overworld.show(wanted).map((id) => friends.get(id)?.name ?? '');
      publish({ seen, reason: isUnavailable(self) ? self.reason : null });
    };

    const subs = [
      net.onPeers(meet),
      channel.on((from, msg) => {
        const friend = friends.get(from);
        if (friend) friend.actor = parseActor(msg);
      }),
      ui.on((m) => {
        if (typeof m !== 'object' || m === null || !('enabled' in m)) return;
        enabled = m.enabled === true;
        ui.post(state); // puede acabar de montarse: el estado actual, aunque no haya cambiado
      }),
      ctx.events.on('frame', step),
    ];
    meet(net.peers());
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
