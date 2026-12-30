// Amigos en el mapa (ADR 0028, 0029, 0048 y 0049): manda por la sala cómo se te ve en el mapa, con tu Pokémon, y pide al
// motor que ponga en el tuyo a los demás jugadores. Lleva también los emotes y le dice a la interfaz dónde sale cada uno
// en la pantalla, para dibujarlos encima del juego. Aquí se decide a quién; cuándo y cómo es seguro tocar el juego lo
// decide el motor.
import { type FeaturePlugin, isUnavailable, NETWORK, type RoomPeer, UI_BRIDGE } from '@ss-link/core';
import {
  type Actor,
  type Facing,
  ON_SCREEN,
  OVERWORLD,
  parseWireActor,
  pokemonFamily,
  POSITION,
  type ScreenSpot,
  toWireActor,
  WIRE_PROTOCOL,
  type WireActor,
} from '@ss-link/family-pokemon';
import { type Emote, EMOTES, type FriendsOnMapMsg, type FriendsOnMapRequest, type Whereabouts } from '../messages';

export const FRIENDS_ON_MAP_ID = 'friends-on-map';
/** Los emotes van por su propio canal: una app anterior tomaría cualquier mensaje del del personaje por «no me dibujes». */
const EMOTE_CHANNEL = `${FRIENDS_ON_MAP_ID}.emote`;
/** Versión de los mensajes de esta funcionalidad. */
const MESSAGE_VERSION = 1;
/** Entre un envío y otro pasan al menos estos fotogramas (15 por segundo): la sala tiene un límite para todos los canales. */
const SEND_EVERY_FRAMES = 4;
/** Sin `OVERWORLD`, cada cuánto se lee la posición de la partida, que cuesta más. */
const POSITION_EVERY_FRAMES = 10;
/** Cuánto dura un emote, en ms. */
const EMOTE_MS = 2000;
/** Cuántos emotes se mandan por segundo como mucho; los demás solo los ves tú. */
const EMOTES_PER_SECOND = 4;
/** Cuánto tiene que durar un motivo para ir al aviso: el juego tarda un poco en arrancar, y eso no es un problema. */
const REASON_AFTER_MS = 3000;

/** `actor` es null si no hay que dibujar a ese jugador. */
interface ActorMessage {
  v: typeof MESSAGE_VERSION;
  actor: WireActor | null;
}

interface EmoteMessage {
  v: typeof MESSAGE_VERSION;
  emote: Emote;
}

/** Lo que manda otro jugador; si no se entiende, como si pidiera que no se le dibuje. */
function parseActor(x: unknown): WireActor | null {
  const msg = x as Partial<ActorMessage> | null;
  return typeof msg === 'object' && msg !== null && msg.v === MESSAGE_VERSION ? parseWireActor(msg.actor) : null;
}

function parseEmote(x: unknown): Emote | null {
  const msg = x as Partial<EmoteMessage> | null;
  return typeof msg === 'object' && msg !== null && msg.v === MESSAGE_VERSION && (EMOTES as readonly unknown[]).includes(msg.emote) ? msg.emote! : null;
}

const whole = ({ screen, x, y }: ScreenSpot): ScreenSpot => ({ screen, x: Math.round(x), y: Math.round(y) });

const compatible = ({ game }: RoomPeer) =>
  game !== null && game.features.includes(FRIENDS_ON_MAP_ID) && game.familyId === pokemonFamily.id && game.familyWire === WIRE_PROTOCOL;

/** Dónde está `them` respecto a `me`. En exteriores, las casillas siguen de una zona a otra, si son los mismos exteriores. */
function whereabouts(peer: RoomPeer, them: Actor | null, me: Actor | null): Whereabouts {
  if (!compatible(peer)) return peer.game ? { kind: 'game', game: peer.game.label } : { kind: 'unknown' };
  if (!them || !me) return { kind: 'unknown' };
  if (them.world !== me.world) return { kind: 'game', game: peer.game!.label };
  if (them.mapId !== me.mapId && !(them.outdoors && me.outdoors && them.area === me.area)) return { kind: 'map' };
  const [dx, dy] = [them.x - me.x, them.y - me.y];
  return { kind: 'near', tiles: Math.abs(dx) + Math.abs(dy), dx, dy };
}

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
    const emoteChannel = net.channel(EMOTE_CHANNEL);
    const overworld = ctx.capabilities.get(OVERWORLD);
    if (isUnavailable(overworld)) throw new Error(overworld.reason); // `requires` ya lo comprueba

    let mine: ActorMessage | null = null;
    let mineJson = '';
    let sentJson = '';
    let lastSent = -Infinity;
    /** Los jugadores de la sala, en orden de llegada, y el personaje de quien lo haya mandado. */
    const friends = new Map<string, { peer: RoomPeer; actor: WireActor | null }>();
    /** Los emotes que duran aún: hasta cuándo. */
    let myEmote: { emote: Emote; until: number } | null = null;
    const emotes = new Map<string, { emote: Emote; until: number }>();
    /** Cuándo se mandaron los últimos emotes. */
    let emotesSent: number[] = [];
    let state: FriendsOnMapMsg = { friends: [], spots: null, emotes: { self: null, friends: {} }, reason: null };
    let stateJson = JSON.stringify(state);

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
    /** Dónde te vio el juego por última vez, para la distancia a los demás mientras estás en un combate. */
    let lastSelf: Actor | null = null;
    /** Desde cuándo no se puede, o null si se puede. */
    let unableSince: number | null = null;

    const setMine = (actor: Actor | null) => {
      mine = { v: MESSAGE_VERSION, actor: actor && toWireActor(actor) };
      mineJson = JSON.stringify(mine);
    };

    const publish = (next: FriendsOnMapMsg) => {
      const json = JSON.stringify(next);
      if (json === stateJson) return;
      [state, stateJson] = [next, json];
      ui.post(state);
    };

    const meet = (peers: RoomPeer[]) => {
      const ids = new Set(peers.map((p) => p.id));
      for (const id of [...friends.keys()]) if (!ids.has(id)) friends.delete(id);
      for (const id of [...emotes.keys()]) if (!ids.has(id) || !compatible(peers.find((p) => p.id === id)!)) emotes.delete(id);
      for (const peer of peers) {
        const known = friends.get(peer.id);
        const able = compatible(peer);
        friends.set(peer.id, { peer, actor: able ? (known?.actor ?? null) : null });
        if (able && (!known || !compatible(known.peer)) && mine) channel.send(peer.id, mine);
      }
    };

    const emote = (key: unknown) => {
      if (typeof key !== 'number' || !Number.isInteger(key) || key < 1 || key > EMOTES.length) return;
      const now = Date.now();
      myEmote = { emote: EMOTES[key - 1], until: now + EMOTE_MS };
      emotesSent = emotesSent.filter((t) => now - t < 1000);
      if (emotesSent.length >= EMOTES_PER_SECOND) return;
      emotesSent.push(now);
      emoteChannel.send('*', { v: MESSAGE_VERSION, emote: myEmote.emote } satisfies EmoteMessage);
    };

    /** Un fotograma: el juego se atiende siempre, aunque no haya a quién enseñar, para que el motor limpie los restos. */
    const step = (frame: number) => {
      const self = overworld.self();
      if (isUnavailable(self)) {
        const place = frame % POSITION_EVERY_FRAMES === 0 ? fromPosition() : null;
        if (place) setMine(place);
      } else if (self !== 'away') setMine(self === 'hidden' ? null : self); // fuera del mapa, sigues donde estabas
      if (!isUnavailable(self) && typeof self === 'object') lastSelf = self;
      if (mine && mineJson !== sentJson && frame - lastSent >= SEND_EVERY_FRAMES) {
        channel.send('*', mine);
        [sentJson, lastSent] = [mineJson, frame];
      }

      const wanted = new Map<string, Actor>();
      for (const [id, { actor }] of friends) if (actor) wanted.set(id, actor);
      overworld.show(wanted);

      const now = Date.now();
      if (myEmote && myEmote.until <= now) myEmote = null;
      for (const [id, e] of emotes) if (e.until <= now) emotes.delete(id);
      const onScreen = ctx.capabilities.get(ON_SCREEN);
      const where = isUnavailable(onScreen) ? null : onScreen.where();
      const me = isUnavailable(self) ? lastPlace : lastSelf;
      unableSince = isUnavailable(self) ? (unableSince ?? now) : null;
      publish({
        friends: [...friends.values()].map(({ peer, actor }) => ({ id: peer.id, name: peer.name, where: whereabouts(peer, actor, me) })),
        // En píxeles enteros: lo que no cambia el dibujo no se manda a la ventana.
        spots: where && { self: where.self && whole(where.self), friends: Object.fromEntries([...where.friends].map(([id, s]) => [id, whole(s)])) },
        emotes: { self: myEmote?.emote ?? null, friends: Object.fromEntries([...emotes].map(([id, e]) => [id, e.emote])) },
        reason: isUnavailable(self) && unableSince !== null && now - unableSince >= REASON_AFTER_MS ? self.reason : null,
      });
    };

    const subs = [
      net.onPeers(meet),
      channel.on((from, msg) => {
        const friend = friends.get(from);
        if (friend && compatible(friend.peer)) friend.actor = parseActor(msg);
      }),
      emoteChannel.on((from, msg) => {
        const friend = friends.get(from);
        const e = parseEmote(msg);
        if (friend && compatible(friend.peer) && e) emotes.set(from, { emote: e, until: Date.now() + EMOTE_MS });
      }),
      ui.on((m) => {
        if (typeof m !== 'object' || m === null) return;
        if ('emote' in m) emote(m.emote);
        else if ('ready' in m) ui.post(state); // puede acabar de montarse: el estado actual, aunque no haya cambiado
      }),
      ctx.events.on('frame', step),
    ];
    meet(net.peers());
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
