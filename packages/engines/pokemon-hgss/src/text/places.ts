// El sitio (ciudad, ruta o edificio) de cada mapa, sacado de la ROM (#135): la tabla de mapas del código principal dice
// qué sitio es cada mapa, y el archivo de sitios de los textos (ADR 0042) cómo se llama, en el idioma de la ROM.
import { MemoryView, type RomReader } from '@ss-link/core';
import { CodeFinder, fingerprint, openArm9 } from '@ss-link/system-nds';

/** Los mapas del juego (`NUM_MAPS` de pret), todos con su cabecera en la tabla. */
const MAPS = 540;
/** Cada cabecera de mapa (`MapHeader` de pret): el sitio va en el byte bajo de `+0x12`. */
const HEADER = { size: 24, section: 0x12 };
/**
 * La función del juego que da el sitio de un mapa: comprueba el número, lee la cabecera de la tabla (`ldr r0, =tabla`,
 * en `+10`) y se queda con el byte bajo de `+0x12`. Igual en SoulSilver ES y EN; el salto a la comprobación cambia.
 */
export const SECTION_OF_MAP = fingerprint('b508 .... .... 2118 4341 4803 1840 8a40 0600 0e00 bd08');
const TABLE_LITERAL = 10;

/** El sitio de cada mapa, por número de mapa, o null si el código no tiene la función o la tabla no cabe. */
export async function mapSections(rom: RomReader): Promise<Uint8Array | null> {
  const arm9 = await openArm9(rom);
  if (!arm9) return null;
  const view = new MemoryView({ name: 'arm9', base: arm9.base, size: arm9.code.length }, arm9.code);
  const finder = new CodeFinder(view);
  const fn = finder.only(SECTION_OF_MAP);
  const table = fn === null ? null : finder.pointerAt(fn + TABLE_LITERAL);
  if (table === null || !view.contains(table, MAPS * HEADER.size)) return null;
  return Uint8Array.from({ length: MAPS }, (_, map) => view.u8(table + map * HEADER.size + HEADER.section)!);
}
