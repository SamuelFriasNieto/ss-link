// Lo que existe en este juego, de su ROM, para no recibir de otro lo que no conoce (ADR 0082).
import { MAX_SPECIES_GEN5 } from '@ss-link/family-pokemon';
import type { RomReader } from '@ss-link/core';
import { program } from '../game';
import { romStore } from '../rom-files';
import { formCount } from '../species';
import type { TradeRules } from './trade';

/** Un número sin objeto: todos se llaman como él, en cada idioma de una forma. */
const UNUSED = 113;

export async function tradeRules(rom: RomReader): Promise<TradeRules | null> {
  const store = romStore(rom);
  const names = await store.texts('item');
  if (!names) return null;
  const forms: number[] = [];
  for (let species = 1; species <= MAX_SPECIES_GEN5; species++) forms[species] = formCount(await store.file(program.archives.species, species));
  return { items: (item) => item < names.length && names[item] !== names[UNUSED], forms: (species) => forms[species] ?? 1 };
}
