// Los amigos de la sala en el mapa del juego (ADR 0028): personajes de verdad del juego, que él mismo
// dibuja y mueve. Aquí se decide a quién crear, mover o quitar; todo lo que se escribe en el juego sale de aquí.
import type { MapProgram } from '../game';
import { MEMORY, type SessionContext, unavailable } from '@ss-link/core';
import {
  type Actor,
  type ActorLook,
  type ActorPace,
  type Facing,
  type Follower,
  MAX_SPECIES,
  type OnScreen,
  type Overworld,
  type ScreenSpot,
} from '@ss-link/family-pokemon';
import { type Field, FLAG, FOLLOW_MON_ID, giveOrder, idAddress, isIdle, type MapCharacter, setFlags } from './field';
import { type FieldWatch, watchField } from './field-watch';
import type { FollowerLook } from './follower-look';
import { GameCaller, project, type Vec } from '@ss-link/system-nds';
import type { Interaction } from './interaction';
import { isHarmlessScript } from './script';
import type { SurfMount } from './surf-mount';
import { texts } from '../texts';

const FACINGS: Facing[] = ['up', 'down', 'left', 'right'];

/** Los aspectos del protagonista (`SPRITE_HERO`, `SPRITE_HEROINE`, sus bicis y sentados haciendo Surf, `SPRITE_SWIMHERO…`). */
const SPRITES: Record<ActorLook, { foot: number; bike: number; surf: number }> = {
  boy: { foot: 0, bike: 21, surf: 178 },
  girl: { foot: 97, bike: 98, surf: 179 },
};

/** Órdenes del juego; se les suma la dirección. Las de andar no distinguen cómo se anda: solo cuánto se tarda. */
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
/** Más lejos de su sitio que esto, se le pone allí directamente. */
const MAX_BEHIND = 3;

/**
 * Los números de nuestros personajes: ninguno del juego los usa. Uno por amigo (del 232 al 238) y, siete
 * más allá, uno para su Pokémon que sigue (del 239 al 245, ADR 0049).
 */
const FIRST_ID = 232;
const MAX_FRIENDS = 7;
const MON_AFTER = MAX_FRIENDS;
/** De una zona de exteriores a otra, a cuántas casillas se ve a alguien. */
const SIGHT = 20;
/** En el mismo mapa se ve a cualquier distancia, salvo que sea absurda: la casilla la escribe otro jugador. */
const SAME_MAP_SIGHT = 256;
/** Si el juego no puede crear a alguien, cuántos fotogramas se espera para volver a pedirlo. */
const RETRY_FRAMES = 60;

/**
 * El Pokémon de un amigo va pegado a él: el juego lo pone en la casilla de al lado, o a un paso en diagonal al girar. La
 * casilla la escribe otro jugador: más lejos, no llega al juego.
 */
const MON_REACH = 2;

/** Encima de la cabeza: casilla y media por encima de los pies (`fx32`). */
const HEAD = 24 * 0x1000;
/** Dónde se dibuja el mapa, por el orden en que declara sus pantallas la consola. */
const SCREENS = { top: 0, bottom: 1 };

/** Lo que debe haber en un número nuestro: dónde, hacia dónde, a qué paso y con qué dibujo; en un Pokémon, cuál. */
interface Wanted {
  x: number;
  y: number;
  facing: Facing;
  pace: ActorPace;
  sprite: number;
  mon?: Follower;
}

const isOurs = (c: MapCharacter) => c.id >= FIRST_ID && c.id < FIRST_ID + MAX_FRIENDS + MAX_FRIENDS;
const spriteOf = (a: Actor) => SPRITES[a.look][a.pace === 'bike' || a.pace === 'surf' ? a.pace : 'foot'];
const distance = (c: MapCharacter, a: Pick<Actor, 'x' | 'y'>) => Math.abs(a.x - c.x) + Math.abs(a.y - c.z);
/** Si sus datos (especie y variocolor) no son ya los de ese Pokémon. */
const lacksParams = (c: MapCharacter, mon: Follower) => c.param[0] !== mon.species || (c.param[2] & 1) !== (mon.shiny ? 1 : 0);

/** ¿Cae dentro de lo que se ve desde donde está el jugador? */
function inSight(field: Field, a: Actor, { world, hiddenMaps }: MapProgram): boolean {
  if (a.world !== world || hiddenMaps.includes(field.map) || hiddenMaps.includes(a.mapId)) return false;
  const away = Math.max(Math.abs(a.x - field.player.x), Math.abs(a.y - field.player.z));
  return a.mapId === field.map ? away <= SAME_MAP_SIGHT : a.outdoors && field.outdoors && away <= SIGHT;
}

/** La orden para acercarse a su sitio, o para mirar hacia donde mira; null si ya está. */
function nextOrder(c: MapCharacter, a: Pick<Actor, 'x' | 'y' | 'facing' | 'pace'>): number | null {
  const [dx, dz] = [a.x - c.x, a.y - c.z];
  const far = distance(c, a);
  if (far === 0) {
    const facing = FACINGS.indexOf(a.facing);
    return facing === c.facing ? null : ORDER.face + facing;
  }
  const toward = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 3 : 2) : dz > 0 ? 1 : 0;
  return STEPS[a.pace][Math.min(far, MAX_BEHIND) - 1] + toward;
}

/** Tu Pokémon que sigue, si el juego lo enseña ahora. */
function followerOf(f: Field): Follower | undefined {
  if (!f.followMon) return undefined;
  const { object, species, female, active, shiny, form } = f.followMon;
  const c = f.characters.find((o) => o.at === object && o.id === FOLLOW_MON_ID);
  if (!active || !c || c.flags & FLAG.hidden || species < 1 || species > MAX_SPECIES) return undefined;
  return { species, form, female, shiny, x: c.x, y: c.z, facing: FACINGS[c.facing] };
}

/** Encima de la cabeza de un personaje, en la pantalla. */
function spotOf(f: Field, c: MapCharacter, screen: number): ScreenSpot | null {
  const [x, y, z] = c.position;
  const head: Vec = [x, y + HEAD, z];
  const at = f.camera && project(f.camera, head);
  return at && { screen, ...at };
}

export interface OverworldParts {
  /** El vigilante del mapa y quien llama al juego, si los comparte con otras partes del motor. */
  shared?: FieldWatch;
  calls?: GameCaller;
  /** Quien hace que el juego dibuje el variocolor y el tamaño de los Pokémon de los amigos (ADR 0049). */
  monLook?: Pick<FollowerLook, 'keep'>;
  talk?: Interaction;
  /** La función que pone el Pokémon de Surf debajo de un amigo; sin ella, al que hace Surf no se le dibuja. */
  surf?: Pick<SurfMount, 'func'>;
}

/** `data`: los datos del programa en marcha. */
export function createOverworld(
  ctx: Pick<SessionContext, 'ports' | 'locale'>,
  data: MapProgram,
  { shared, calls, monLook, talk, surf }: OverworldParts = {},
): Overworld & OnScreen {
  const t = texts[ctx.locale];
  const memory = ctx.ports.get(MEMORY);
  const region = memory?.regions()[0]?.name;
  if (!memory || region === undefined) {
    return { self: () => unavailable(t.noMemory), show: () => [], where: () => ({ self: null, friends: new Map() }) };
  }

  const caller = calls ?? new GameCaller(memory, region, data);
  const watch = shared ?? watchField(memory, region, data);

  /** ¿Es uno de los dibujos de ese protagonista? */
  const looksLike = (l: ActorLook, sprite: number) => Object.values(SPRITES[l]).includes(sprite) || (data.playerSprites?.[l].includes(sprite) ?? false);

  const isUnderground = (f: Field) => data.undergroundMaps?.includes(f.map) ?? false;

  let look: ActorLook | null = null;
  let walked: ActorPace = 'walk';
  /**
   * Vuelo: el juego te esconde mientras el pájaro te lleva, cambia de mapa y, antes de esconderte otra vez para aterrizar,
   * te enseña unos fotogramas con la pantalla aún en negro (#133). Si te escondió antes de quedarte sin mapa, sigues
   * escondido hasta que puedas moverte. `hiddenLast`: lo último que se dijo con mapa fue que estabas escondido.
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
  /** A qué personaje (su dirección) se le ha puesto el Pokémon de Surf, por su número. */
  const mounted = new Map<number, number>();

  const numbered = (friends: ReadonlyMap<string, Actor>): Map<number, Actor> => {
    for (const player of [...ids.keys()]) if (!friends.has(player)) ids.delete(player);
    const out = new Map<number, Actor>();
    for (const [player, actor] of friends) {
      if (!ids.has(player)) {
        const used = new Set(ids.values());
        const free = Array.from({ length: MAX_FRIENDS }, (_, i) => FIRST_ID + i).find((id) => !used.has(id));
        if (free === undefined) continue;
        ids.set(player, free);
      }
      out.set(ids.get(player)!, actor);
    }
    return out;
  };

  return {
    self() {
      const f = watch.read();
      if (watch.unknown()) return unavailable(t.unknownVersion);
      if (!watch.code()) return unavailable(t.starting);
      if (!f) {
        landing ||= hiddenLast;
        return 'away';
      }
      if (landing && !f.busy) landing = false;
      const { sprite, order, flags, x, z, facing } = f.player;
      const base = order & ~3;
      if (base === ORDER.run) walked = 'run';
      else if (WALKING.includes(base)) walked = 'walk';
      const found = (Object.keys(SPRITES) as ActorLook[]).find((l) => looksLike(l, sprite));
      look = found ?? look;
      hiddenLast = (flags & FLAG.hidden) !== 0 || look === null;
      if (data.hiddenMaps.includes(f.map) || hiddenLast || landing || look === null) return 'hidden';
      const pace = sprite === SPRITES[look].bike ? 'bike' : sprite === SPRITES[look].surf ? 'surf' : walked;
      const follower = followerOf(f);
      return { world: data.world, mapId: f.map, x, y: z, outdoors: f.outdoors, facing: FACINGS[facing], look, pace, ...(follower ? { follower } : {}) };
    },

    where() {
      const f = watch.read();
      const friends = new Map<string, ScreenSpot>();
      if (!f) return { self: null, friends };
      const screen = isUnderground(f) ? SCREENS.bottom : SCREENS.top;
      for (const [player, id] of ids) {
        const c = shown.has(id) ? f.characters.find((o) => o.id === id) : undefined;
        const spot = c && spotOf(f, c, screen);
        if (spot) friends.set(player, spot);
      }
      return { self: spotOf(f, f.player, screen), friends };
    },

    show(friends) {
      frame++;
      const f = watch.read();
      const code = watch.code();
      if (!f || !code) {
        if (talk?.peer) talk.cancel();
        return ((shown = new Set()), []);
      }
      // Antes de reasignar números, para que una baja no transfiera el diálogo al siguiente.
      const target = talk?.current(f) ?? null;
      const peer = target !== null && shown.has(target) ? [...ids].find(([, id]) => id === target)?.[0] : undefined;
      const held = peer && friends.has(peer) ? f.characters.find((c) => c.id === target) : undefined;
      if (talk) {
        talk.peer = held ? peer! : null;
        if (target !== null && !held) talk.cancel();
      }
      // Con una tarea del mapa en marcha, solo si es un guion que no guarda: lo que haya en el mapa al guardar, se queda.
      const welcome = held !== undefined || !f.busy || isHarmlessScript(memory, region, f, data);
      // Al que hace Surf, solo con su Pokémon de Surf debajo.
      const mount = isUnderground(f) ? null : (surf?.func() ?? null);
      const visible = [...numbered(friends)].filter(([, a]) => welcome && inSight(f, a, data) && (a.pace !== 'surf' || mount !== null));
      const wanted = new Map<number, Wanted>(visible.map(([id, a]) => [id, { x: a.x, y: a.y, facing: a.facing, pace: a.pace, sprite: spriteOf(a) }]));
      // Solo aquí: ignora hasta los cambios de mapa, aspecto o bici que mande el otro.
      if (held) wanted.set(held.id, { x: held.x, y: held.z, sprite: held.sprite, facing: FACINGS[f.player.facing ^ 1], pace: 'walk' });
      // Detrás de los amigos, sus Pokémon, si el juego está listo para dibujarlos como el tuyo: se crean después.
      const follower = code.follower;
      const maker =
        follower && visible.some(([, a]) => a.follower)
          ? (monLook?.keep({ create: code.create, setParams: follower.setParams, redraw: follower.redraw }) ?? null)
          : null;
      for (const [id, { follower: mon, pace, x, y }] of visible) {
        const beside = mon && Math.abs(mon.x - x) + Math.abs(mon.y - y) <= MON_REACH;
        if (mon && beside && follower && maker) wanted.set(id + MON_AFTER, { ...mon, pace, sprite: follower.sprite(mon.species, mon.form, mon.female), mon });
      }

      const present = new Map<number, MapCharacter>();
      const extra: MapCharacter[] = [];
      for (const c of f.characters.filter(isOurs)) {
        const want = wanted.get(c.id);
        // Un Pokémon con otros datos (otro variocolor) se crea de nuevo: el juego elige su paleta al crearlo.
        const fits = want && !present.has(c.id) && c.sprite === want.sprite && distance(c, want) <= MAX_BEHIND && !(want.mon && lacksParams(c, want.mon));
        if (fits) present.set(c.id, c);
        else extra.push(c);
      }

      // El Pokémon de Surf se borra solo con su personaje: el que no está, o es otro, ya no lo tiene.
      for (const [id, at] of mounted) if (present.get(id)?.at !== at) mounted.delete(id);
      const unmounted =
        mount === null
          ? undefined
          : [...present.values()].find(
              (c) => c.sprite === wanted.get(c.id)?.sprite && Object.values(SPRITES).some((s) => s.surf === c.sprite) && !mounted.has(c.id),
            );

      if (!caller.running()) {
        if (creating !== null && !present.has(creating)) retryAt.set(creating, frame + RETRY_FRAMES);
        creating = null;
        // Primero quitar: un número no puede estar dos veces.
        if (extra.length > 0) {
          const [c] = extra;
          caller.start(f.playerTask, { func: code.remove, args: [c.at], onlyIf: { address: idAddress(c), value: c.id } });
        } else if (unmounted && mount !== null) {
          // Recién creado: con `sigue` a 1, el Pokémon de Surf va con él desde su casilla.
          const args = [unmounted.at, unmounted.x, unmounted.z, unmounted.facing, 1];
          if (caller.start(f.playerTask, { func: mount, args, onlyIf: { address: idAddress(unmounted), value: unmounted.id } }))
            mounted.set(unmounted.id, unmounted.at);
        } else {
          const next = [...wanted].find(([id]) => !present.has(id) && frame >= (retryAt.get(id) ?? 0));
          if (next) {
            const [id, a] = next;
            const args = [f.manager, a.x, a.y, FACINGS.indexOf(a.facing), a.sprite, 0, f.map];
            // Un Pokémon, con nuestra función: lo crea con su número y sus datos, como el juego al tuyo (ADR 0049).
            if (a.mon && maker) memory.write(region, maker.data, new Uint8Array(Uint32Array.of(a.mon.species, a.mon.form, a.mon.shiny ? 1 : 0, id).buffer));
            const func = a.mon && maker ? maker.createMon : code.create;
            if (caller.start(f.playerTask, { func, args, tag: { id, flags: FLAG.noCollision } })) creating = id;
          }
        }
      }

      for (const [id, c] of present) {
        const order = isIdle(c) ? nextOrder(c, wanted.get(id)!) : null;
        // Al hablar, el juego deja quietos a todos: a los nuestros no, que los mueve otro jugador.
        const now = (c.flags | FLAG.noCollision) & ~FLAG.paused;
        if (order !== null) giveOrder(memory, region, { ...c, flags: now }, order);
        else if (now !== c.flags) setFlags(memory, region, c, now);
      }
      shown = new Set(present.keys());
      return [...ids].filter(([, id]) => present.has(id)).map(([player]) => player);
    },
  };
}
