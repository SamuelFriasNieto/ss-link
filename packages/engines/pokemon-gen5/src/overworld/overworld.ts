// Los amigos de la sala en el mapa de Blanco y Negro (ADR 0028): personajes de verdad del juego, que él mismo dibuja. Aquí se
// decide a quién crear, mover o quitar. A diferencia de la 4.ª generación, siguen en el mapa mientras se guarda: el juego
// tiene una marca para que un personaje no entre en la partida, y la llevan desde que existen.
import { MEMORY, type SessionContext, unavailable } from '@ss-link/core';
import type { Actor, ActorLook, ActorPace, Facing, FriendInteraction, OnScreen, Overworld, ScreenSpot } from '@ss-link/family-pokemon';
import { GameCaller, project, type Vec } from '@ss-link/system-nds';
import { program } from '../game';
import type { VersionData } from '../versions';
import { type Field, giveOrder, idAddress, isIdle, type MapCharacter, MARK, MORE, placeAt, positionAddress, TILE } from './field';
import { watchField } from './field-watch';
import { readMounts, riderAddress } from './mounts';
import { Room } from './room';
import { Talk } from './talk';
import { texts } from '../texts';

const FACINGS: Facing[] = ['up', 'down', 'left', 'right'];
const LOOKS: ActorLook[] = ['boy', 'girl'];
const { sprites: SPRITES } = program.map;

/** Órdenes del juego, las mismas que en la 4.ª generación; se les suma la dirección. */
const ORDER = { face: 0, step16: 12, step8: 16, step4: 20, step2: 84, run: 88 };
const WALKING = [ORDER.step16, ORDER.step8, ORDER.step4, ORDER.step2];
/** Qué orden toca según a cuántas casillas está de su sitio: con retraso, más deprisa. */
const STEPS: Record<ActorPace, [number, number, number]> = {
  walk: [ORDER.step16, ORDER.step8, ORDER.step4],
  run: [ORDER.run, ORDER.step4, ORDER.step2],
  bike: [ORDER.step8, ORDER.step4, ORDER.step2],
  surf: [ORDER.step8, ORDER.step4, ORDER.step2],
  // En los juegos de este motor no los hay.
  skate: [ORDER.run, ORDER.step4, ORDER.step2],
  ride: [ORDER.run, ORDER.step4, ORDER.step2],
};
/** Donde no hay casillas: cuánto se avanza en cada fotograma. */
const SPEED: Record<ActorPace, number> = { walk: TILE / 16, run: TILE / 8, bike: TILE / 4, surf: TILE / 8, skate: TILE / 8, ride: TILE / 8 };
/** Y, con retraso, al menos esta parte de lo que falta. */
const CATCH_UP = 1 / 8;
/** Lo que llega por la sala va a saltos: sin moverse este rato, es que se ha parado. */
const STILL_FRAMES = 8;
/** Más lejos de su sitio que esto, se le pone allí directamente. */
const MAX_BEHIND = 3;

/** Los números de nuestros personajes, los mismos que en la 4.ª generación. El juego no los usa: el jugador es el 255 y la Zona Nexo, el 252. */
const FIRST_ID = 232;
const MAX_FRIENDS = 7;
/** De una zona de exteriores a otra, a cuántas casillas se ve a alguien. */
const SIGHT = 20;
/** En el mismo mapa se ve a cualquier distancia, salvo que sea absurda: la casilla la escribe otro jugador. */
const SAME_MAP_SIGHT = 256;
/** Si el juego no puede crear a alguien, cuántos fotogramas se espera para volver a pedirlo. */
const RETRY_FRAMES = 60;

const MARKS = MARK.noCollision | MARK.stays;
const MORE_MARKS = MORE.unsaved | MORE.unpaused;

/** Encima de la cabeza: casilla y media por encima de los pies. */
const HEAD = 1.5 * TILE;
const TOP_SCREEN = 0;

/** El sitio exacto que viaja por la sala va en dieciseisavos de casilla. */
const SIXTEENTH = TILE / 16;
const MIDDLE = 8;

const isOurs = (c: MapCharacter) => c.uid >= FIRST_ID && c.uid < FIRST_ID + MAX_FRIENDS;
const spriteOf = (a: Actor) => SPRITES[a.look][a.pace === 'bike' || a.pace === 'surf' ? a.pace : 'foot'];

/** Dónde va ese amigo. Si no manda su sitio exacto es que está en el centro de su casilla, a la altura 0. */
function targetOf({ x, y, exact }: Actor): Vec {
  const at = exact ?? { x: x * 16 + MIDDLE, y: y * 16 + MIDDLE, height: 0 };
  return [at.x * SIXTEENTH, at.height * SIXTEENTH, at.y * SIXTEENTH];
}

/** A cuántas casillas está de su sitio. */
function behind(f: Field, c: MapCharacter, a: Actor): number {
  if (!f.offGrid) return Math.abs(a.x - c.x) + Math.abs(a.y - c.z);
  const to = targetOf(a);
  return Math.hypot(to[0] - c.position[0], to[2] - c.position[2]) / TILE;
}

/** ¿Cae dentro de lo que se ve desde donde está el jugador? */
function inSight(f: Field, a: Actor, outdoors: (map: number) => boolean): boolean {
  if (a.world !== program.world) return false;
  const [x, z] = tileOf(f);
  const away = Math.max(Math.abs(a.x - x), Math.abs(a.y - z));
  return a.mapId === f.map ? away <= SAME_MAP_SIGHT : a.outdoors && outdoors(f.map) && away <= SIGHT;
}

/** Tu casilla. Donde no las hay, la que lleva el personaje no vale: es en la que cae. */
const tileOf = ({ offGrid, player }: Field): [number, number] =>
  offGrid ? [Math.floor(player.position[0] / TILE), Math.floor(player.position[2] / TILE)] : [player.x, player.z];

/** La orden para acercarse a su sitio, o para mirar hacia donde mira; null si ya está. */
function nextOrder(c: MapCharacter, a: Actor): number | null {
  const [dx, dz] = [a.x - c.x, a.y - c.z];
  const far = Math.abs(dx) + Math.abs(dz);
  if (far === 0) {
    const facing = FACINGS.indexOf(a.facing);
    return facing === c.facing ? null : ORDER.face + facing;
  }
  const toward = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 3 : 2) : dz > 0 ? 1 : 0;
  return STEPS[a.pace][Math.min(far, MAX_BEHIND) - 1] + toward;
}

/** Un paso hacia su sitio, donde no hay casillas. */
function glide(from: Vec, to: Vec, pace: ActorPace): Vec {
  const delta = to.map((v, i) => v - from[i]);
  const far = Math.hypot(...delta);
  const step = Math.max(SPEED[pace], far * CATCH_UP);
  return far <= step ? to : (from.map((v, i) => Math.round(v + (delta[i] * step) / far)) as unknown as Vec);
}

/** Encima de la cabeza de un personaje, en la pantalla. */
function spotOf(f: Field, { position: [x, y, z] }: MapCharacter): ScreenSpot | null {
  const at = f.camera && project(f.camera, [x, y + HEAD, z]);
  return at && { screen: TOP_SCREEN, ...at };
}

/** Lo que otras partes del motor usan del mapa: cómo está y la forma de pedirle algo al juego, que es una para todas. */
export interface LiveMap {
  field(): Field | null;
  unknown(): boolean;
  caller: Pick<GameCaller, 'start' | 'running'>;
}

/** `outdoors`: si ese mapa es de los exteriores, donde las coordenadas siguen de una zona a la de al lado. */
export function createOverworld(
  ctx: Pick<SessionContext, 'ports' | 'locale'>,
  version: VersionData,
  outdoors: (map: number) => boolean,
): Overworld & OnScreen & { talk: FriendInteraction; live: LiveMap | null } {
  const t = texts[ctx.locale];
  const memory = ctx.ports.get(MEMORY);
  const region = memory?.regions()[0]?.name;
  if (!memory || region === undefined) {
    const talk = { listen: () => false, peer: null, cancel: () => {} };
    return { self: () => unavailable(t.noMemory), show: () => [], where: () => ({ self: null, friends: new Map() }), talk, live: null };
  }

  const caller = new GameCaller(memory, region, program.map);
  const room = new Room(memory, region, program.map);
  const watch = watchField(memory, region, version);
  const talk = new Talk(memory, region, room, caller, version);
  let listening = false;
  /** Con quién se está hablando. */
  let peer: string | null = null;

  let look: ActorLook | null = null;
  let walked: ActorPace = 'walk';
  /**
   * Vuelo, como en la 4.ª generación (#133): al llegar, el juego te enseña un momento con la pantalla en negro y te esconde
   * otra vez para aterrizar. Si estabas escondido al quedarte sin mapa, lo sigues hasta que puedas moverte.
   */
  let hiddenLast = false;
  let landing = false;

  /** Qué número tiene cada amigo. */
  const ids = new Map<string, number>();
  let frame = 0;
  /** Los números de los amigos que se veían en el último `show`. */
  let shown = new Set<number>();
  /** El que se ha pedido crear, y los que el juego no ha podido. */
  let creating: number | null = null;
  const retryAt = new Map<number, number>();
  /** Cuándo se puede volver a pedir el Pokémon de Surf de cada uno. */
  const mountAt = new Map<number, number>();
  /** Cuándo se movió por última vez, donde no hay casillas. */
  const moved = new Map<number, number>();
  /** Desde que hay este mapa, el jugador ha podido moverse: el juego ya ha acabado de montarlo. */
  let settled = false;

  /** `taken`: el número de con quien habla el juego, que no se da a otro aunque su dueño se haya ido. */
  const numbered = (friends: ReadonlyMap<string, Actor>, taken: number | undefined): Map<number, Actor> => {
    for (const player of [...ids.keys()]) if (!friends.has(player)) ids.delete(player);
    const out = new Map<number, Actor>();
    for (const [player, actor] of friends) {
      if (!ids.has(player)) {
        const used = new Set(ids.values());
        const free = Array.from({ length: MAX_FRIENDS }, (_, i) => FIRST_ID + i).find((id) => !used.has(id) && id !== taken);
        if (free === undefined) continue;
        ids.set(player, free);
      }
      out.set(ids.get(player)!, actor);
    }
    return out;
  };

  const wordOf = (c: MapCharacter) => ({ address: idAddress(c), value: memory.read(region, { address: idAddress(c), length: 4 })!.u32(idAddress(c))! });

  const cancel = () => {
    peer = null;
    talk.release();
  };

  const live: LiveMap = {
    field: watch.read,
    unknown: watch.unknown,
    // Lo que contesta el juego se recoge en el `show` siguiente: otra llamada antes lo perdería.
    caller: { start: (task, call) => !talk.waiting() && caller.start(task, call), running: () => caller.running() },
  };

  return {
    live,
    talk: {
      listen: () => (listening = watch.read() !== null && watch.code() !== null),
      get peer() {
        return peer;
      },
      cancel,
    },

    self() {
      const f = watch.read();
      if (watch.unknown()) return unavailable(t.unknownVersion);
      if (!f) {
        landing ||= hiddenLast;
        return 'away';
      }
      if (!f.busy) landing = false;
      const { sprite, order, marks, facing, height, position } = f.player;
      const base = order & ~3;
      if (base === ORDER.run) walked = 'run';
      else if (WALKING.includes(base)) walked = 'walk';
      look = LOOKS.find((l) => Object.values(SPRITES[l]).includes(sprite)) ?? look;
      hiddenLast = (marks & MARK.hidden) !== 0;
      if (hiddenLast || landing || look === null) return 'hidden';
      const pace = sprite === SPRITES[look].bike ? 'bike' : sprite === SPRITES[look].surf ? 'surf' : walked;
      const [x, y] = tileOf(f);
      const sixteenths = position.map((v) => Math.floor(v / SIXTEENTH));
      const exact = f.offGrid
        ? { x: sixteenths[0], y: sixteenths[2], height: sixteenths[1] }
        : // Quieto en su casilla: que no cambie en cada fotograma mientras andas, que se manda por la red.
          sixteenths[1] !== 0 || height !== 0
          ? { x: x * 16 + MIDDLE, y: y * 16 + MIDDLE, height: sixteenths[1] }
          : null;
      return { world: program.world, mapId: f.map, x, y, outdoors: outdoors(f.map), facing: FACINGS[facing], look, pace, ...(exact ? { exact } : {}) };
    },

    where() {
      const f = watch.read();
      const friends = new Map<string, ScreenSpot>();
      if (!f) return { self: null, friends };
      for (const [player, id] of ids) {
        const c = shown.has(id) ? f.characters.find((o) => o.uid === id) : undefined;
        const spot = c && spotOf(f, c);
        if (spot) friends.set(player, spot);
      }
      return { self: spotOf(f, f.player), friends };
    },

    show(friends) {
      frame++;
      const f = watch.read();
      const code = watch.code();
      if (!f || !code) {
        mountAt.clear();
        talk.forget();
        peer = null;
        settled = false;
        return ((shown = new Set()), []);
      }
      settled ||= !f.busy;
      // Antes de repartir números: que quien se va no le deje la conversación al siguiente.
      const talker = talk.talker(f, isOurs);
      const player = talker && [...ids].find(([, id]) => id === talker.character.uid)?.[0];
      peer = null;
      if (talker && player !== undefined && player !== null && listening && friends.has(player) && talk.hold(f, talker, isOurs)) peer = player;
      else if (talker?.held) talk.release();
      talk.open(f, talker, isOurs, listening, code.talk);
      const wanted = new Map([...numbered(friends, talker?.character.uid)].filter(([, a]) => inSight(f, a, outdoors)));

      const present = new Map<number, MapCharacter>();
      const extra: MapCharacter[] = [];
      for (const c of f.characters.filter(isOurs)) {
        // Mientras el juego hable con él, ni se quita ni se cambia.
        if (c.at === talker?.character.at) {
          present.set(c.uid, c);
          continue;
        }
        const want = wanted.get(c.uid);
        // Sin la marca, entraría en la partida: no debería pasar, pero de eso depende. Se quita, y vuelve con ella.
        const fits = want && !present.has(c.uid) && c.sprite === spriteOf(want) && behind(f, c, want) <= MAX_BEHIND && c.more & MORE.unsaved;
        if (fits) present.set(c.uid, c);
        else extra.push(c);
      }

      const surfers = [...present.values()].filter((c) => LOOKS.some((l) => SPRITES[l].surf === c.sprite));
      const mounts = readMounts(memory, region, f.effects, code, room);
      // El de quien ya no está, o el de uno nuestro que ha bajado del agua. Los del juego no se tocan.
      const loose = mounts.find(({ rider }) => {
        const c = f.characters.find((o) => o.at === rider);
        return !c || (isOurs(c) && !surfers.includes(c));
      });
      const unmounted = surfers.find((c) => !mounts.some(({ rider }) => rider === c.at) && frame >= (mountAt.get(c.uid) ?? 0));
      for (const id of mountAt.keys()) if (!surfers.some((c) => c.uid === id)) mountAt.delete(id);
      for (const id of moved.keys()) if (!present.has(id)) moved.delete(id);

      if (!caller.running()) {
        if (creating !== null && !present.has(creating)) retryAt.set(creating, frame + RETRY_FRAMES);
        creating = null;
        // Primero quitar: un número no puede estar dos veces. Y antes que a nadie, el Pokémon de Surf que lleve debajo.
        if (loose) {
          caller.start(f.playerTask, { func: code.dropEffect, args: [loose.at], onlyIf: { address: riderAddress(loose), value: loose.rider } });
        } else if (extra.length > 0) {
          const [c] = extra;
          caller.start(f.playerTask, { func: code.remove, args: [c.at], onlyIf: wordOf(c) });
        } else if (settled && unmounted) {
          const args = [f.effects, unmounted.facing, positionAddress(unmounted), unmounted.at, 1];
          if (caller.start(f.playerTask, { func: code.mount, args, onlyIf: wordOf(unmounted) })) mountAt.set(unmounted.uid, frame + RETRY_FRAMES);
        } else if (settled) {
          const next = [...wanted].find(([id]) => !present.has(id) && frame >= (retryAt.get(id) ?? 0));
          if (next) {
            const [id, a] = next;
            const header = room.header({ uid: id, sprite: spriteOf(a), facing: FACINGS.indexOf(a.facing), x: a.x, z: a.y, height: targetOf(a)[1] });
            // El número lleva detrás la zona, en la misma palabra.
            const tag = { id: (f.map << 16) | id, flags: MARKS, more: MORE_MARKS };
            if (header !== null && caller.start(f.playerTask, { func: code.create, args: [f.manager, header, f.map], tag })) creating = id;
          }
        }
      }

      for (const [id, c] of present) {
        if (c.at === talker?.character.at) {
          // Te mira y espera, haga lo que haga el otro.
          const facing = f.player.facing ^ 1;
          if (f.offGrid) placeAt(memory, region, c, c.position, facing, false);
          else if (isIdle(c) && c.facing !== facing) giveOrder(memory, region, c, ORDER.face + facing);
          continue;
        }
        const want = wanted.get(id)!;
        if (f.offGrid) {
          const to = targetOf(want);
          // Recién creado está en el centro de su casilla: a su sitio, sin andar.
          const next = moved.has(id) ? glide(c.position, to, want.pace) : to;
          if (!moved.has(id)) moved.set(id, -STILL_FRAMES);
          else if (next.some((v, i) => v !== c.position[i])) moved.set(id, frame);
          placeAt(memory, region, c, next, FACINGS.indexOf(want.facing), frame - moved.get(id)! < STILL_FRAMES);
        } else {
          const order = isIdle(c) ? nextOrder(c, want) : null;
          if (order !== null) giveOrder(memory, region, c, order);
        }
      }
      shown = new Set(present.keys());
      return [...ids].filter(([, id]) => present.has(id)).map(([player]) => player);
    },
  };
}
