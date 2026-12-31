// Formato común de red de la familia Pokémon (ADR 0006, 0015). Cambiar algo aquí es cambiar un contrato.
import { isRoomId, withoutHidden } from '@ss-link/core';
import type { Actor, ActorLook, ActorPace, ExactPlace, Facing, Follower, StoryRun } from '../capabilities';
import { decodePartyPk4, MAX_SPECIES, PK4_PARTY_SIZE } from '../gen4/pk4';
import { decodePartyPk3, PK3_PARTY_SIZE } from '../gen3/pk3';
import { MAX_SPECIES_GEN3 } from '../gen3/species3';
import type { Generation, MarkedGeneration } from '../generation';
import { decodePartyPk5, MAX_SPECIES_GEN5, PK5_PARTY_SIZE } from '../gen5/pk5';
import { decodePartyPk6, MAX_SPECIES_GEN6, PK6_PARTY_SIZE } from '../gen6/pk6';
import { itemMax } from '../item';
import type { PartyMon, StatSet } from '../mon';

export const WIRE_PROTOCOL = 1;

/** Un Pokémon completo en la red, en base64: PK3 (100 bytes), PK4 (236), PK5 (220) o PK6 (260). */
export interface WirePokemon {
  protocol: 1;
  format: 'pk3' | 'pk4' | 'pk5' | 'pk6';
  data: string;
}

/** Posición de un jugador; `world` agrupa los mapas que se pueden compartir (p. ej. 'johto', 'sinnoh'). */
export interface WirePosition {
  protocol: 1;
  world: string;
  mapId: number;
  x: number;
  y: number;
}

/** Lo que dibuja la tarjeta de un Pokémon (ADR 0051): naturaleza, forma, estadísticas, IVs, EVs y habilidad. */
export interface WireMonDetails {
  nature: number;
  form: number;
  stats: StatSet;
  ivs: StatSet;
  evs: StatSet;
  /** Su número: el nombre lo pone la ROM de quien la ve. Opcional: no la manda una versión anterior de la app. */
  ability?: number;
}

/**
 * Resumen de un Pokémon del equipo (ADR 0015): lo que se muestra, con el detalle de su tarjeta (ADR 0051). No reparte
 * por la sala los ids del entrenador ni los movimientos, que sí van en el Pokémon completo (`WirePokemon`).
 */
export interface WirePartyMon {
  /** Si no es de la 4.ª: sus límites son otros, y sus objetos o los tipos de algunas formas, también. */
  generation?: MarkedGeneration;
  pid: number;
  species: number;
  nickname: string;
  level: number;
  hp: number;
  maxHp: number;
  /** Opcional: no lo manda una versión anterior de la app, ni nadie de un huevo. */
  details?: WireMonDetails;
  /** Solo si lo es: para dibujar el icono del huevo y no el del Pokémon que lleva dentro (ADR 0035). */
  egg?: true;
  /** El objeto que lleva, si lleva uno. De un huevo no va, como el detalle. */
  item?: number;
}

/** Un equipo tiene como mucho 6 Pokémon. */
export const WIRE_PARTY_MAX = 6;
const NICKNAME_MAX = 12;
const MAX_HP = 999;
const MAX_COORD = 0xffff;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const satisfies readonly (keyof StatSet)[];
const pickStats = (s: StatSet): StatSet => ({ hp: s.hp, atk: s.atk, def: s.def, spa: s.spa, spd: s.spd, spe: s.spe });

/** En el PK4 y el PK5 ocupa un byte, y no se limita a las que conoce la app: un hack puede tener más. */
const ABILITY_MAX: Record<Generation, number> = { 3: 76, 4: 255, 5: 255, 6: 188 };
/** El último movimiento, en las generaciones que lo limitan. */
const MOVE_MAX: Partial<Record<Generation, number>> = { 3: 354, 6: 617 };
/** La habilidad, solo si es una de verdad: el 0 es no tener. */
const abilityOf = (m: { ability?: unknown }, generation: Generation = 4) => (isInt(m.ability, 1, ABILITY_MAX[generation]) ? { ability: m.ability } : {});

/** Lo que dibuja la tarjeta de un Pokémon propio. */
const detailsOf = (m: PartyMon): WireMonDetails => ({
  nature: m.nature,
  form: m.form,
  stats: pickStats(m.stats),
  ivs: pickStats(m.ivs),
  evs: pickStats(m.evs),
  ...abilityOf(m, m.generation),
});

/** La especie más alta de cada generación. */
const SPECIES_MAX: Record<Generation, number> = { 3: MAX_SPECIES_GEN3, 4: MAX_SPECIES, 5: MAX_SPECIES_GEN5, 6: MAX_SPECIES_GEN6 };

/** El objeto, solo si es uno de verdad en su generación. */
const itemOf = (m: { item?: unknown }, generation: Generation = 4) => (isInt(m.item, 1, itemMax(generation)) ? { item: m.item } : {});

/** El resumen que se manda de un Pokémon propio. De un huevo no va el detalle, como en el juego. */
export const toWirePartyMon = (m: PartyMon): WirePartyMon => ({
  ...(m.generation ? { generation: m.generation } : {}),
  pid: m.pid,
  species: m.species,
  nickname: m.nickname,
  level: m.level,
  hp: m.hp,
  maxHp: m.maxHp,
  ...(m.egg ? {} : { details: detailsOf(m) }),
  ...(m.egg ? { egg: true } : itemOf(m, m.generation)),
});

const NATURES = 25;
const FORM_MAX = 31;
const IV_MAX = 31;
const EV_MAX = 255;
const STAT_MAX = 999;

/** Seis valores enteros entre `min` y `max`, con solo los campos conocidos, o null. */
function parseStats(x: unknown, min: number, max: number): StatSet | null {
  if (!isObj(x) || !STATS.every((k) => isInt(x[k], min, max))) return null;
  return pickStats(x as unknown as StatSet);
}

/** El detalle de la tarjeta que llega de otro jugador, o null si algo no cuadra. `maxHp` es el del resumen. */
function parseDetails(x: unknown, maxHp: number, generation: Generation): WireMonDetails | null {
  if (!isObj(x) || !isInt(x.nature, 0, NATURES - 1) || !isInt(x.form, 0, FORM_MAX)) return null;
  const stats = parseStats(x.stats, 1, STAT_MAX);
  const ivs = parseStats(x.ivs, 0, IV_MAX);
  const evs = parseStats(x.evs, 0, EV_MAX);
  if (!stats || !ivs || !evs || stats.hp !== maxHp) return null;
  // Una habilidad que no cuadra se descarta sola: la tarjeta se ve sin ella.
  return { nature: x.nature, form: x.form, stats, ivs, evs, ...abilityOf(x, generation) };
}

/** Un resumen de Pokémon que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseWirePartyMon(x: unknown): WirePartyMon | null {
  if (!isObj(x)) return null;
  const { generation, pid, species, nickname, level, hp, maxHp } = x;
  if (generation !== undefined && generation !== 3 && generation !== 5 && generation !== 6) return null;
  if (!isInt(pid, 0, 0xffffffff) || !isInt(species, 1, SPECIES_MAX[generation ?? 4]) || !isInt(level, 1, 100)) return null;
  if (!isInt(maxHp, 1, MAX_HP) || !isInt(hp, 0, maxHp)) return null;
  if (typeof nickname !== 'string' || nickname.length > NICKNAME_MAX * 2) return null;
  const chars = Array.from(nickname).length;
  if (chars < 1 || chars > NICKNAME_MAX || withoutHidden(nickname) !== nickname) return null;
  // Un detalle que no cuadra se descarta solo él: el Pokémon se sigue viendo, sin tarjeta.
  const details = x.details === undefined ? null : parseDetails(x.details, maxHp, generation ?? 4);
  // Igual que el detalle: de lo demás, lo que no cuadra se descarta solo, y el Pokémon se sigue viendo.
  return {
    ...(generation ? { generation } : {}),
    pid,
    species,
    nickname,
    level,
    hp,
    maxHp,
    ...(details ? { details } : {}),
    ...(x.egg === true ? { egg: true } : {}),
    ...itemOf(x, generation),
  };
}

/** Una posición que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseWirePosition(x: unknown): WirePosition | null {
  if (!isObj(x) || x.protocol !== WIRE_PROTOCOL || !isRoomId(x.world)) return null;
  const { mapId, x: px, y } = x;
  if (!isInt(mapId, 0, MAX_COORD) || !isInt(px, 0, MAX_COORD) || !isInt(y, 0, MAX_COORD)) return null;
  return { protocol: WIRE_PROTOCOL, world: x.world, mapId, x: px, y };
}

/** Cómo se ve un jugador en el mapa de los demás (ADR 0029). Quien lo manda es quien lo mueve: no es de fiar. */
export type WireActor = { protocol: 1 } & Actor;

const FACINGS: readonly unknown[] = ['up', 'down', 'left', 'right'] satisfies Facing[];
const LOOKS: readonly unknown[] = ['boy', 'girl'] satisfies ActorLook[];
const PACES: readonly unknown[] = ['walk', 'run', 'bike', 'surf', 'skate', 'ride'] satisfies ActorPace[];

/** En cuántas partes se divide una casilla en el sitio exacto, y la altura máxima, unas 127 casillas. */
const EXACT = 16;
const MAX_HEIGHT = 0x7ff;

/** Los 16 bytes de la ropa, en hexadecimal. Lo que quieren decir lo sabe el motor que la dibuja. */
const OUTFIT = /^[0-9a-f]{32}$/;
const isOutfit = (x: unknown): x is string => typeof x === 'string' && OUTFIT.test(x);

const pickExact = ({ x, y, height }: ExactPlace): ExactPlace => ({ x, y, height });
const pickFollower = ({ species, form, female, shiny, x, y, facing }: Follower): Follower => ({ species, form, female, shiny, x, y, facing });

export const toWireActor = ({ world, mapId, x, y, outdoors, facing, look, pace, outfit, area, follower, exact }: Actor): WireActor => ({
  protocol: WIRE_PROTOCOL,
  world,
  mapId,
  x,
  y,
  outdoors,
  facing,
  look,
  pace,
  ...(outfit !== undefined ? { outfit } : {}),
  ...(area !== undefined ? { area } : {}),
  ...(follower ? { follower: pickFollower(follower) } : {}),
  ...(exact ? { exact: pickExact(exact) } : {}),
});

/** El Pokémon que sigue a otro jugador, o null si algo no cuadra. */
function parseFollower(x: unknown): Follower | null {
  if (!isObj(x)) return null;
  const { species, form, female, shiny, x: fx, y, facing } = x;
  if (!isInt(species, 1, MAX_SPECIES) || !isInt(form, 0, FORM_MAX) || typeof female !== 'boolean' || typeof shiny !== 'boolean') return null;
  if (!isInt(fx, 0, MAX_COORD) || !isInt(y, 0, MAX_COORD) || !FACINGS.includes(facing)) return null;
  return { species, form, female, shiny, x: fx, y, facing: facing as Facing };
}

/** El sitio exacto de otro jugador, o null si algo no cuadra: tiene que ser de la casilla en la que dice que está. */
function parseExact(e: unknown, tile: WirePosition): ExactPlace | null {
  if (!isObj(e)) return null;
  const { x, y, height } = e;
  if (!isInt(x, 0, MAX_COORD * EXACT) || !isInt(y, 0, MAX_COORD * EXACT) || !isInt(height, -MAX_HEIGHT, MAX_HEIGHT)) return null;
  if (Math.floor(x / EXACT) !== tile.x || Math.floor(y / EXACT) !== tile.y) return null;
  return { x, y, height };
}

/**
 * Un personaje que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. Su ropa, su
 * Pokémon (ADR 0049) y su sitio exacto, si no cuadran, se descartan solo ellos.
 */
export function parseWireActor(x: unknown): WireActor | null {
  const at = parseWirePosition(x);
  if (!at) return null;
  const { outdoors, facing, look, pace, outfit, area } = x as Obj;
  if (typeof outdoors !== 'boolean' || !FACINGS.includes(facing) || !LOOKS.includes(look) || !PACES.includes(pace)) return null;
  if (area !== undefined && !isInt(area, 0, MAX_COORD)) return null;
  const follower = parseFollower((x as Obj).follower);
  const exact = parseExact((x as Obj).exact, at);
  return {
    ...at,
    outdoors,
    facing: facing as Facing,
    look: look as ActorLook,
    pace: pace as ActorPace,
    ...(isOutfit(outfit) ? { outfit } : {}),
    ...(area !== undefined ? { area } : {}),
    ...(follower ? { follower } : {}),
    ...(exact ? { exact } : {}),
  };
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Lo que es de cada formato: su tamaño, su decodificador y sus objetos. */
const FORMATS: Record<WirePokemon['format'], { size: number; decode: (raw: Uint8Array) => PartyMon | null; generation: Generation }> = {
  pk3: { size: PK3_PARTY_SIZE, decode: decodePartyPk3, generation: 3 },
  pk4: { size: PK4_PARTY_SIZE, decode: decodePartyPk4, generation: 4 },
  pk5: { size: PK5_PARTY_SIZE, decode: decodePartyPk5, generation: 5 },
  pk6: { size: PK6_PARTY_SIZE, decode: decodePartyPk6, generation: 6 },
};
export const isWireFormat = (x: unknown): x is WirePokemon['format'] => typeof x === 'string' && Object.hasOwn(FORMATS, x);

export function toWire(raw: Uint8Array, format: WirePokemon['format'] = 'pk4'): WirePokemon {
  return { protocol: WIRE_PROTOCOL, format, data: toBase64(raw) };
}

export function fromWire(w: WirePokemon): Uint8Array {
  if (w.protocol !== WIRE_PROTOCOL) throw new Error(`Protocolo de red desconocido: ${w.protocol}`);
  if (!isWireFormat(w.format)) throw new Error(`Formato de Pokémon desconocido: ${w.format}`);
  const raw = fromBase64(w.data);
  const { size } = FORMATS[w.format];
  if (raw.length !== size) throw new Error(`Un Pokémon ${w.format} de equipo ocupa ${size} bytes, no ${raw.length}`);
  return raw;
}

/** El Pokémon que lleva dentro, para enseñarlo, o null si no lo es. */
export const monOfWire = (w: WirePokemon): PartyMon | null => FORMATS[w.format].decode(fromWire(w));

/** La presencia en el mapa solo se muestra si los dos jugadores están en el mismo mundo. */
export function sameWorld(a: WirePosition, b: WirePosition): boolean {
  return a.world === b.world;
}

/** De quién es una partida, tal como viaja (ADR 0031). Lo manda quien la juega: no es de fiar. */
export type WireRun = StoryRun;

/** Un nombre de entrenador de Gen 4 tiene 7 letras; se deja margen para otros juegos. */
const TRAINER_NAME_MAX = 12;
const STORY_ID = /^[a-z0-9-]{1,16}$/;

export const toWireRun = ({ story, name, trainerId }: StoryRun): WireRun => ({ story, name, trainerId });

/** Una partida que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseWireRun(x: unknown): WireRun | null {
  if (!isObj(x)) return null;
  const { story, name, trainerId } = x;
  if (typeof story !== 'string' || !STORY_ID.test(story) || !isInt(trainerId, 0, 0xffffffff)) return null;
  if (typeof name !== 'string') return null;
  return isTrainerName(name) ? { story, name, trainerId } : null;
}

/** Un nombre de entrenador que se puede enseñar. */
export function isTrainerName(name: string): boolean {
  if (name.length > TRAINER_NAME_MAX * 2) return false;
  const chars = Array.from(name).length;
  return chars >= 1 && chars <= TRAINER_NAME_MAX && withoutHidden(name) === name;
}

export const sameRun = (a: StoryRun, b: StoryRun) => a.story === b.story && a.name === b.name && a.trainerId === b.trainerId;

/** Como mucho, cuántos jefes viajan en una lista: los de HG/SS no llegan a 50. */
export const STORY_KEYS_MAX = 100;
const STORY_KEY = /^[a-z0-9-]{1,32}$/;

/** Las claves de los jefes que llegan de otro jugador, sin repetidas, o null si algo no cuadra. */
export function parseStoryKeys(x: unknown): string[] | null {
  if (!Array.isArray(x) || x.length > STORY_KEYS_MAX) return null;
  if (!x.every((k): k is string => typeof k === 'string' && STORY_KEY.test(k))) return null;
  return [...new Set(x)];
}

const TRAINER_NUMBER_MAX = 1023;
/**
 * Como mucho, cuántos entrenadores viajan en una lista (HG/SS tiene unos 400 por sus mapas). Es el número más alto: así una
 * lista sin repetidos, también la que se junta de varios mensajes, nunca se pasa.
 */
export const TRAINERS_MAX = TRAINER_NUMBER_MAX;

/** Los números de los entrenadores corrientes vencidos que llegan de otro jugador, en orden y sin repetidos, o null. */
export function parseTrainerNumbers(x: unknown): number[] | null {
  if (!Array.isArray(x) || x.length > TRAINERS_MAX || !x.every((n) => isInt(n, 1, TRAINER_NUMBER_MAX))) return null;
  return [...new Set(x as number[])].sort((a, b) => a - b);
}

/** El formato selecciona el decodificador y los límites de su generación (#58). */
export function parseWirePokemon(value: unknown): WirePokemon | null {
  if (!value || typeof value !== 'object') return null;
  const { protocol, format, data } = value as Partial<WirePokemon>;
  if (protocol !== WIRE_PROTOCOL || typeof data !== 'string' || !isWireFormat(format)) return null;
  const { size, decode, generation } = FORMATS[format];
  if (data.length !== Math.ceil(size / 3) * 4) return null;
  const wire = { protocol, format, data } as const;
  try {
    const bytes = fromWire(wire);
    const mon = decode(bytes); // comprueba también la especie
    if (!mon || mon.item > itemMax(generation) || mon.ability > ABILITY_MAX[generation]) return null;
    if (mon.moves.some((m) => m.id > (MOVE_MAX[generation] ?? Infinity))) return null;
    return toBase64(bytes) === data ? wire : null;
  } catch {
    return null;
  }
}
