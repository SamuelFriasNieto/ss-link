// POKEDEX (ADR 0061): lo capturado y lo visto, de la Pokédex de la partida en memoria. Solo lee.
import { unavailable, type Unavailable } from '@ss-link/core';
import type { Pokedex } from '@ss-link/family-pokemon';
import type { Texts } from './texts';

/**
 * `struct Pokedex` de pret: el número mágico y, detrás, un bit por especie (la n en el bit n−1) de lo capturado y de lo
 * visto, 16 palabras cada uno.
 */
export const DEX = { magic: 0xbeefcafe, caught: 0x04, seen: 0x44, flags: 0x40, size: 0x84 } as const;

/** Hasta dónde se busca la Pokédex desde el principio del bloque de la partida. */
export const DEX_SEARCH = 0x10000;

/** Las especies de la Gen. 4: los bits de más no se miran. */
const SPECIES = 493;

export interface PokedexDeps {
  /** El principio del bloque de la partida (ADR 0018), o null si no se sabe. */
  block(): number | null;
  read(address: number, length: number): Uint8Array | null;
  texts: Texts;
}

const magicAt = (data: Uint8Array, at: number): boolean =>
  at + 4 <= data.length && new DataView(data.buffer, data.byteOffset + at, 4).getUint32(0, true) === DEX.magic;

function flags(data: Uint8Array, from: number): Set<number> {
  const out = new Set<number>();
  for (let s = 1; s <= SPECIES; s++) if (data[from + ((s - 1) >> 3)] & (1 << ((s - 1) & 7))) out.add(s);
  return out;
}

/**
 * Lee la Pokédex, buscada por su número mágico dentro del bloque de la partida (no en toda la memoria: así no se
 * confunde con la copia atrasada del último guardado). Recuerda dónde está y la vuelve a buscar si deja de estar.
 */
export function pokedexReader(deps: PokedexDeps): Pokedex {
  /** Dónde estaba, desde el principio del bloque. */
  let offset: number | null = null;

  const locate = (block: number): Uint8Array | null => {
    if (offset !== null) {
      const data = deps.read(block + offset, DEX.size);
      if (data && magicAt(data, 0)) return data;
      offset = null;
    }
    const all = deps.read(block, DEX_SEARCH);
    if (!all) return null;
    for (let at = 0; at + DEX.size <= all.length; at += 4) {
      if (magicAt(all, at)) {
        offset = at;
        return all.subarray(at, at + DEX.size);
      }
    }
    return null;
  };

  const read = (): { caught: Set<number>; seen: Set<number> } | Unavailable => {
    const block = deps.block();
    if (block === null) return unavailable(deps.texts.noDex);
    const data = locate(block);
    if (!data) return unavailable(deps.texts.noDex);
    const caught = flags(data, DEX.caught);
    const seen = flags(data, DEX.seen);
    for (const s of caught) if (!seen.has(s)) return unavailable(deps.texts.dexMismatch);
    return { caught, seen };
  };

  return {
    caught() {
      const dex = read();
      return 'caught' in dex ? dex.caught : dex;
    },
    seen() {
      const dex = read();
      return 'seen' in dex ? dex.seen : dex;
    },
  };
}
