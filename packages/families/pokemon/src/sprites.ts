// Lo que comparten las funcionalidades que enseñan sprites (ADR 0035). Los pide la interfaz, que sabe cuáles le faltan (y
// los vuelve a pedir si se monta otra vez), y la lógica contesta cada uno una sola vez: los píxeles no van con el equipo.
import { isUnavailable, type Unavailable } from '@ss-link/core';
import type { MonLook, Sprite, SpriteReader } from './capabilities';
import { MAX_SPECIES_GEN6 } from './gen6/pk6';
import type { PartyMon } from './mon';
import type { WirePartyMon } from './wire';

/** Los que se contestan de una petición: de sobra para ocho equipos. */
export const MAX_SPRITE_LOOKS = 64;
const FORM_MAX = 31;

/** De la interfaz a la lógica: estos sprites le faltan. */
export interface SpriteRequest {
  t: 'sprites';
  looks: MonLook[];
}

/** De la lógica a la interfaz: el sprite con esa clave (`spriteKey`), o null si no lo hay. */
export interface SpriteMsg {
  t: 'sprite';
  key: string;
  sprite: Sprite | null;
}

/** Las especies con un icono para la hembra: Unfezant, Frillish, Jellicent y, en la 6.ª generación, Pyroar. */
const FEMALE_ICONS: readonly number[] = [521, 592, 593, 668];
/** De cada una de las tres primeras, la mitad son hembra: las del byte bajo del PID por debajo de este número. */
const HALF = 0x7f;

/** Cómo se ve un Pokémon propio, o el de un amigo: lo que no diga (una versión anterior de la app) es lo normal. */
export function lookOf(mon: PartyMon | WirePartyMon): MonLook {
  const form = 'form' in mon ? mon.form : (mon.details?.form ?? 0);
  const egg = mon.egg === true;
  // En la 6.ª generación el PID no lo dice, y el de un amigo tampoco: sale con el normal.
  const isFemale = mon.generation === 6 ? 'female' in mon && mon.female === true : (mon.pid & 0xff) < HALF;
  const female = !egg && FEMALE_ICONS.includes(mon.species) && isFemale;
  return { species: mon.species, form, egg, ...(female ? { female } : {}) };
}

export const spriteKey = (l: MonLook): string => [l.species, l.form, l.egg ? 'e' : l.female ? 'h' : 'p'].join('.');

const within = (x: unknown, min: number, max: number) => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

function isLook(x: unknown): x is MonLook {
  if (typeof x !== 'object' || x === null) return false;
  const l = x as Record<string, unknown>;
  return within(l.species, 1, MAX_SPECIES_GEN6) && within(l.form, 0, FORM_MAX) && typeof l.egg === 'boolean' && (l.female === undefined || l.female === true);
}

/** Contesta una petición de la interfaz. Lo que no hay o falla se contesta también (null): nadie se queda esperando. */
export async function serveSprites(reader: SpriteReader | Unavailable, looks: unknown, post: (m: SpriteMsg) => void): Promise<void> {
  if (!Array.isArray(looks)) return;
  for (const look of looks.slice(0, MAX_SPRITE_LOOKS).filter(isLook)) {
    const sprite = isUnavailable(reader) ? null : await reader.icon(look).catch(() => null);
    post({ t: 'sprite', key: spriteKey(look), sprite });
  }
}
