// Los amigos de la sala en el mapa (ADR 0028): personajes de verdad del juego, que él mismo dibuja. Aquí se decide
// a quién crear, mover o quitar. Como en Blanco y Negro, siguen en el mapa mientras se guarda: llevan desde que existen
// la marca con la que el juego los deja fuera de la partida.
import { type RomReader, unavailable } from '@ss-link/core';
import type { Actor, ActorLook, ActorPace, Facing, FriendInteraction, OnScreen, Overworld, ScreenSpot } from '@ss-link/family-pokemon';
import { largestFree, programTails, project, type Vec3 } from '@ss-link/system-3ds';
import { program } from '../game';
import type { Archives } from '../programs';
import { type Game, started } from '../readers';
import { type Change, fits, MapCommands } from './commands';
import { type Field, type MapCharacter, readField, WAYS } from './field';
import { type Outfit, ownOutfit } from './outfit';
import { Talk } from './talk';
import { Wardrobe } from './wardrobe';
import { type Areas, readZones } from './zones';

const { tile: TILE } = program;
const FACINGS: Facing[] = ['up', 'down', 'left', 'right'];
/** Cómo va el jugador, según quien lo mueve: 5 es sobre Gogoat, y 6, sobre Rhyhorn o Mamoswine. Lo demás (una cascada…) no se conoce. */
const FORMS: Partial<Record<number, ActorPace>> = { 0: 'walk', 1: 'bike', 2: 'skate', 3: 'surf', 5: 'ride', 6: 'ride' };

/** Cuánto avanza cada uno en un fotograma, medido en el juego. */
const SPEED: Record<ActorPace, number> = { walk: TILE / 14, run: TILE / 8, skate: 3.24, bike: 4.5, ride: 4.5, surf: 5.2 };
/** Por los raíles de Luminalia, a pie se avanza el doble. */
const ON_RAILS = 2;
/** Los modelos de los amigos no saben ir en un Pokémon: con Surf van hundidos hasta la cintura, como nadando. */
const SUNK = 12;
/**
 * Lo que llega por la sala va de casilla en casilla: hasta esta distancia se va al paso de siempre, y así llega a una justo
 * cuando se sabe la siguiente. Con más retraso, se le suma esta parte de lo que pasa de ahí.
 */
const [ON_TIME, CATCH_UP] = [1.25 * TILE, 1 / 4];
/** Y más lejos que esto, se le pone allí de golpe. */
const MAX_BEHIND = 5 * TILE;
/** Sin moverse este rato es que se ha parado. */
const STILL_FRAMES = 8;

/** Lo que se espera a que el modelo de alguien esté cargado. */
const DRAWING_FRAMES = 60;

/** Los números de nuestros personajes. Los del juego son bajos, y el del jugador, el 0xFF. */
const FIRST_ID = 0x8000;
const MAX_FRIENDS = 7;
/** De una zona a otra de los mismos exteriores, a cuántas casillas se ve a alguien. */
const SIGHT = 20;
/** En el mismo mapa se ve a cualquier distancia, salvo que sea absurda: la casilla la escribe otro jugador. */
const SAME_MAP_SIGHT = 256;
/** Si no se ha podido crear a alguien, cuántos fotogramas se espera para volver a intentarlo. */
const RETRY_FRAMES = 60;

/** El sitio exacto que viaja por la sala va en dieciseisavos de casilla. */
const SIXTEENTH = TILE / 16;
const MIDDLE = 8;
/** Lo que se perdona al decir que está en el centro de su casilla. */
const CENTRED = 0.05;
/** Encima de la cabeza. */
const HEAD = 2 * TILE;
const TOP_SCREEN = 0;

/** Lo que hace falta de la ROM: dónde acaba el programa, que es donde va lo nuestro, y los exteriores de cada mapa. */
export interface MapSupport {
  block: number;
  area: Areas;
}

/** Null si la ROM no es como se espera. */
export async function readMapSupport(rom: RomReader, archives: Archives): Promise<MapSupport | null> {
  const [tails, area] = await Promise.all([programTails(rom).catch(() => null), readZones(rom, archives)]);
  return tails && area && fits(tails.code.from, tails.code.to) ? { block: tails.code.from, area } : null;
}

/** Los que hemos creado nosotros, por su número. */
export const isOurs = (c: MapCharacter) => c.id >= FIRST_ID && c.id < FIRST_ID + MAX_FRIENDS;
const tileOf = (v: number) => Math.floor(v / TILE);
const isCentred = (v: number) => Math.abs(v - (tileOf(v) + 0.5) * TILE) < CENTRED;

/** Dónde va ese amigo. Uno que no manda su altura está a la tuya. */
function targetOf({ x, y, exact, pace }: Actor, height: number): Vec3 {
  const sunk = pace === 'surf' ? SUNK : 0;
  if (!exact) return [(x + 0.5) * TILE, height - sunk, (y + 0.5) * TILE];
  return [exact.x * SIXTEENTH, exact.height * SIXTEENTH - sunk, exact.y * SIXTEENTH];
}

/** ¿Cae dentro de lo que se ve desde donde está el jugador? Los dos en la misma región. */
function inSight({ map, player: { position } }: Field, a: Actor, area: number | null): boolean {
  const away = Math.max(Math.abs(a.x - tileOf(position[0])), Math.abs(a.y - tileOf(position[2])));
  return a.mapId === map ? away <= SAME_MAP_SIGHT : a.outdoors && area !== null && a.area === area && away <= SIGHT;
}

const between = (from: Vec3, to: Vec3): Vec3 => [to[0] - from[0], to[1] - from[1], to[2] - from[2]];

/** Un paso hacia su sitio. */
function glide(from: Vec3, to: Vec3, speed: number): Vec3 {
  const delta = between(from, to);
  const far = Math.hypot(...delta);
  const step = speed + Math.max(0, far - ON_TIME) * CATCH_UP;
  if (far <= step || far > MAX_BEHIND) return to;
  return [from[0] + (delta[0] * step) / far, from[1] + (delta[1] * step) / far, from[2] + (delta[2] * step) / far];
}

/** Hacia dónde mira quien va de un sitio a otro, o null si no cambia de sitio. */
function heading([dx, , dz]: Vec3): number | null {
  if (Math.hypot(dx, dz) < CENTRED) return null;
  // En diagonal, si se aparta de los ejes más de 22,5 grados.
  const [x, z] = [dx, dz].map((d) => (Math.abs(d) > Math.hypot(dx, dz) * Math.sin(Math.PI / 8) ? Math.sign(d) : 0));
  return WAYS.findIndex((way) => way[0] === x && way[1] === z);
}
/** El lado que se dice por la sala, que solo tiene cuatro. */
const sideOf = ([x, z]: readonly [number, number]): Facing => (Math.abs(x) > Math.abs(z) + CENTRED ? (x > 0 ? 'right' : 'left') : z > 0 ? 'down' : 'up');
/** ¿Es una diagonal hacia ese lado? Quien se para mirando en diagonal solo puede decir uno. */
const leansTo = (facing: number, side: number) =>
  facing >= 4 && WAYS[facing] !== undefined && WAYS[facing][0] * WAYS[side][0] + WAYS[facing][1] * WAYS[side][1] > 0;

/** `support` es undefined mientras se lee la ROM. */
export function createOverworld(game: Game, support: () => MapSupport | null | undefined): Overworld & OnScreen & { talk: FriendInteraction } {
  const { memory, region, version, texts } = game;
  const { program } = version;
  const MAP = program.map;
  /** Undefined hasta que se buscan, con el juego ya en marcha; null si no están. */
  let commands: MapCommands | null | undefined;

  let look: ActorLook | null = null;
  let walked: ActorPace = 'walk';

  /** Qué número tiene cada amigo. */
  const ids = new Map<string, number>();
  let frame = 0;
  /** Los números de los que se veían en el último `show`. */
  let shown = new Set<number>();
  /** El que se ha pedido crear, y cuándo se puede volver a intentar con los que no se ha podido. */
  let creating: number | null = null;
  const retryAt = new Map<number, number>();
  /** Cuándo se vio por primera vez a cada uno en este mapa, o la última vez que tenía su modelo. */
  const drawnAt = new Map<number, number>();
  const wardrobe = new Wardrobe(game);
  /** Cuándo se movió por última vez cada uno. */
  const moved = new Map<number, number>();
  /** Desde que hay este mapa, el jugador ha podido moverse: el juego ya ha acabado de montarlo. */
  let settled = false;
  const talk = new Talk();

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

  /** Si caben los datos de un modelo más: si no, el juego se para. */
  const roomForModel = () => Object.entries(MAP.heaps.needs).every(([id, needs]) => (largestFree(memory, region, MAP.heaps.root, Number(id)) ?? 0) >= needs);

  /** Lo que cambia en ese amigo en este fotograma, o null si nada. */
  const changeOf = (f: Field, who: MapCharacter, want: Actor): Change | null => {
    const to = targetOf(want, f.player.position[1]);
    // Recién creado está en el centro de su casilla: a su sitio, sin andar.
    const position = moved.has(who.id)
      ? glide(who.position, to, SPEED[want.pace] * (f.onRails && (want.pace === 'walk' || want.pace === 'run') ? ON_RAILS : 1))
      : to;
    const toward = heading(between(who.position, position));
    if (!moved.has(who.id)) moved.set(who.id, -STILL_FRAMES);
    else if (toward !== null) moved.set(who.id, frame);
    const moving = frame - moved.get(who.id)! < STILL_FRAMES;
    const side = FACINGS.indexOf(want.facing);
    const wanted = (moving ? toward : null) ?? (leansTo(who.facing, side) ? who.facing : side);
    const facing = wanted === who.facing ? null : wanted;
    const doing = !moving ? MAP.actions.stand : want.pace === 'walk' ? MAP.actions.walk : MAP.actions.run;
    // Andar y correr se acaban solos y hay que volver a pedirlos; estar quieto, no.
    const action = doing !== who.action || (moving && (who.finished || facing !== null)) ? doing : null;
    const still = Math.hypot(...between(who.position, position)) < 0.001;
    return still && facing === null && action === null ? null : { who, position, facing, action };
  };

  const spotOf = (f: Field, [x, y, z]: Vec3): ScreenSpot | null => {
    const at = f.camera && project(f.camera, [x, y + HEAD, z]);
    return at && { screen: TOP_SCREEN, ...at };
  };

  return {
    talk,

    self() {
      const given = support();
      const at = started(game);
      if (given === null || at === 'other' || commands === null) return unavailable(texts.cannotRead);
      const f = given && at !== 'title' ? readField(game) : null;
      if (!given || !f) return 'away';
      const { position, facing, heading, running, form } = f.player;
      const onFoot = FORMS[form] === 'walk';
      const centred = [isCentred(position[0]), isCentred(position[2])];
      // Parado no se sabe si iba corriendo: sigue como iba.
      if (onFoot && !(centred[0] && centred[1] && !running)) walked = running ? 'run' : 'walk';
      look = f.player.look ?? look;
      const pace = onFoot ? walked : FORMS[form];
      if (pace === undefined || look === null) return 'hidden';
      const [x, y] = [tileOf(position[0]), tileOf(position[2])];
      const area = given.area(f.map);
      const outfit = ownOutfit(game);
      // A pie se va por el centro de las casillas menos en unos pocos sitios: mientras dure, basta con decir la casilla.
      const free = f.onRails || facing >= FACINGS.length;
      const onGrid = onFoot && !free ? centred[0] || centred[1] : centred[0] && centred[1];
      const exact = onGrid ? { x: x * 16 + MIDDLE, y: y * 16 + MIDDLE } : { x: Math.floor(position[0] / SIXTEENTH), y: Math.floor(position[2] / SIXTEENTH) };
      return {
        world: program.world,
        mapId: f.map,
        x,
        y,
        outdoors: area !== null,
        ...(area !== null ? { area } : {}),
        facing: sideOf(heading),
        look,
        pace,
        ...(outfit !== null ? { outfit } : {}),
        exact: { ...exact, height: Math.round(position[1] / SIXTEENTH) },
      };
    },

    where() {
      const f = support() ? readField(game) : null;
      const friends = new Map<string, ScreenSpot>();
      if (!f) return { self: null, friends };
      for (const [player, id] of ids) {
        const c = shown.has(id) ? f.characters.find((o) => o.id === id) : undefined;
        const spot = c && spotOf(f, c.position);
        if (spot) friends.set(player, spot);
      }
      return { self: spotOf(f, f.player.position), friends };
    },

    show(friends) {
      frame++;
      const given = support();
      const f = given && typeof started(game) === 'number' ? readField(game) : null;
      if (!given || !f) {
        settled = false;
        moved.clear();
        drawnAt.clear();
        wardrobe.forget();
        talk.forget();
        return ((shown = new Set()), []);
      }
      settled ||= !f.busy;
      const wanted = new Map([...numbered(friends)].filter(([, a]) => a.world === program.world && inSight(f, a, given.area(f.map))));
      const ours = f.characters.filter(isOurs);
      wardrobe.look(f, commands ?? null, frame);
      // Al juego no se le toca nada hasta que hay a quién enseñar, o alguien que quitar.
      const needed = wanted.size > 0 || ours.length > 0 || !wardrobe.empty || !wardrobe.done;
      if (needed && commands === undefined) commands = MapCommands.find(game, { site: version.loopSite, to: version.loopStep, block: given.block });
      const present = new Map<number, MapCharacter>();
      const extra: MapCharacter[] = [];
      for (const c of ours) {
        const want = wanted.get(c.id);
        // Al volver de un combate el juego los conserva, pero solo carga los modelos de los suyos: hay que hacerlos de nuevo.
        // El de uno recién creado tarda un poco.
        // Y a uno vestido le falta hasta que vuelva a estar su ropa.
        if (!c.bare || (c.worn && !wardrobe.isLoaded(c.worn))) drawnAt.set(c.id, frame);
        const drawn = frame - (drawnAt.get(c.id) ?? -Infinity) < DRAWING_FRAMES;
        // Sin la marca, entraría en la partida: no debería pasar, pero de eso depende. Se quita, y vuelve con ella.
        if (want && !present.has(c.id) && isAs(c, want) && c.unsaved && drawn) present.set(c.id, c);
        else extra.push(c);
      }
      for (const known of [moved, drawnAt]) for (const id of known.keys()) if (!present.has(id) && id !== creating) known.delete(id);

      if (needed && commands && !commands.running()) act(f, commands, wanted, present, extra);

      shown = new Set([...present.values()].filter((c) => c.ready && !c.bare).map((c) => c.id));
      const visible = [...ids].filter(([, id]) => shown.has(id));
      const pace = FORMS[f.player.form];
      talk.look(
        f,
        commands ?? null,
        new Map(visible.map(([player, id]) => [player, present.get(id)!])),
        pace === 'walk' || pace === 'bike' || pace === 'skate',
      );
      return visible.map(([player]) => player);
    },
  };

  function newcomer(f: Field, id: number, a: Actor, outfit: Outfit | null) {
    const height = targetOf(a, f.player.position[1])[1];
    return { id, model: (outfit ? MAP.dressed : MAP.models)[a.look], facing: FACINGS.indexOf(a.facing), x: a.x, z: a.y, height };
  }

  /** Si ese personaje es como hay que ver al amigo: con su ropa o, sin ella, con el aspecto de siempre. */
  function isAs(c: MapCharacter, want: Actor): boolean {
    const outfit = wardrobe.outfitFor(c.id, want, commands ?? null);
    return outfit === null ? c.model === MAP.models[want.look] : c.model === MAP.dressed[want.look] && c.worn === outfit;
  }

  /** Lo siguiente que se le pide al juego. Va una cosa por fotograma: mover a todos es una sola. */
  function act(
    f: Field,
    commands: MapCommands,
    wanted: ReadonlyMap<number, Actor>,
    present: ReadonlyMap<number, MapCharacter>,
    extra: readonly MapCharacter[],
  ): void {
    if (creating !== null && !present.has(creating)) retryAt.set(creating, frame + RETRY_FRAMES);
    creating = null;
    // Primero quitar: un número no puede estar dos veces. A medio montar no: aún le están cargando el modelo.
    const leaving = extra.find((c) => c.ready);
    if (leaving) return void commands.remove(leaving);
    if ((wanted.size === 0 && wardrobe.done) || !commands.ready()) return;
    const mayCreate = settled && !f.busy;
    if (wardrobe.step(f, commands, wanted, mayCreate && (f.free > MAP.spare || present.size === wanted.size))) return;
    for (const [id, a] of mayCreate && f.free > MAP.spare ? wanted : []) {
      if (present.has(id) || extra.some((c) => c.id === id) || frame < (retryAt.get(id) ?? 0)) continue;
      const outfit = wardrobe.outfitFor(id, a, commands);
      // Hasta que su ropa está cargada no aparece: si no, se le vería cambiarse.
      if (outfit === 'soon' || (outfit && !wardrobe.isLoaded(outfit))) continue;
      const room = outfit ? wardrobe.room(f, outfit) : 'yes';
      if (!roomForModel()) retryAt.set(id, frame + RETRY_FRAMES);
      else if (room === 'no') wardrobe.giveUp(id, a);
      else if (room === 'later') continue;
      else if (commands.create(f.manager, f.map, newcomer(f, id, a, outfit), outfit)) return (drawnAt.set(id, frame), void (creating = id));
      break;
    }
    const changes: Change[] = [];
    for (const c of present.values()) {
      const change = c.ready ? changeOf(f, c, wanted.get(c.id)!) : null;
      if (change) changes.push(change);
    }
    if (changes.length > 0) commands.update(changes);
  }
}
