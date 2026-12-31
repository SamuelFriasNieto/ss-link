// Los nombres del propio juego, de la lógica a la interfaz (ADR 0042). Los pide la interfaz una vez y la lógica contesta
// con lo que lea de la ROM de quien los ve; lo que no se pueda leer va como null y la interfaz usa las listas de la app.
import { isUnavailable, type Locale, type Unavailable } from '@ss-link/core';
import { abilityName } from './ability';
import type { GameText, NameKind } from './capabilities';
import type { Generation } from './generation';
import { itemDiffers, itemName } from './item';
import { moveName } from './move';

/** De la interfaz a la lógica: los nombres del juego. */
export interface NamesRequest {
  t: 'names';
}

/** De la lógica a la interfaz: cada lista por número, o null si no se pudo leer. */
export interface NamesMsg {
  t: 'names';
  moves: readonly string[] | null;
  abilities: readonly string[] | null;
  items: readonly string[] | null;
  /** La de la ROM. Sin ella, la 4.ª. */
  generation?: Generation;
}

/** Contesta la petición de nombres con lo que dé el juego; lo que falle va como null. Nadie se queda esperando. */
export async function serveNames(text: GameText | Unavailable, post: (m: NamesMsg) => void): Promise<void> {
  const read = (kind: NameKind) =>
    isUnavailable(text)
      ? Promise.resolve(null)
      : Promise.resolve()
          .then(() => text.names(kind))
          .catch(() => null);
  const [moves, abilities, items] = await Promise.all([read('move'), read('ability'), read('item')]);
  const generation = isUnavailable(text) ? undefined : text.generation;
  post({ t: 'names', moves, abilities, items, ...(generation && { generation }) });
}

/** Cómo se llama cada cosa: los de la ROM, o las listas de la app, o `#número`. */
export interface GameNames {
  /** La del juego de la ROM: la 4.ª mientras no se sepa. */
  readonly generation: Generation;
  move(id: number): string;
  ability(id: number): string;
  /** Null si no lleva objeto (0) o no se conoce, como `itemName`. `generation`, la del Pokémon que lo lleva; sin ella, es un objeto del juego de la ROM. */
  item(id: number, generation?: Generation): string | null;
}

/** El de la ROM si lo hay (el texto 0 nunca es un nombre: es el «-----» de «nada»). */
const fromRom = (list: readonly string[] | null | undefined, id: number): string | null => (id > 0 && Number.isInteger(id) ? list?.[id] || null : null);

/** Los nombres con esas listas de la ROM (o sin ellas: las de la app, en ese idioma). */
export function gameNames(rom: Partial<Omit<NamesMsg, 't'>> = {}, locale: Locale = 'es'): GameNames {
  const own = rom.generation ?? 4;
  return {
    generation: own,
    move: (id) => fromRom(rom.moves, id) ?? moveName(id, locale) ?? `#${id}`,
    ability: (id) => fromRom(rom.abilities, id) ?? abilityName(id, locale) ?? `#${id}`,
    // Un número que no es lo mismo en las dos generaciones, en un Pokémon de la que no es la de la ROM, sale con el de la app.
    item: (id, generation = own) => (id > 0 ? ((itemDiffers(id, generation, own) ? null : fromRom(rom.items, id)) ?? itemName(id, generation, locale)) : null),
  };
}
