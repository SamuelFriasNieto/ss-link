import { shareFactor } from '@ss-link/family-pokemon';
import { runThumb } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { fakeBattle, GET_DATA, LEVEL_EXP } from '../test/fake-exp';
import { FakeMemory } from '../test/fake-memory';
import { BLOCK_SIZE, buildHooks, DATA_AT, dataOf, findSites } from './code';

const BLOCK = 0x023d8e80;
const [TEAM, MONS, PARTY, TABLE, STACK] = [0x022c0000, 0x022c1000, 0x022c8000, 0x022d0000, 0x023ff000];
const battle = fakeBattle();
const code = findSites(battle)!;

/** Uno del equipo en el combate, y en `gains` lo que lleva apuntado en la tabla antes de llegar a nuestro código. */
interface Mon {
  hp?: number;
  level?: number;
  exp?: number;
  form?: number;
  gains?: number;
  egg?: boolean;
}

/** El juego a mitad de la cuenta, con la tabla de lo que gana cada uno. */
function game(mons: Mon[], { percent = 0, cap = null as number | null, each = 300 } = {}) {
  const fake = new FakeMemory();
  const hooks = buildHooks(code, BLOCK);
  fake.put(BLOCK, hooks.block.bytes);
  fake.put(BLOCK + DATA_AT, dataOf(percent, cap));
  mons.forEach(({ hp = 20, level = 10, exp = 1000, form = 0, gains = 0 }, i) => {
    const at = MONS + i * 0x200;
    fake.w32(TEAM + i * 4, at);
    fake.w32(at, PARTY + i * 0x100);
    fake.w32(at + 0x08, exp);
    fake.w32(at + 0x0c, 501 + i);
    fake.w32(at + 0x10, hp);
    fake.w32(at + 0x18, level);
    fake.put(at + 0x141, [form]);
    fake.w32(TABLE + i * 12, gains);
    fake.w32(TABLE + i * 12 + 4, 0x07070701); // lo demás de la tabla no se toca
  });
  for (const [at, value] of [
    [4, TEAM],
    [0x18, each],
    [0x1c, mons.length],
  ])
    fake.w32(STACK + at, value);
  /** Con qué se ha llamado a la función del nivel: especie, forma y nivel. */
  const asked: number[][] = [];
  const run = (site: 'count' | 'bench' | 'clip', r7 = 0) => {
    const r = new Uint32Array(16);
    [r[5], r[7], r[13]] = [TABLE, r7, STACK];
    const jump = hooks.sites[code.sites.findIndex((s) => s.name === site)];
    const [high, low] = new Uint16Array(jump.bytes.slice().buffer);
    const target = jump.address + 4 + (((high << 21) >> 21) << 12) + ((low & 0x7ff) << 1);
    const levelExp = (q: Uint32Array) => (asked.push([q[0], q[1], q[2]]), q[2] ** 3 + q[1]); // una curva cualquiera
    // La función del juego que lee un dato de un Pokémon del equipo: solo se le pregunta si es un huevo. No guarda r1-r3.
    const getData = (q: Uint32Array) => {
      expect([q[1], q[2]]).toEqual([0x4c, 0]);
      const { egg } = mons[(q[0] - PARTY) / 0x100];
      q.fill(0xdeadbeef, 1, 4);
      return Number(egg ?? false);
    };
    const load16 = (a: number) => (fake.u32(a & ~3) >>> ((a & 2) * 8)) & 0xffff;
    runThumb(
      {
        r,
        load16,
        load32: fake.u32,
        store32: fake.w32,
        calls: new Map([
          [LEVEL_EXP, levelExp],
          [GET_DATA, getData],
        ]),
      },
      target,
      1000,
      [4, 6, 7],
    );
    expect([r[5], r[13]]).toEqual([TABLE, STACK]);
    return r;
  };
  const gains = () => mons.map((_, i) => fake.u32(TABLE + i * 12));
  const rest = () => mons.map((_, i) => fake.u32(TABLE + i * 12 + 4));
  return { run, gains, rest, asked };
}

describe('findSites', () => {
  test('encuentra los tres puntos y las dos funciones que usa', () => {
    expect([code.levelExp, code.getData]).toEqual([LEVEL_EXP, GET_DATA]);
    expect(code.sites.map((s) => s.name)).toEqual(['count', 'bench', 'clip']);
    for (const { at, game: bytes } of code.sites) expect(bytes).toEqual(battle.code.slice(at - battle.base, at - battle.base + 4));
  });

  test('en Negro japonés, que sigue con otros registros, están en los mismos sitios', () => {
    const found = findSites(fakeBattle({ japanese: true }));
    expect(found).toEqual(code);
  });

  test('si falta uno, está dos veces o no está en su sitio, en esta versión no se puede', () => {
    for (const { at } of code.sites) {
      const broken = battle.code.slice();
      broken[at - battle.base] ^= 1;
      expect(findSites({ ...battle, code: broken })).toBeNull();
    }
    expect(findSites({ ...battle, code: new Uint8Array([...battle.code, ...battle.code]) })).toBeNull();
    const moved = battle.code.slice();
    const from = code.sites[0].at - battle.base - 14;
    moved.copyWithin(from - 64, from, from + 40);
    moved.fill(0, from, from + 40);
    expect(findSites({ ...battle, code: moved })).toBeNull();
  });
});

test('el bloque cabe en su sitio, y los datos apagados son ceros', () => {
  expect(buildHooks(code, BLOCK).block.bytes).toHaveLength(BLOCK_SIZE);
  expect([...new Uint32Array(dataOf(50, 14).buffer)]).toEqual([shareFactor(50), 14]);
  expect([...dataOf(0, null)]).toEqual(new Array(8).fill(0));
});

describe('el objeto Repartir Experiencia', () => {
  test('sin reparto cuenta, como en el juego', () => expect(game([{}]).run('count', 1)[0]).toBe(2 << 16));
  test('con reparto no: los que luchan no pierden la mitad', () => expect(game([{}], { percent: 50 }).run('count', 1)[0]).toBe(1 << 16));
});

describe('los que no luchan', () => {
  test('cobran su parte antes de la cuenta de los niveles; los que lucharon, lo suyo', () => {
    const { run, gains, rest } = game([{ gains: 300 }, {}, { hp: 0 }, {}], { percent: 50 });
    const r = run('bench');
    expect(gains()).toEqual([300, 150, 0, 150]);
    expect(rest()).toEqual(new Array(4).fill(0x07070701));
    expect([r[0], r[6]]).toEqual([4, 0]); // lo que hacían las dos instrucciones del juego
  });

  test('un huevo no cobra', () => {
    const { run, gains } = game([{ gains: 300 }, { egg: true }, {}], { percent: 50 });
    run('bench');
    expect(gains()).toEqual([300, 0, 150]);
  });

  test('al 100 %, lo mismo que ellos, y siempre al menos un punto', () => {
    const full = game([{ gains: 300 }, {}], { percent: 100 });
    full.run('bench');
    expect(full.gains()).toEqual([300, 300]);
    const little = game([{ gains: 1 }, {}], { percent: 10, each: 1 });
    little.run('bench');
    expect(little.gains()).toEqual([1, 1]);
  });

  test('apagado no cobran, y lo demás queda como en el juego', () => {
    const { run, gains } = game([{ gains: 300 }, {}]);
    const r = run('bench');
    expect(gains()).toEqual([300, 0]);
    expect([r[0], r[6]]).toEqual([2, 0]);
  });
});

describe('el tope', () => {
  test('recorta a lo que falta, y quien ya está o lo pasa no gana nada', () => {
    const { run, gains, rest, asked } = game(
      [
        { gains: 500, level: 9, exp: 950 },
        { gains: 20, level: 9, exp: 950, form: 3 },
        { gains: 500, level: 10 },
        { gains: 500, level: 30, exp: 27000 },
        { level: 5, exp: 125 },
      ],
      { cap: 10 },
    );
    const r = run('clip');
    expect(gains()).toEqual([50, 20, 0, 0, 0]);
    expect(rest()).toEqual(new Array(5).fill(0x07070701));
    expect(asked).toEqual([
      [501, 0, 10],
      [502, 3, 10],
    ]);
    expect([r[0], r[4]]).toEqual([5, 0]);
  });

  test('sin tope no cambia nada', () => {
    const { run, gains, asked } = game([{ gains: 500 }, { gains: 9 }]);
    const r = run('clip');
    expect(gains()).toEqual([500, 9]);
    expect(asked).toEqual([]);
    expect([r[0], r[4]]).toEqual([2, 0]);
  });
});
