// Los amigos de la sala en el mapa de HeartGold/SoulSilver (ADR 0028): personajes de verdad del juego, que él mismo
// dibuja y mueve. Aquí se decide a quién crear, mover o quitar; todo lo que se escribe en el juego sale de aquí.
import { MEMORY, type SessionContext, unavailable } from '@ss-link/core';
import type { Actor, ActorLook, ActorPace, Facing, Overworld } from '@ss-link/family-pokemon';
import { WORLD } from '../capabilities';
import { type Field, FLAG, giveOrder, idAddress, isIdle, type MapCharacter, setFlags } from './field';
import { type FieldWatch, watchField } from './field-watch';
import { GameCaller } from './game-call';
import { isHarmlessScript } from './script';

const FACINGS: Facing[] = ['up', 'down', 'left', 'right'];

/** Los aspectos del protagonista (`SPRITE_HERO`, `SPRITE_HEROINE` y sus bicis). */
const SPRITES: Record<ActorLook, { foot: number; bike: number }> = { boy: { foot: 0, bike: 21 }, girl: { foot: 97, bike: 98 } };
const SURFING = [178, 179];

/** Órdenes del juego; se les suma la dirección. Las de andar no distinguen cómo se anda: solo cuánto se tarda. */
const ORDER = { face: 0, step16: 12, step8: 16, step4: 20, step2: 84, run: 88 };
const WALKING = [ORDER.step16, ORDER.step8, ORDER.step4, ORDER.step2];
/** Qué orden toca según a cuántas casillas está de su sitio: con retraso, más deprisa. */
const STEPS: Record<ActorPace, [number, number, number]> = {
  walk: [ORDER.step16, ORDER.step8, ORDER.step4],
  run: [ORDER.run, ORDER.step4, ORDER.step2],
  bike: [ORDER.step8, ORDER.step4, ORDER.step2],
};
/** Más lejos de su sitio que esto, se le pone allí directamente. */
const MAX_BEHIND = 3;

/** Los números de nuestros personajes: ninguno del juego los usa, y LinkCable usa los mismos. Uno por amigo. */
const FIRST_ID = 232;
const MAX_FRIENDS = 7;
/** De una zona de exteriores a otra, a cuántas casillas se ve a alguien. */
const SIGHT = 20;
/** En el mismo mapa se ve a cualquier distancia, salvo que sea absurda: la casilla la escribe otro jugador. */
const SAME_MAP_SIGHT = 256;
/** Si el juego no puede crear a alguien, cuántos fotogramas se espera para volver a pedirlo. */
const RETRY_FRAMES = 60;

const isOurs = (c: MapCharacter) => c.id >= FIRST_ID && c.id < FIRST_ID + MAX_FRIENDS;
const spriteOf = (a: Actor) => SPRITES[a.look][a.pace === 'bike' ? 'bike' : 'foot'];
const distance = (c: MapCharacter, a: Actor) => Math.abs(a.x - c.x) + Math.abs(a.y - c.z);

/** ¿Cae dentro de lo que se ve desde donde está el jugador? */
function inSight(field: Field, a: Actor): boolean {
  if (a.world !== WORLD) return false;
  const away = Math.max(Math.abs(a.x - field.player.x), Math.abs(a.y - field.player.z));
  return a.mapId === field.map ? away <= SAME_MAP_SIGHT : a.outdoors && field.outdoors && away <= SIGHT;
}

/** La orden para acercarse a su sitio, o para mirar hacia donde mira; null si ya está. */
function nextOrder(c: MapCharacter, a: Actor): number | null {
  const [dx, dz] = [a.x - c.x, a.y - c.z];
  const far = distance(c, a);
  if (far === 0) {
    const facing = FACINGS.indexOf(a.facing);
    return facing === c.facing ? null : ORDER.face + facing;
  }
  const toward = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 3 : 2) : dz > 0 ? 1 : 0;
  return STEPS[a.pace][Math.min(far, MAX_BEHIND) - 1] + toward;
}

/** `shared` y `calls`: el vigilante del mapa y quien llama al juego, si los comparte con otras partes del motor. */
export function createOverworld(ctx: Pick<SessionContext, 'ports'>, shared?: FieldWatch, calls?: GameCaller): Overworld {
  const memory = ctx.ports.get(MEMORY);
  const region = memory?.regions()[0]?.name;
  if (!memory || region === undefined) return { self: () => unavailable('No hay memoria del juego'), show: () => [] };

  const caller = calls ?? new GameCaller(memory, region);
  const watch = shared ?? watchField(memory, region);

  let look: ActorLook | null = null;
  let walked: ActorPace = 'walk';

  /** Qué número tiene cada amigo. */
  const ids = new Map<string, number>();
  let frame = 0;
  /** El que se ha pedido crear, y los que el juego no ha podido. */
  let creating: number | null = null;
  const retryAt = new Map<number, number>();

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
      if (watch.unknown()) return unavailable('Esta versión del juego no se reconoce');
      if (!watch.code()) return unavailable('El juego aún está arrancando');
      if (!f) return 'away';
      const { sprite, order, flags, x, z, facing } = f.player;
      const base = order & ~3;
      if (base === ORDER.run) walked = 'run';
      else if (WALKING.includes(base)) walked = 'walk';
      const found = (Object.keys(SPRITES) as ActorLook[]).find((l) => SPRITES[l].foot === sprite || SPRITES[l].bike === sprite);
      look = found ?? look;
      if (flags & FLAG.hidden || SURFING.includes(sprite) || look === null) return 'hidden';
      const pace = sprite === SPRITES[look].bike ? 'bike' : walked;
      return { world: WORLD, mapId: f.map, x, y: z, outdoors: f.outdoors, facing: FACINGS[facing], look, pace };
    },

    show(friends) {
      frame++;
      const f = watch.read();
      const code = watch.code();
      if (!f || !code) return [];
      // Con una tarea del mapa en marcha, solo si es un guion que no guarda: lo que haya en el mapa al guardar, se queda.
      const welcome = !f.busy || isHarmlessScript(memory, region, f);
      const wanted = new Map([...numbered(friends)].filter(([, a]) => welcome && inSight(f, a)));

      const present = new Map<number, MapCharacter>();
      const extra: MapCharacter[] = [];
      for (const c of f.characters.filter(isOurs)) {
        const actor = wanted.get(c.id);
        const fits = actor && !present.has(c.id) && c.sprite === spriteOf(actor) && distance(c, actor) <= MAX_BEHIND;
        if (fits) present.set(c.id, c);
        else extra.push(c);
      }

      if (!caller.running()) {
        if (creating !== null && !present.has(creating)) retryAt.set(creating, frame + RETRY_FRAMES);
        creating = null;
        // Primero quitar: un número no puede estar dos veces.
        if (extra.length > 0) {
          const [c] = extra;
          caller.start(f.playerTask, { func: code.remove, args: [c.at], onlyIf: { address: idAddress(c), value: c.id } });
        } else {
          const next = [...wanted].find(([id]) => !present.has(id) && frame >= (retryAt.get(id) ?? 0));
          if (next) {
            const [id, a] = next;
            const args = [f.manager, a.x, a.y, FACINGS.indexOf(a.facing), spriteOf(a), 0, f.map];
            if (caller.start(f.playerTask, { func: code.create, args, tag: { id, flags: FLAG.noCollision } })) creating = id;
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
      return [...ids].filter(([, id]) => present.has(id)).map(([player]) => player);
    },
  };
}
