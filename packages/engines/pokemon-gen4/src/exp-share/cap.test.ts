import { MemoryView, type Memory, type MemoryPart } from '@ss-link/core';
import { narcFile, ndsRom, runThumb } from '@ss-link/system-nds/testing';
import { expect, test } from 'vitest';
import { BLOCK_SIZE as DUO_SIZE } from '../duo-battle/program';
import { LOOK_SIZE, MARK } from '../overworld/follower-look';
import { CALLER_SIZE } from '@ss-link/system-nds';
import { BLOCK_SIZE as SHARE_SIZE } from './code';
import { dataFor, hasExp } from '../game';
import { capFor } from '@ss-link/family-pokemon';
import { clipCode, findCap, GameLevelCap } from './cap';
import { leadersOf } from './leaders';
import { texts } from '../texts';

const [hgss, pt, dp] = [dataFor('heart-gold'), dataFor('platinum'), dataFor('diamond')].map((program) => {
  if (!hasExp(program)) throw new Error('Faltan datos de la experiencia');
  return program;
});

test('cuenta las dos regiones, no baja con Fredo y respeta los extremos', () => {
  const cap = (badges: number, offset: number | null) => capFor(leadersOf(hgss, texts.es)!, badges, offset);
  expect(cap(0, -10)).toEqual({ leader: 'Pegaso', level: 13, limit: 3 });
  expect(cap(1, 0).limit).toBe(17);
  expect(cap(63, 0)).toEqual({ leader: 'Fredo', level: 34, limit: 35 });
  expect(cap(255, null)).toEqual({ leader: 'Lance', level: 50, limit: null });
  expect(cap(511, 0).limit).toBe(53);
  expect(cap(65535, 50).limit).toBe(100);
  expect(cap(0, -50).limit).toBe(1);
});

test('en Sinnoh sigue el orden en que se vence a los líderes, y con las ocho medallas espera la campeona', () => {
  const cap = (badges: number) => capFor(leadersOf(pt, texts.es)!, badges, 0);
  // El orden de los bits no es el de la historia: Fantina, la tercera, da el quinto.
  const won = [0, 1, 4, 2, 3, 5, 6, 7].map((_, i, order) => order.slice(0, i + 1).reduce((bits, bit) => bits | (1 << bit), 0));
  expect([0, ...won].map((badges) => cap(badges).limit)).toEqual([14, 22, 26, 32, 37, 41, 44, 50, 62]);
  expect(cap(0b10011)).toEqual({ leader: 'Brega', level: 32, limit: 32 });
  expect(cap(255).leader).toBe('Cintia');
});

test('en Diamante, con los niveles de sus equipos: Fantina es la quinta', () => {
  const won = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => (1 << (n + 1)) - 1);
  expect([0, ...won].map((badges) => capFor(leadersOf(dp, texts.es)!, badges, 0).limit)).toEqual([14, 22, 30, 30, 36, 39, 42, 49, 66]);
  expect(capFor(leadersOf(dp, texts.es)!, 0b1111, 0).leader).toBe('Fantina');
});

/** La comprobación del nivel 100 y la suma, como en HG/SS y Platino, o como en Diamante. */
function battle(diamond = false) {
  const code = new Uint8Array(256);
  const words = new Uint16Array(code.buffer);
  words.set([0x1c30, 0x21a1, 0x2200, 0xf628, 0xfd6a, 0x2864, 0xd100, 0xe085, 0x6860, 0x9009, 0x1c28]);
  words.set([0x9913, 0x1a08, 0x63e0, 0x9913, 0x980e, 0x180a, 0x9213, 0x6863], 97);
  if (diamond) {
    code.fill(0);
    words.set([0x1c30, 0x21a0, 0x2200, 0xf628, 0xfd6a, 0x2864, 0xd07e, 0x6860, 0x9008, 0x1c28]);
    words.set([0x9912, 0x1a08, 0x63e0, 0x9912, 0x980d, 0x180a, 0x9212, 0x6863], 96);
  }
  const base = 0x02245a62;
  return { code, words, base };
}

test('exige las dos huellas únicas del combate', () => {
  const { base, code, words } = battle();
  expect(findCap({ base, code })).toMatchObject({ gate: base + 10, sum: base + 204 });
  expect(findCap({ base, code: new Uint8Array([...code, ...code]) })).toBeNull();
  words[102] = 0;
  expect(findCap({ base, code })).toBeNull();
});

const [LIKE_HGSS, LIKE_DIAMOND] = [
  { amount: 0x38, total: 0x4c },
  { amount: 0x34, total: 0x48 },
];
test('dice dónde guarda cada juego lo que suma', () => {
  expect(findCap(battle())!.stack).toEqual(LIKE_HGSS);
  expect(findCap(battle(true))).toMatchObject({ gate: battle().base + 10, sum: battle().base + 202, stack: LIKE_DIAMOND });
});

test.each(
  [LIKE_HGSS, LIKE_DIAMOND].flatMap((stack) =>
    [
      [9, 81, 48],
      [9, 91, 48],
      [9, 20, 20],
      [60, 81, 0],
    ].map(([exp, award, expected]) => ({ stack, exp, award, expected })),
  ),
)('suma a $exp solo lo que cabe de $award (en $stack.amount)', ({ stack, exp, award, expected }) => {
  const ram = new Uint8Array(4096);
  const view = new DataView(ram.buffer);
  const store32 = (at: number, x: number) => view.setUint32(at, x, true);
  const r = new Uint32Array(16);
  r[0] = award;
  r[1] = exp;
  r[13] = 3504;
  ram.set(clipCode(0, 512, 3000, stack));
  store32(512 + 158 * 4, 57);
  store32(3504 + stack.amount, award);
  runThumb({ r, store32, load16: (at) => view.getUint16(at, true), load32: (at) => view.getUint32(at, true), calls: new Map([[3000, () => 158]]) }, 0);
  expect(view.getUint32(3504 + stack.amount, true)).toBe(expected);
  expect(view.getUint32(3504 + stack.total, true)).toBe(exp + expected);
  expect(r[2]).toBe(exp + expected);
});

test.each([
  ['HG/SS', hgss, { 'a/0/0/2': 'mons', 'a/0/0/3': 'curves' }, [3, 7]],
  ['Platino', pt, { 'poketool/personal/pl_personal.narc': 'mons', 'poketool/personal/pl_growtbl.narc': 'curves' }, [4, 12]],
  ['Diamante', dp, { 'poketool/personal/personal.narc': 'mons', 'poketool/personal/growtbl.narc': 'curves' }, [4, 12]],
] as const)('%s: aplica la curva de la ROM, actualiza al ganar una medalla y restaura un estado al apagar', async (_name, program, paths, [first, second]) => {
  const { base, code } = battle(program === dp);
  // «Si no ha llegado al tope, sigue» (HG/SS y Platino) o «si ha llegado, fuera» (Diamante): el salto del juego, con su mismo destino.
  const jump = program === dp ? [0x7e, 0xd2] : [0, 0xd3];
  const ram = new Uint8Array(0x400000);
  const start = 0x02000000;
  ram.set(code, base - start);
  const view = new DataView(ram.buffer);
  view.setUint32(0x3ffda0, 0x023c0000, true);
  view.setUint32(0x3ffdc4, 0x023e0000, true);
  // Un amigo ya tiene su Pokémon en el mapa (ADR 0049).
  const follower = 0x023e0000 - start - CALLER_SIZE - DUO_SIZE - SHARE_SIZE - LOOK_SIZE;
  view.setUint32(follower, MARK, true);
  const memory = {
    read: (_: string, { address, length }: MemoryPart) =>
      new MemoryView({ name: 'main', base: address, size: length }, ram.slice(address - start, address - start + length)),
    writeCode: (_, pieces) => {
      for (const { address, bytes } of pieces) ram.set(bytes, address - start);
      return true;
    },
  } as Memory;
  const curves = Array.from({ length: 6 }, (_, group) => new Uint8Array(Uint32Array.from({ length: 101 }, (_, n) => n ** 3 + group).buffer));
  const mons = Array.from({ length: 494 }, () => new Uint8Array(20));
  mons[158][19] = 3;
  const narcs = { mons: narcFile(mons), curves: narcFile(curves) };
  const bytes = ndsRom(Object.fromEntries(Object.entries(paths).map(([path, what]) => [path, narcs[what as keyof typeof narcs]])));
  let badges = 0;
  const rule = new GameLevelCap(
    program,
    memory,
    'main',
    () => badges,
    { read: async (a, n) => bytes.slice(a, a + n) },
    Promise.resolve({ base, code }),
    texts.es,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  const gate = base - start + 10;
  rule.apply(-10);
  expect([...ram.slice(gate, gate + 4)]).toEqual([first, 0x28, ...jump]);
  expect(rule.room(158, 2, 9)).toBe(first ** 3 + 3 - 9);
  expect(rule.room(158, first, 9)).toBe(0);
  const state = ram.slice();
  badges = 1;
  for (let i = 0; i < 30; i++) rule.apply(-10);
  expect(ram[gate]).toBe(second);
  expect(rule.room(158, 2, 9)).toBe(second ** 3 + 3 - 9);
  // El estado guardado incluye el código y una partida anterior sin medallas.
  badges = 0;
  ram.set(state);
  rule.apply(-10);
  expect(ram[gate]).toBe(first);
  expect(rule.room(158, 2, 9)).toBe(first ** 3 + 3 - 9);
  rule.apply(null);
  ram.set(state);
  rule.apply(null);
  expect(ram.slice(base - start, base - start + code.length)).toEqual(code);
  expect(rule.room(158, 2, 9)).toBeUndefined();
  expect(view.getUint32(follower, true)).toBe(MARK);
  // Nunca se sobrescribe código desconocido en una de las dos huellas.
  ram[gate + 4] ^= 1;
  rule.apply(-10);
  expect(ram[gate]).toBe(100);
});

test('el siguiente líder, en el idioma de la sesión (ADR 0075)', () => {
  expect(capFor(leadersOf(hgss, texts.en)!, 0, 0)).toEqual({ leader: 'Falkner', level: 13, limit: 13 });
  expect(capFor(leadersOf(pt, texts.en)!, 0, 0).leader).toBe('Roark');
  expect(capFor(leadersOf(dp, texts.en)!, 255, 0).leader).toBe('Cynthia');
});
