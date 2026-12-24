// El sitio (ciudad, ruta o edificio) de cada mapa, sacado de la ROM (#135): la tabla de mapas del código principal dice
// qué sitio es cada mapa, y el archivo de sitios de los textos (ADR 0042) cómo se llama, en el idioma de la ROM.
import { findAlternative } from '../patterns';
import { MemoryView, type RomReader } from '@ss-link/core';
import { CodeFinder, openArm9 } from '@ss-link/system-nds';

import { HEADER } from '../tables';

/**
 * La función del juego que da el sitio de un mapa: comprueba el número y lee la cabecera de la tabla. `literal`: dónde está
 * su constante. El salto a la comprobación cambia de una ROM a otra.
 * - SoulSilver ES y EN y Platino ES y EN: la constante es la tabla, y de `+0x12` se queda con el byte bajo.
 * - Diamante: la constante ya apunta a esa columna, y se queda con los 16 bits. La función sola aparece varias veces (una por
 *   columna), así que la huella sigue con la de detrás, que lee un byte.
 */
export const SECTION_OF_MAP = [
  { print: 'b508 .... .... 2118 4341 4803 1840 8a40 0600 0e00 bd08', reads: { literal: 10, column: HEADER.section, wide: false } },
  { print: 'b508 .... .... 2118 4341 4801 5a40 bd08 .... .... b508 .... .... 2118 4341 4801 5c40 bd08', reads: { literal: 10, column: 0, wide: true } },
];

/** Un dato de la cabecera de cada mapa, por la columna donde está. */
export interface MapHeaders {
  u8(map: number, column: number): number;
  u16(map: number, column: number): number;
  /** El sitio lo lee cada juego con su tamaño. */
  section(map: number): number;
}

/** La tabla de cabeceras de los `maps` del juego, o null si el código no tiene la función que la lee o la tabla no cabe. */
export async function mapHeaders(rom: RomReader, maps: number): Promise<MapHeaders | null> {
  const arm9 = await openArm9(rom);
  if (!arm9) return null;
  const view = new MemoryView({ name: 'arm9', base: arm9.base, size: arm9.code.length }, arm9.code);
  const finder = new CodeFinder(view);
  const fn = findAlternative(finder, SECTION_OF_MAP);
  if (!fn) return null;
  const { literal, column, wide } = fn.reads;
  const pointer = finder.pointerAt(fn.at + literal);
  const table = pointer === null ? null : pointer + column - HEADER.section;
  if (table === null || !view.contains(table, maps * HEADER.size)) return null;
  const u8 = (map: number, at: number) => view.u8(table + map * HEADER.size + at)!;
  const u16 = (map: number, at: number) => view.u16(table + map * HEADER.size + at)!;
  return { u8, u16, section: (map) => (wide ? u16 : u8)(map, HEADER.section) };
}

/** El sitio de cada mapa, por número de mapa, o null sin la tabla. */
export async function mapSections(rom: RomReader, maps: number): Promise<Uint16Array | null> {
  const headers = await mapHeaders(rom, maps);
  return headers && Uint16Array.from({ length: maps }, (_, map) => headers.section(map));
}
