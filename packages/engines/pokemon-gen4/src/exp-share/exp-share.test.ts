import { isUnavailable, type Memory, type MemoryPart, MemoryView } from '@ss-link/core';
import { encodePartyPk4, shareFactor } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { beforeEach, describe, expect, test } from 'vitest';
import { BATTLE_BASE, fakeBattle } from '../test/fake-battle';
import { game } from '../game';
import { BLOCK_SIZE, buildHooks, DATA_AT, findSites } from './code';
import { GameExpShare } from './exp-share';
import { texts } from '../texts';

const RAM = { name: 'main', base: 0x02000000, size: 0x400000 };
const PARTY = 0x022b00a0;
/** Los refrescos de pantalla que cuenta la consola. */
const VBLANKS = 0x023ffc3c;
const overlay = { base: BATTLE_BASE, code: fakeBattle.bytes };
const sites = findSites(overlay)!;

let ram: Uint8Array;
let writes: { how: 'write' | 'code'; address: number }[];
let canWriteCode: boolean;
const put = (a: number, b: ArrayLike<number>) => ram.set(b, a - RAM.base);
const u32 = (a: number) => new DataView(ram.buffer).getUint32(a - RAM.base, true);
const w32 = (a: number, v: number) => new DataView(ram.buffer).setUint32(a - RAM.base, v, true);
const bytes = (a: number, n: number) => ram.slice(a - RAM.base, a - RAM.base + n);

const memory = {
  regions: () => [RAM],
  read: (_: string, part?: MemoryPart) =>
    part ? new MemoryView({ name: 'main', base: part.address, size: part.length }, bytes(part.address, part.length)) : new MemoryView(RAM, ram.slice()),
  write: (_: string, address: number, b: Uint8Array) => (writes.push({ how: 'write', address }), put(address, b), true),
  writeCode: (_: string, pieces: readonly { address: number; bytes: Uint8Array }[]) => {
    for (const p of pieces) writes.push({ how: 'code', address: p.address });
    if (canWriteCode) for (const p of pieces) put(p.address, p.bytes);
    return canWriteCode;
  },
  checkpoint: () => null,
} as Memory;

/** El juego carga el código del combate (la llamada siguiente ve que ya está entero, y la otra lo cambia); o, al acabar, otra cosa en su sitio. */
const loadBattle = () => put(BATTLE_BASE, fakeBattle.bytes);
const unloadBattle = () => put(BATTLE_BASE, new Uint8Array(fakeBattle.bytes.length).fill(0x55));
const hooked = () => sites.every((s, i) => bytes(s.at, 4).join() === buildHooks(sites, block()).sites[i].bytes.join());
const pristine = () => sites.every((s) => bytes(s.at, 4).join() === s.game.join());
/** Dónde ha puesto el bloque: justo delante del sitio de los combates en pareja. */
const block = () => 0x023e0000 - 0x100 - 0x7000 - BLOCK_SIZE;
const data = () => [u32(block() + DATA_AT), u32(block() + DATA_AT + 4)];

const open = async (over: Partial<ConstructorParameters<typeof GameExpShare>[0]> = {}) => {
  const share = new GameExpShare({ texts: texts.es, program: game, memory, region: 'main', battleCode: async () => overlay, party: () => PARTY, ...over });
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  return share;
};
const frames = (share: GameExpShare, percent: number, n = 1) => {
  let last;
  for (let i = 0; i < n; i++) {
    w32(VBLANKS, u32(VBLANKS) + 1);
    last = share.share(percent);
  }
  return last!;
};

beforeEach(() => {
  ram = new Uint8Array(RAM.size);
  writes = [];
  canWriteCode = true;
  w32(0x023ffda0, 0x023c0100);
  w32(0x023ffdc4, 0x023e0000);
  w32(PARTY, 6);
  w32(PARTY + 4, 3);
  // El segundo es un huevo.
  [1, 2, 3].forEach((pid, i) =>
    put(PARTY + 8 + i * 236, encodePartyPk4(partyMon({ pid, species: 152, nickname: 'X', level: 5, hp: 20, maxHp: 20, egg: i === 1 }))),
  );
  unloadBattle();
});

describe('encendido', () => {
  test('al cargarse un combate cambia el juego sin pararlo, y no antes', async () => {
    const share = await open();
    expect(frames(share, 50, 5)).toBe(true);
    expect(writes).toEqual([]);
    loadBattle();
    frames(share, 50, 2);
    expect(hooked()).toBe(true);
    expect(writes.every((w) => w.how === 'write')).toBe(true);
    expect(data()).toEqual([0b101, shareFactor(50)]); // el huevo no cobra
  });

  test('con todo puesto no escribe nada más', async () => {
    const share = await open();
    frames(share, 50);
    loadBattle();
    frames(share, 50, 2);
    writes = [];
    frames(share, 50, 200);
    expect(writes).toEqual([]);
  });

  test('cada combate lo vuelve a poner, sin pararlo', async () => {
    const share = await open();
    frames(share, 50);
    for (const between of [unloadBattle, () => {}]) {
      loadBattle();
      frames(share, 50, 3);
      between();
      frames(share, 50, 3);
    }
    loadBattle(); // encima del anterior, sin nada entre medias
    frames(share, 50, 2);
    expect(hooked()).toBe(true);
    expect(writes.every((w) => w.how === 'write')).toBe(true);
  });

  test('a mitad de un combate, el juego ya puede haber ejecutado ese código: writeCode', async () => {
    const share = await open();
    loadBattle();
    frames(share, 0, 10);
    expect(pristine()).toBe(true);
    frames(share, 80, 2);
    expect(hooked()).toBe(true);
    expect(writes.filter((w) => sites.some((s) => s.at === w.address)).map((w) => w.how)).toEqual(['code', 'code', 'code']);
    expect(data()).toEqual([0b101, shareFactor(80)]);
  });

  test('si el emulador no puede, lo intenta de vez en cuando y no en cada fotograma', async () => {
    const share = await open();
    loadBattle();
    canWriteCode = false;
    frames(share, 50, 50);
    expect(writes.filter((w) => w.address === sites[0].at)).toHaveLength(1);
    canWriteCode = true;
    frames(share, 50, 60);
    expect(hooked()).toBe(true);
  });

  test('un Pokémon que se lee a medias sigue contando', async () => {
    const share = await open();
    frames(share, 50);
    loadBattle();
    frames(share, 50, 2);
    put(PARTY + 8 + 30, [1, 2, 3, 4]);
    frames(share, 50, 100);
    expect(data()[0]).toBe(0b101);
  });

  test('cambiar la parte solo cambia el dato', async () => {
    const share = await open();
    frames(share, 50);
    loadBattle();
    frames(share, 50, 2);
    writes = [];
    frames(share, 100);
    expect(writes).toEqual([{ how: 'write', address: block() + DATA_AT }]);
    expect(data()).toEqual([0b101, 1024]);
  });
});

describe('apagado', () => {
  test('no toca nada', async () => {
    const share = await open();
    loadBattle();
    expect(frames(share, 0, 100)).toBe(true);
    expect(writes).toEqual([]);
  });

  test('con el código puesto, deja los datos a cero', async () => {
    const share = await open();
    frames(share, 50);
    loadBattle();
    frames(share, 50, 2);
    frames(share, 0);
    expect(data()).toEqual([0, 0]);
    expect(hooked()).toBe(true);
  });

  test('un estado guardado con la opción encendida obedece a la de ahora', async () => {
    const other = await open();
    frames(other, 100);
    loadBattle();
    frames(other, 100, 2);
    const share = await open(); // otra sesión, con el estado cargado
    frames(share, 0);
    expect(data()).toEqual([0, 0]);
  });

  test.each([NaN, -5, 101, 50.5])('una parte que no es válida (%d) es como apagado', async (percent) => {
    const share = await open();
    frames(share, percent);
    loadBattle();
    frames(share, percent, 3);
    expect(pristine()).toBe(true);
    expect(share.percent).toBe(0);
  });
});

test('un estado guardado por otra versión de la app se pone al día', async () => {
  const hooks = buildHooks(sites, block());
  loadBattle();
  for (const { address, bytes: b } of [hooks.block, ...hooks.sites]) put(address, b);
  put(block() + BLOCK_SIZE - 40, [9, 9, 9, 9]);
  put(sites[0].at, buildHooks(sites, block() + 8).sites[0].bytes); // saltaba a otro punto del bloque
  const share = await open();
  frames(share, 50, 2);
  expect(hooked()).toBe(true);
  expect(bytes(block() + 12, BLOCK_SIZE - 12)).toEqual(hooks.block.bytes.slice(12));
  expect(writes.filter((w) => w.address === sites[0].at).map((w) => w.how)).toEqual(['code']);
});

describe('donde no se puede', () => {
  const reason = (x: unknown) => isUnavailable(x) && x.reason;

  test.each([
    ['no está el código del combate', { battleCode: async () => null }],
    ['el código es otro', { battleCode: async () => ({ base: BATTLE_BASE, code: new Uint8Array(64) }) }],
    ['la ROM no se puede leer', { battleCode: async () => Promise.reject(new Error('disco')) }],
  ])('%s: lo dice y no toca nada', async (_what, over) => {
    const share = await open(over);
    loadBattle();
    expect(reason(frames(share, 50, 3))).toBe('Esta versión del juego no permite repartir la experiencia');
    expect(share.percent).toBe(0);
    expect(writes).toEqual([]);
  });

  test('si en su sitio hay algo que no es nuestro, no lo pisa', async () => {
    put(block() + 20, [1]);
    const share = await open();
    frames(share, 50);
    loadBattle();
    expect(reason(frames(share, 50))).toBe('No queda sitio en la memoria del juego para repartir la experiencia');
    expect(pristine()).toBe(true);
    expect(writes).toEqual([]);
  });
});
