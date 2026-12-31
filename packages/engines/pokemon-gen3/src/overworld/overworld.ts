// Los amigos de la sala en el mapa de Esmeralda (ADR 0028): personajes de verdad del juego, que él mismo dibuja. Aquí se
// decide a quién crear, mover o quitar; el código que lo hace posible está en `code.ts`. Siguen en el mapa con menús, con
// diálogos y mientras se guarda: nuestro código los deja fuera de la partida.
import type { Actor, ActorLook, ActorPace, Facing, FriendInteraction, OnScreen, Overworld, ScreenSpot } from '@ss-link/family-pokemon';
import { unavailable } from '@ss-link/core';
import { program } from '../game';
import { type Game, u32, view } from '../readers';
import { COPIES, COPY_PALETTE, FIRST_ID, type GameCode, MAX_FRIENDS } from './code';
import { bob, BORDER, type Field, giveOrder, idAddress, isIdle, type MapObject, readField, RIDING, routineAddress } from './field';
import { Grid } from './grid';
import { Talk } from './talk';

const FACINGS: Facing[] = ['down', 'up', 'left', 'right'];
const LOOKS: ActorLook[] = ['boy', 'girl'];
/** Los dibujos del protagonista. La red no dice en cuál de las dos bicis va: siempre, la de carreras. */
const GRAPHICS = { boy: { foot: 0, bike: 1, surf: 2, dive: 111 }, girl: { foot: 89, bike: 90, surf: 92, dive: 112 } };
/** La etiqueta de sus colores en la ROM. */
const COLORS = { boy: 0x1100, girl: 0x1110 };
const COLOR_TABLE = { row: 8, tag: 4, max: 64 };
const PALETTE_SIZE = 32;
/** Las paletas de los personajes van detrás de las 16 del fondo. */
const COPY_COLORS = (16 + COPY_PALETTE) * PALETTE_SIZE;

/** Órdenes del juego: se les suma la dirección. El número, los fotogramas que tarda. */
const ORDER = { face: 0, step16: 0x08, step8: 0x15, step4: 0x2d, run: 0x35 };
/** Qué orden toca según a cuántas casillas está de su sitio: con retraso, más deprisa. */
const STEPS: Record<ActorPace, [number, number, number]> = {
  walk: [ORDER.step16, ORDER.step8, ORDER.step4],
  run: [ORDER.run, ORDER.step4, ORDER.step4],
  bike: [ORDER.step8, ORDER.step4, ORDER.step4],
  surf: [ORDER.step8, ORDER.step4, ORDER.step4],
  // En este juego no los hay.
  skate: [ORDER.run, ORDER.step4, ORDER.step4],
  ride: [ORDER.run, ORDER.step4, ORDER.step4],
};
/** Más lejos de su sitio que esto, se le pone allí directamente. */
const MAX_BEHIND = 3;
/** Un personaje quieto mirando abajo, arriba, a la izquierda o a la derecha. Con otra clase, no obedecería. */
const STANDING = [8, 7, 9, 10];
/** El juego quita a quien se aleja más de esto del jugador, que ya no se ve. */
const SIGHT = { x: 9, y: 7 };
/** Si el juego no puede crear a alguien, cuántos fotogramas se espera para volver a pedirlo. */
const RETRY_FRAMES = 60;

/** La altura del suelo corriente. En la red va la diferencia, una casilla por nivel; si no la hay, no se manda. */
const GROUND = 3;
const MAX_HEIGHT = 14;
const SIXTEENTHS = 16;
const MIDDLE = 8;

const isOurs = (c: MapObject) => c.id >= FIRST_ID && c.id < FIRST_ID + MAX_FRIENDS;
const isSurfing = (c: MapObject) => SURFING.has(c.graphic);
const copyOf = (look: ActorLook, graphic: number) => COPIES[look].at + (COPIES[look].of as readonly number[]).indexOf(graphic);
const SURFING = new Set(LOOKS.flatMap((l) => [GRAPHICS[l].surf, copyOf(l, GRAPHICS[l].surf)]));

/** Un amigo que se ve, contado desde tu mapa. */
interface Wanted {
  actor: Actor;
  x: number;
  y: number;
  height: number;
  graphic: number;
}

const behind = (c: MapObject, w: Wanted) => Math.abs(w.x - c.x) + Math.abs(w.y - c.y);

/** La orden para acercarse a su sitio, o para mirar hacia donde mira; null si ya está. */
function nextOrder(c: MapObject, w: Wanted): number | null {
  const [dx, dy] = [w.x - c.x, w.y - c.y];
  const far = Math.abs(dx) + Math.abs(dy);
  if (far === 0) {
    const facing = FACINGS.indexOf(w.actor.facing);
    return facing === c.facing ? null : ORDER.face + facing;
  }
  const toward = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 3 : 2) : dy > 0 ? 0 : 1;
  return STEPS[w.actor.pace][Math.min(far, MAX_BEHIND) - 1] + toward;
}

function heightOf({ exact }: Actor): number {
  const height = GROUND + Math.round((exact?.height ?? 0) / SIXTEENTHS);
  return height >= 1 && height <= MAX_HEIGHT ? height : GROUND;
}

export function createOverworld(game: Game, code: GameCode): Overworld & OnScreen & { talk: FriendInteraction } {
  const { memory, region, version, texts } = game;
  const talk = new Talk(code);
  const grid = new Grid(memory, region, version.namedAt.maps);

  /** Qué número tiene cada amigo. */
  const ids = new Map<string, number>();
  let frame = 0;
  /** Los números de los amigos que se veían en el último `show`. */
  let shown = new Set<number>();
  /** El que se ha pedido crear, y los que el juego no ha podido. */
  let creating: number | null = null;
  const retryAt = new Map<number, number>();
  /** Desde que hay este mapa, el jugador ha podido moverse: el juego ya ha acabado de montarlo. */
  let settled = false;
  /** Si estabas escondido al quedarte sin mapa (Vuelo), lo sigues hasta que puedas moverte: al llegar, el juego te enseña un momento. */
  let hiddenLast = false;
  let landing = false;
  /** Los colores del chico y de la chica, de la ROM. */
  const colors = new Map<ActorLook, Uint8Array | null>();

  const colorsOf = (look: ActorLook): Uint8Array | null => {
    if (!colors.has(look)) {
      const table = u32(game, 0x0800_0000 + version.namedAt.objectPalettes);
      const row = Array.from({ length: COLOR_TABLE.max }, (_, i) => table + i * COLOR_TABLE.row).find(
        (at) => (u32(game, at + COLOR_TABLE.tag) & 0xffff) === COLORS[look],
      );
      colors.set(look, row === undefined ? null : (view(game, u32(game, row), PALETTE_SIZE)?.raw.slice() ?? null));
    }
    return colors.get(look)!;
  };

  const lookOf = (f: Field) => LOOKS[f.gender & 1];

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

  /** Dónde y cómo se le ve desde tu mapa, o null si no se le ve. */
  const see = (f: Field, actor: Actor): Wanted | null => {
    if (actor.world !== program.world) return null;
    const at = actor.outdoors ? grid.from(f.map, actor) : actor.mapId === f.map && !grid.corner(f.map) ? actor : null;
    if (!at || Math.abs(at.x - f.player.x) > SIGHT.x || Math.abs(at.y - f.player.y) > SIGHT.y) return null;
    const own = GRAPHICS[actor.look];
    if (actor.pace === 'surf' && grid.underwater(f.map)) return { actor, x: at.x, y: at.y, height: heightOf(actor), graphic: own.dive };
    const graphic = own[actor.pace === 'bike' || actor.pace === 'surf' ? actor.pace : 'foot'];
    return { actor, x: at.x, y: at.y, height: heightOf(actor), graphic: actor.look === lookOf(f) ? graphic : copyOf(actor.look, graphic) };
  };

  /** Pide como mucho una cosa al juego: quitar lo que sobra, luego lo que falta. */
  const request = (f: Field, wanted: ReadonlyMap<number, Wanted>, present: ReadonlyMap<number, MapObject>, extra: readonly MapObject[]) => {
    if (code.running()) return;
    if (creating !== null && !present.has(creating)) retryAt.set(creating, frame + RETRY_FRAMES);
    creating = null;
    const surfers = [...present.values()].filter(isSurfing);
    // El Pokémon de Surf no se va con quien lleva encima: seguiría a quien ocupe su hueco. El del jugador no se toca.
    const loose = f.mounts.find(({ rider }) => rider !== f.player.slot && !surfers.some((c) => c.slot === rider));
    if (loose)
      return void code.start({
        func: 'destroySprite',
        args: [loose.at],
        onlyIf: { address: routineAddress(loose), value: version.functions.updateSurfMount | 1 },
      });
    if (extra.length) {
      const [c] = extra;
      return void code.start({ func: 'remove', args: [c.at], onlyIf: { address: idAddress(c), value: u32(game, idAddress(c)) } });
    }
    if (!settled) return;
    // Otro personaje puede haber puesto ahí los suyos, y al volver de una pantalla no están.
    const other = LOOKS.find((l) => l !== lookOf(f))!;
    const needed = [...wanted.values()].some((w) => w.graphic >= COPIES.boy.at && w.graphic < COPIES.girl.at + COPIES.girl.of.length) ? colorsOf(other) : null;
    const now = view(game, version.palettes + COPY_COLORS, PALETTE_SIZE)?.raw;
    if (needed && now?.some((b, i) => b !== needed[i])) {
      memory.write(region, version.palettes + COPY_COLORS, needed);
      return void code.start({ func: 'tintPalette', args: [COPY_PALETTE] });
    }
    const unmounted = surfers.find((c) => !f.mounts.some(({ rider }) => rider === c.slot));
    if (unmounted) {
      memory.write(region, version.effectArguments, new Uint8Array(Uint32Array.of(unmounted.x + BORDER, unmounted.y + BORDER, unmounted.slot).buffer));
      return void code.start({ func: 'surfMount', args: [], onlyIf: { address: idAddress(unmounted), value: u32(game, idAddress(unmounted)) } });
    }
    const next = [...wanted].find(([id]) => !present.has(id) && frame >= (retryAt.get(id) ?? 0));
    if (!next) return;
    const [id, w] = next;
    if (code.start({ func: 'spawn', args: [w.graphic, STANDING[FACINGS.indexOf(w.actor.facing)], id, w.x + BORDER, w.y + BORDER, w.height] })) creating = id;
  };

  return {
    talk,

    self() {
      code.install();
      const f = readField(game);
      if (code.unknown) return unavailable(texts.unknownProgram);
      if (!f) {
        landing ||= hiddenLast;
        return 'away';
      }
      if (!f.busy) landing = false;
      hiddenLast = f.player.hidden;
      if (hiddenLast || landing) return 'hidden';
      const { x, y, height, facing } = f.player;
      const corner = grid.corner(f.map);
      const at = { x: x + (corner?.x ?? 0), y: y + (corner?.y ?? 0) };
      const { riding } = f;
      const pace: ActorPace =
        riding & (RIDING.surf | RIDING.underwater) ? 'surf' : riding & (RIDING.machBike | RIDING.acroBike) ? 'bike' : riding & RIDING.dash ? 'run' : 'walk';
      const exact =
        height === GROUND ? {} : { exact: { x: at.x * SIXTEENTHS + MIDDLE, y: at.y * SIXTEENTHS + MIDDLE, height: (height - GROUND) * SIXTEENTHS } };
      return {
        world: program.world,
        mapId: f.map,
        ...at,
        outdoors: corner !== null,
        ...(corner ? { area: corner.area } : {}),
        facing: FACINGS[facing],
        look: lookOf(f),
        pace,
        ...exact,
      };
    },

    where() {
      const f = readField(game);
      const friends = new Map<string, ScreenSpot>();
      if (!f) return { self: null, friends };
      for (const [player, id] of ids) {
        const c = shown.has(id) ? f.objects.find((o) => o.id === id) : undefined;
        if (c) friends.set(player, f.spot(c));
      }
      return { self: f.spot(f.player), friends };
    },

    show(friends) {
      frame++;
      const f = readField(game);
      if (!f || !code.install()) {
        code.cancel();
        talk.cancel();
        settled = false;
        return ((shown = new Set()), []);
      }
      settled ||= !f.busy;
      const wanted = new Map<number, Wanted>();
      for (const [id, actor] of numbered(friends)) {
        const w = see(f, actor);
        if (w) wanted.set(id, w);
      }
      const present = new Map<number, MapObject>();
      const extra: MapObject[] = [];
      for (const c of f.objects.filter(isOurs)) {
        const w = wanted.get(c.id);
        if (w && !present.has(c.id) && c.graphic === w.graphic && behind(c, w) <= MAX_BEHIND) present.set(c.id, c);
        else extra.push(c);
      }
      request(f, wanted, present, extra);
      for (const m of f.mounts) if (!m.bobbing && [...present.values()].some((c) => c.slot === m.rider)) bob(game, m);
      for (const [id, c] of present) {
        const order = isIdle(c) ? nextOrder(c, wanted.get(id)!) : null;
        if (order !== null) giveOrder(game, c, order);
      }
      shown = new Set(present.keys());
      const visible = [...ids].filter(([, id]) => present.has(id));
      talk.look(f, new Map(visible.map(([player, id]) => [player, present.get(id)!])));
      return visible.map(([player]) => player);
    },
  };
}
