import { describe, expect, test } from 'vitest';
import { BATTLE_BASE, fakeBattle, fakeDiamondBattle } from '../test/fake-battle';
import { runThumb } from '@ss-link/system-nds/testing';
import { benchExp, BLOCK_SIZE, buildHooks, DATA_AT, findSites, shareFactor } from './code';

const BLOCK = 0x023d8e80;
const [DATA, CTX, STACK] = [0x022c0000, 0x022d0000, 0x023ff000];
/** El código del combate y el nuestro, en una memoria de mentira. */
function gameOf(program: typeof fakeBattle, { bench = 0, percent = 0, hooked = true, fought = 0 } = {}) {
  const ram = new Uint8Array(0x400000);
  const dv = new DataView(ram.buffer);
  const put = (a: number, b: Uint8Array) => ram.set(b, a - 0x02000000);
  const w = (a: number, v: number) => dv.setUint32(a - 0x02000000, v >>> 0, true);
  put(BATTLE_BASE, program.bytes);
  const sites = findSites({ base: BATTLE_BASE, code: program.bytes })!;
  const hooks = buildHooks(sites, BLOCK);
  if (hooked) for (const { address, bytes } of [hooks.block, ...hooks.sites]) put(address, bytes);
  w(BLOCK + DATA_AT, bench);
  w(BLOCK + DATA_AT + 4, shareFactor(percent));
  w(DATA + 4, CTX);
  w(CTX + 0xa4 + 4, fought); // el rival es el del lado 1
  w(CTX + 0x9c, 300); // lo de cada uno de los que lucharon
  w(CTX + 0xa0, 40); // lo del objeto Repartir Experiencia
  return (label: string, ...args: number[]) => {
    const r = new Uint32Array(16);
    args.forEach((v, i) => (r[i] = v));
    r[13] = STACK;
    runThumb({ r, load16: (a) => dv.getUint16(a - 0x02000000, true), load32: (a) => dv.getUint32(a - 0x02000000, true), store32: w, calls: new Map() }, program.labels[label]);
    return r[0];
  };
}
/** Qué dice el juego de cada hueco: si le toca y cuánto. */
const all = (run: ReturnType<typeof gameOf>, effect = 0) => [0, 1, 2].map((slot) => [run('scans', 1 << slot, DATA, 4), run('totals', 1 << slot, CTX, 1, effect)]);

describe.each([['HG/SS y Platino', fakeBattle, 0x33], ['Diamante', fakeDiamondBattle, 0x32]])('en %s', (_name, program, EXP_SHARE) => {
  const sites = findSites({ base: BATTLE_BASE, code: program.bytes })!;
  const game = (options?: Parameters<typeof gameOf>[1]) => gameOf(program, options);

  describe('findSites', () => {
    test('encuentra los tres puntos', () => {
      expect(sites).toHaveLength(3);
      expect(new Set(sites.map((s) => s.name))).toEqual(new Set(['scan', 'total', 'count']));
    });

    test('si falta uno o está dos veces, en esta versión no se puede', () => {
      const { at } = sites[1];
      const broken = program.bytes.slice();
      broken[at - BATTLE_BASE] ^= 1;
      expect(findSites({ base: BATTLE_BASE, code: broken })).toBeNull();
      expect(findSites({ base: BATTLE_BASE, code: new Uint8Array([...program.bytes, ...program.bytes]) })).toBeNull();
    });
  });

  describe('el código que va en el juego', () => {
    test('cabe en su sitio', () => expect(buildHooks(sites, BLOCK).block.bytes.length).toBeLessThanOrEqual(BLOCK_SIZE));

    test('encendido, los que lucharon cobran lo suyo y los demás, su parte', () => {
      expect(all(game({ bench: 0b111, percent: 50, fought: 0b001 }))).toEqual([[1, 300], [1, 150], [1, 150]]);
      expect(all(game({ bench: 0b111, percent: 100, fought: 0b010 }))).toEqual([[1, 300], [1, 300], [1, 300]]);
    });

    test('a quien no está en la lista (un huevo) no le toca nada', () => {
      expect(all(game({ bench: 0b011, percent: 70, fought: 0b001 }))).toEqual([[1, 300], [1, 210], [0, 0]]);
    });

    test('apagado hace lo mismo que el original', () => {
      for (const effect of [0, EXP_SHARE]) expect(all(game({ fought: 0b010 }), effect)).toEqual(all(game({ fought: 0b010, hooked: false }), effect));
    });

    test('encendido, Repartir Experiencia no cuenta: los que luchan no pierden la mitad', () => {
      expect(game({ bench: 0b111, percent: 50 })('counts', EXP_SHARE, 1)).toBe(1);
      for (const hooked of [true, false]) {
        expect(game({ hooked })('counts', EXP_SHARE, 1)).toBe(2);
        expect(game({ hooked })('counts', 0, 1)).toBe(1);
      }
    });
  });
});

test.each([[300, 50, 150], [301, 50, 150], [1000, 70, 700], [1, 50, 1], [300, 100, 300], [0, 50, 0], [300, 0, 0]])('de %i, el %i %% son %i', (exp, percent, expected) => {
  expect(benchExp(exp, percent)).toBe(expected);
});
