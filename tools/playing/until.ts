// Esperar a que el juego esté en un punto (en el mapa, en un combate…) en vez de contar fotogramas a ciegas: lo que tarda en
// llegar cambia con la partida, el idioma y la velocidad, y una pulsación de más acaba en otro menú.
import { isUnavailable, type Session, type Unavailable } from '@ss-link/core';
import { BATTLE, PARTY_CARE, POSITION } from '@ss-link/family-pokemon';

export interface Place {
  mapId: number;
  x: number;
  y: number;
}
/** Lo que no se puede saber en este juego, con su motivo. */
type Unknown = { reason: string };

export interface Reading {
  /** El personaje está en el mapa y responde: ni combate, ni diálogo, ni menú, ni puerta. */
  free: boolean | Unknown;
  battle: boolean | Unknown;
  place: Place | null;
}

export type Condition =
  | { kind: 'map'; mapId?: number }
  | { kind: 'battle' }
  | { kind: 'battle-end' }
  | { kind: 'other-map' }
  | ({ kind: 'at' } & Place);

const VALID = 'map, map:<mapa>, other-map, at:<mapa>,<x>,<y>, battle, battle-end';

export function parseCondition(text: string): Condition {
  if (text === 'map' || text === 'battle' || text === 'battle-end' || text === 'other-map') return { kind: text };
  const map = /^map:(\d+)$/.exec(text);
  if (map) return { kind: 'map', mapId: Number(map[1]) };
  const at = /^at:(\d+),(\d+),(\d+)$/.exec(text);
  if (at) return { kind: 'at', mapId: Number(at[1]), x: Number(at[2]), y: Number(at[3]) };
  throw new Error(`no conozco la condición "${text}" (válidas: ${VALID})`);
}

const describe = (c: Condition) => {
  if (c.kind === 'at') return `at:${c.mapId},${c.x},${c.y}`;
  return c.kind === 'map' && c.mapId !== undefined ? `map:${c.mapId}` : c.kind;
};

export interface UntilStep {
  condition: Condition;
  /** Lo que se pulsa mientras tanto, por turnos; cada turno, uno o varios botones a la vez. */
  keys: string[][];
  /** Fotogramas que dura cada pulsación, y los que se espera tras ella. */
  frames: number;
  after: number;
  /** Fotogramas en total antes de darlo por perdido. */
  max: number;
}

export interface Playing {
  read(): Reading | Promise<Reading>;
  run(frames: number, buttons: string[]): void | Promise<void>;
}

/** Cada cuántos fotogramas se mira. */
const LOOK_EVERY = 5;
/** Lo que tiene que mantenerse: al cargar un mapa hay momentos sueltos en los que parece que ya responde. */
const HOLD = 30;
/** En un combate, el motor deja de leerlo a ratos: para darlo por acabado hace falta más. */
const HOLD_END = 120;

/** Lo que hace falta para la condición y este juego no sabe decir, o null. */
function missing({ kind }: Condition, { free, battle }: Reading): string | null {
  const needed = kind === 'battle' || kind === 'battle-end' ? battle : free;
  return typeof needed === 'object' ? needed.reason : null;
}

function holds(c: Condition, now: Reading, start: Reading): boolean {
  const { free, battle, place } = now;
  if (c.kind === 'battle') return battle === true;
  if (c.kind === 'battle-end') return battle === false;
  if (free !== true) return false;
  if (c.kind === 'other-map') return place !== null && place.mapId !== start.place?.mapId;
  if (c.kind === 'at') return place?.mapId === c.mapId && place.x === c.x && place.y === c.y;
  return c.mapId === undefined || place?.mapId === c.mapId;
}

/** Juega hasta que se cumple la condición. Si no llega, falla: quien llama enseña entonces dónde se ha quedado. */
export async function runUntil({ condition, keys, frames, after, max }: UntilStep, playing: Playing): Promise<void> {
  const name = `until "${describe(condition)}"`;
  let start = await playing.read();
  if (condition.kind === 'other-map' && !start.place) throw new Error(`${name}: no se sabe en qué mapa se está; espera antes a "map"`);
  let spent = 0;
  if (condition.kind === 'battle-end')
    for (; start.battle === false && spent < Math.min(HOLD_END, max); spent += LOOK_EVERY) {
      await playing.run(LOOK_EVERY, []);
      start = await playing.read();
    }
  if (condition.kind === 'battle-end' && start.battle === false) throw new Error(`${name}: ahora no hay ningún combate; espera antes a "battle"`);

  const hold = condition.kind === 'battle-end' ? HOLD_END : HOLD;
  let now = start;
  let turn = 0;
  /** Desde cuándo se cumple, o null. */
  let since: number | null = null;
  /** Lo que queda del turno: `held` pulsando y `rest` sin pulsar. */
  let [held, rest] = [0, 0];
  for (;;) {
    const reason = missing(condition, now);
    if (reason) throw new Error(`${name}: ${reason}`);
    since = holds(condition, now, start) ? (since ?? spent) : null;
    if (since !== null && spent - since >= hold) return;
    if (spent >= max) throw new Error(`${name}: no ha llegado en ${max} fotogramas`);

    // Mientras se cumple no se pulsa nada: una tecla de más abriría un diálogo o elegiría un ataque.
    if (since !== null) [held, rest] = [0, 0];
    else if (!held && !rest && keys.length) {
      [held, rest] = [frames, after];
      turn++;
    }
    const part = Math.min(LOOK_EVERY, held || rest || LOOK_EVERY, max - spent);
    await playing.run(part, held ? keys[(turn - 1) % keys.length] : []);
    if (held) held -= part;
    else if (rest) rest -= part;
    spent += part;
    now = await playing.read();
  }
}

/** Lo que lee el motor ahora. Vale para cualquier juego con motor, sin ventana o en la app. */
export function readGame(session: Pick<Session, 'ctx'>): Reading {
  const unknown = (u: Unavailable): Unknown => ({ reason: u.reason });
  const [care, battle, position] = [session.ctx.capabilities.get(PARTY_CARE), session.ctx.capabilities.get(BATTLE), session.ctx.capabilities.get(POSITION)];
  // El motor ya sabe si el personaje responde: solo entonces deja curar el equipo (ADR 0063).
  const blocked = isUnavailable(care) ? null : care.blocked();
  const place = isUnavailable(position) ? null : position.read();
  return {
    free: isUnavailable(care) ? unknown(care) : blocked !== 'battle' && blocked !== 'not-on-field',
    battle: isUnavailable(battle) ? unknown(battle) : !isUnavailable(battle.read()),
    place: place && !isUnavailable(place) ? { mapId: place.mapId, x: place.x, y: place.y } : null,
  };
}
