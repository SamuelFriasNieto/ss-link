import { isUnavailable } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { DEX, DEX_SEARCH, pokedexReader } from './pokedex';
import { texts } from './texts';

const BLOCK = 0x02270000;
/** Donde está en HeartGold EU. */
const AT = 0x12b8;

/** Una partida de mentira: el bloque entero, con la Pokédex en `at` si se da, y lo leído contado. */
function save({ at = AT as number | null, caught = [] as number[], seen = [] as number[] } = {}) {
  const raw = new Uint8Array(DEX_SEARCH);
  const dv = new DataView(raw.buffer);
  const put = (from: number, species: number[]) => {
    for (const s of species) raw[from + ((s - 1) >> 3)] |= 1 << ((s - 1) & 7);
  };
  if (at !== null) {
    dv.setUint32(at, DEX.magic, true);
    put(at + DEX.caught, caught);
    put(at + DEX.seen, seen);
  }
  const reads: number[] = [];
  const read = (address: number, length: number) => {
    reads.push(length);
    const from = address - BLOCK;
    return from >= 0 && from + length <= raw.length ? raw.slice(from, from + length) : null;
  };
  return { raw, read, reads };
}

const set = (r: ReturnType<ReturnType<typeof pokedexReader>['caught']>) => {
  if (isUnavailable(r)) throw new Error(r.reason);
  return [...r].sort((a, b) => a - b);
};

describe('pokedexReader', () => {
  test('lo capturado y lo visto, un bit por especie (la n en el bit n−1)', () => {
    const s = save({ caught: [1, 32, 493], seen: [1, 9, 32, 33, 493] });
    const dex = pokedexReader({ texts: texts.es, block: () => BLOCK, read: s.read });
    expect(set(dex.caught())).toEqual([1, 32, 493]);
    expect(set(dex.seen())).toEqual([1, 9, 32, 33, 493]);
  });

  test('una partida nueva: la Pokédex vacía', () => {
    const dex = pokedexReader({ texts: texts.es, block: () => BLOCK, read: save().read });
    expect(set(dex.caught())).toEqual([]);
    expect(set(dex.seen())).toEqual([]);
  });

  test('sin bloque de la partida, no disponible', () => {
    const dex = pokedexReader({ texts: texts.es, block: () => null, read: save().read });
    expect(isUnavailable(dex.caught())).toBe(true);
    expect(isUnavailable(dex.seen())).toBe(true);
  });

  test('sin el número mágico en el bloque, no disponible', () => {
    const dex = pokedexReader({ texts: texts.es, block: () => BLOCK, read: save({ at: null }).read });
    expect(isUnavailable(dex.caught())).toBe(true);
  });

  test('lo capturado fuera de lo visto no es una Pokédex: no disponible', () => {
    const dex = pokedexReader({ texts: texts.es, block: () => BLOCK, read: save({ caught: [25], seen: [16] }).read });
    expect(isUnavailable(dex.caught())).toBe(true);
    expect(isUnavailable(dex.seen())).toBe(true);
  });

  test('la busca una vez y después solo lee la Pokédex', () => {
    const s = save({ caught: [4], seen: [4] });
    const dex = pokedexReader({ texts: texts.es, block: () => BLOCK, read: s.read });
    dex.caught();
    s.reads.length = 0;
    dex.caught();
    dex.seen();
    expect(s.reads.every((n) => n < DEX_SEARCH)).toBe(true);
  });

  test('ve lo que se captura después', () => {
    const s = save({ caught: [4], seen: [4] });
    const dex = pokedexReader({ texts: texts.es, block: () => BLOCK, read: s.read });
    expect(set(dex.caught())).toEqual([4]);
    s.raw[AT + DEX.caught] |= 1 << 6;
    s.raw[AT + DEX.seen] |= 1 << 6;
    expect(set(dex.caught())).toEqual([4, 7]);
  });

  test('si el bloque se mueve (otra carga), la vuelve a buscar', () => {
    const s = save({ caught: [4], seen: [4] });
    let block = BLOCK;
    const dex = pokedexReader({ texts: texts.es, block: () => block, read: (a, n) => s.read(a - (block - BLOCK), n) });
    expect(set(dex.caught())).toEqual([4]);
    block = BLOCK + 0x100;
    expect(set(dex.caught())).toEqual([4]);
  });

  test('si donde estaba ya no está el número mágico, la vuelve a buscar', () => {
    const s = save({ caught: [4], seen: [4] });
    const dex = pokedexReader({ texts: texts.es, block: () => BLOCK, read: s.read });
    expect(set(dex.caught())).toEqual([4]);
    s.raw.fill(0, AT, AT + 4);
    new DataView(s.raw.buffer).setUint32(AT + 0x400, DEX.magic, true);
    s.raw[AT + 0x400 + DEX.caught] = 1;
    s.raw[AT + 0x400 + DEX.seen] = 1;
    expect(set(dex.caught())).toEqual([1]);
  });
});
