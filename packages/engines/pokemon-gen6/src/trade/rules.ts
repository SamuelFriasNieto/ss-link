// Lo que existe en este juego, de su ROM, para no recibir de otro lo que no conoce (ADR 0082).
import type { RomReader } from '@ss-link/core';
import { decodeMessages6, MAX_SPECIES_GEN6 } from '@ss-link/family-pokemon';
import type { Archives } from '../programs';
import { romStore } from '../rom-files';

export interface TradeRules {
  items(item: number): boolean;
  /** Cuántas formas tiene. */
  forms(species: number): number;
}

/** Un número sin objeto: todos se llaman como él, en cada idioma de una forma. */
const UNUSED = 113;
/** En la ficha de una especie, cuántas formas tiene. */
const FORMS = 0x20;

export async function tradeRules(rom: RomReader, { messages, texts, personal }: Archives): Promise<TradeRules | null> {
  const store = romStore(rom);
  const [archive] = Object.values(messages);
  const [items, first, sheets] = await Promise.all([archive ? store.file(archive, texts.item.file) : null, store.file(personal, 1), store.last(personal)]);
  const names = items && decodeMessages6(items);
  // Las fichas de todas, juntas: la de cada especie, en su número. Una a una son 721 lecturas.
  if (names?.length !== texts.item.count || !first?.length || !sheets || sheets.length <= MAX_SPECIES_GEN6 * first.length) return null;
  return {
    items: (item) => item < names.length && names[item] !== names[UNUSED],
    forms: (species) => sheets[species * first.length + FORMS] ?? 1,
  };
}
