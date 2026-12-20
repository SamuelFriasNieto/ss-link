// El trozo 1 de la ROM (el del mapa), de mentira, para los tests: las cinco funciones que solo dibujan el variocolor y el
// tamaño de un Pokémon si su número es el 253 (ADR 0049), tal como están en SoulSilver España, y la que pone el Pokémon
// de Surf. Los saltos de las cinco van a `MapObject_GetID`, que en el código fijo está en `GET_ID`.
import type { Overlay } from '@ss-link/system-nds';

export const FIELD_OVERLAY_BASE = 0x021e5800;
export const GET_ID = 0x0205f24c;
// prettier-ignore
const FUNCTIONS: [number, string][] = [
  [0x0220557c, 'b510 1c04 f659 fe64 28fd d005 28fa d003 28fb d001 2000 bd10 1c20 2102 f659 feac 2101 4008 bd10'],
  [0x022055c4, 'b538 2101 1c04 f659 fe93 0400 0c05 1c20 f659 fe3a 28fd d001 2000 bd38 0628 0e00 1101 200f 4008 0600 0e00 bd38 b538 2101 1c04 f659 fe7d 0400 0c05 1c20 f659 fe24 28fd d001 2000 bd38 0628 0e01 200f 4008 0600 0e00 bd38 0000 b538 2101 1c04 f659 fe67 0400 0c05 1c20 f659 fe0e 28fd d001 2000 bd38 1229 200f 4008 0600 0e00 bd38'],
  [0x02205848, 'b5f8 b08a 1c0d 1c06 1c28 1c14 f659 fd82 1c07 1c28 f659 fcfe 1c01 1c38 aa00 f7f3 ff8d 1c28 f659 fcee 28fd d003 28fa d001 28fb d116 1c30 1c29 1c22'],
  // `ov01_021FE7DC`: el Pokémon sobre el que va un personaje que hace Surf (#133). Los saltos, de mentira.
  [0x021fe81c, 'b570 b08c 1c0c 1c16 aa05 2100 6011 6051 1c05 6091 9308 f7f3 ff00 2104 9009 f7f3 ff10 900a 9810 950b 2800'],
];
/** Dónde está, en ese trozo, la función que pone el Pokémon de Surf (la cuarta de las de arriba). */
export const SURF_MOUNT = 0x021fe81c;
/** Dónde están, en ese trozo, los cinco `bl MapObject_GetID` que van delante de `cmp r0, #0xfd`. */
export const CHECKS = [0x02205580, 0x022055d4, 0x02205600, 0x0220562c, 0x0220586c];

/** `broken`: una de las funciones con un byte cambiado. `twice`: una de ellas repetida más adelante. */
export function fakeFieldOverlay({ broken, twice }: { broken?: number; twice?: number } = {}): Overlay {
  const code = new Uint8Array(0x22000);
  const dv = new DataView(code.buffer);
  FUNCTIONS.forEach(([at, text], i) => {
    const put = (from: number) => text.split(' ').forEach((h, n) => dv.setUint16(from - FIELD_OVERLAY_BASE + n * 2, parseInt(h, 16), true));
    put(at);
    if (twice === i) put(at - 0x10000);
  });
  if (broken !== undefined) code[FUNCTIONS[broken][0] - FIELD_OVERLAY_BASE + 2] ^= 1;
  return { base: FIELD_OVERLAY_BASE, code };
}
