// De los datos de cada especie en la ROM (`a/0/1/6`), dónde están las cosas de sus formas.
import { MAX_SPECIES_GEN5 } from '@ss-link/family-pokemon';
import { program } from './game';
import type { RomStore } from './rom-files';

const OFF = { data: 0x1c, icon: 0x1e, forms: 0x20, flags: 0x21 };
/** Sus formas se ven con el mismo icono (Arceus). */
const SAME_ICON = 0x80;

export const isSpecies = (species: number) => Number.isInteger(species) && species >= 1 && species <= MAX_SPECIES_GEN5;

/** Cuántas formas dicen esos datos que tiene la especie. */
export const formCount = (bytes: Uint8Array | null) => (bytes && bytes.length > OFF.forms ? bytes[OFF.forms] : 1);

/**
 * Dónde está lo de esa forma: `data`, el número con el que tiene datos y movimientos propios, detrás de las especies;
 * `icon`, su puesto entre los iconos de formas. Null lo que es como en su especie, y también si la forma no existe.
 */
export async function formOf(store: RomStore, species: number, form: number): Promise<{ data: number | null; icon: number | null }> {
  const bytes = form > 0 ? await store.file(program.archives.species, species) : null;
  if (!bytes || bytes.length <= OFF.flags || form >= bytes[OFF.forms]) return { data: null, icon: null };
  const first = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  return {
    data: first(OFF.data) ? first(OFF.data) + form - 1 : null,
    // El 0 es un puesto de verdad: el de Unown.
    icon: bytes[OFF.flags] & SAME_ICON ? null : first(OFF.icon) + form - 1,
  };
}
