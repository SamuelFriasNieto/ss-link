import { runThumb } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { FakeGame } from '../test/fake-game';
import { BACK, buildExp, DATA_AT, dataOf, RAM } from './code';

const [SPECIES, CURVES, GET_MON_DATA] = [0x0830_0000, 0x0831_0000, 0x0806_a518];
const STRUCT = 0x0201_0000;
const GROWTH = 3;

/** Uno del equipo. `sent`: si ha luchado contra el que ha caído. */
interface Mon {
  hp?: number;
  level?: number;
  exp?: number;
  egg?: boolean;
  species?: number;
  sent?: boolean;
}

/** El juego a mitad de la cuenta de ese Pokémon: lo que toca a cada uno de los que lucharon es `each`. */
function game(mon: Mon, { percent = 0, cap = null as number | null, each = 300, gained = 0, shared = 0, flags = 8 } = {}) {
  const fake = new FakeGame().cartridge();
  const { bytes, labels } = buildExp({ getMonData: GET_MON_DATA, species: SPECIES, curves: CURVES, party: fake.version.party, getExp: 0x0804_a32c });
  fake.set(0x08f0_2000, bytes);
  fake.set(DATA_AT, dataOf(percent, cap));
  fake.word(RAM.struct, STRUCT);
  fake.set(STRUCT + 16, [2]); // le toca al tercero
  fake.set(STRUCT + 80, [each & 0xff, each >> 8]);
  fake.set(STRUCT + 83, [mon.sent ? 0b101 : 0b100]);
  fake.word(RAM.gained, gained);
  fake.set(RAM.shared, [shared & 0xff, shared >> 8]);
  fake.word(fake.version.battleFlags, flags);
  fake.set(SPECIES + 28 * 7 + 19, [GROWTH]);
  for (let level = 0; level <= 100; level++) fake.word(CURVES + (GROWTH * 101 + level) * 4, level ** 3);
  const { hp = 20, level = 10, exp = 1000, egg = false, species = 7 } = mon;
  const fields: Record<number, number> = { 11: species, 25: exp, 45: Number(egg), 56: level, 57: hp };
  const u32 = (a: number) => fake.memory.read('main', { address: a, length: 4 })!.u32(a)!;
  const run = (label: keyof typeof labels, regs: Record<number, number> = {}) => {
    const r = new Uint32Array(16);
    for (const [i, v] of Object.entries(regs)) r[Number(i)] = v;
    [r[9], r[13]] = [0x99, 0x0300_7f00];
    /** Por dónde sigue el juego, y con qué. */
    const left: { at: string; r: Uint32Array }[] = [];
    const calls = new Map<number, (q: Uint32Array) => number>([
      [
        GET_MON_DATA,
        (q) => {
          expect(q[0]).toBe(fake.version.party + 200);
          const value = fields[q[1]];
          q.fill(0xdead_beef, 1, 4);
          return value;
        },
      ],
    ]);
    for (const [name, at] of Object.entries(BACK))
      calls.set(0x0804_a32c + at, (q) => {
        left.push({ at: name, r: q.slice() });
        throw new Error('sigue el juego');
      });
    const load16 = (a: number) => (u32(a & ~3) >>> ((a & 2) * 8)) & 0xffff;
    expect(() => runThumb({ r, load16, load32: u32, store32: (a, v) => fake.word(a, v), calls }, labels[label] | 1, 500)).toThrow('sigue el juego');
    return left[0];
  };
  return { run, gained: () => u32(RAM.gained) };
}

describe('cuántos llevan Repartir Experiencia', () => {
  test('sin reparto cuentan, como en el juego', () => {
    const { at, r } = game({}).run('count', { 5: 1, 6: 2 });
    expect([at, r[5], r[6]]).toEqual(['count', 1, 2]);
  });
  test('con reparto no: los que luchan no pierden la mitad', () =>
    expect(game({}, { percent: 50 }).run('count', { 5: 2, 6: 2 }).r.slice(5, 7)).toEqual(Uint32Array.of(2, 0)));
  test('y si han caído todos a la vez que el rival, la parte es de todo lo que daba', () =>
    expect(game({}, { percent: 50 }).run('count', { 5: 0 }).r[5]).toBe(1));
});

describe('a quién le toca', () => {
  const where = (mon: Mon, options = {}, item = 0) => game(mon, options).run('pick', { 4: item }).at;
  test('apagado, a los que lucharon y a quien lleva el objeto', () => {
    expect([where({ sent: true }), where({}), where({}, {}, 25)]).toEqual(['yes', 'no', 'yes']);
  });
  test('con reparto, a todos menos los debilitados, los huevos y los huecos', () => {
    const on = { percent: 50 };
    expect([where({}, on), where({ hp: 0 }, on), where({ egg: true }, on), where({ species: 0 }, on)]).toEqual(['yes', 'no', 'no', 'no']);
  });
  test('en el tope o por encima, a nadie', () => {
    expect([9, 10, 30].map((level) => where({ sent: true, level }, { cap: 10 }))).toEqual(['yes', 'no', 'no']);
  });
});

describe('cuánto', () => {
  const amount = (mon: Mon, options: Parameters<typeof game>[1], item = 0) => {
    const g = game(mon, options);
    const { at, r } = g.run('amount', { 4: item, 7: 77 });
    expect([at, r[4], r[7], r[9]]).toEqual(['amount', item, 77, 0x99]);
    return g.gained();
  };
  test('apagado, lo del objeto se suma a lo de luchar', () => {
    expect(amount({ sent: true }, { gained: 300, shared: 40 }, 25)).toBe(340);
    expect(amount({ sent: true }, { gained: 300, shared: 40 })).toBe(300);
  });
  test('quien no luchó cobra su parte, y siempre al menos un punto', () => {
    expect(amount({}, { percent: 50, each: 300 })).toBe(150);
    expect(amount({}, { percent: 100, each: 300 }, 25)).toBe(300);
    expect(amount({}, { percent: 10, each: 3 })).toBe(1);
  });
  test('quien luchó, lo suyo', () => expect(amount({ sent: true }, { percent: 50, gained: 300 }, 25)).toBe(300));
});

describe('el tope', () => {
  const clip = (gained: number, cap: number | null, flags = 8) => {
    const g = game({ level: 9, exp: 950 }, { gained, cap, flags });
    const { at, r } = g.run('clip', { 7: 77 });
    expect([at, r[7], r[9], r[1]]).toEqual(['clip', 77, 0x99, flags & 1]); // lo que hacían las instrucciones del juego
    return g.gained();
  };
  test('recorta a lo que falta', () => expect([clip(500, 10), clip(20, 10), clip(500, null), clip(500, 10, 9)]).toEqual([50, 20, 500, 50]));
});
