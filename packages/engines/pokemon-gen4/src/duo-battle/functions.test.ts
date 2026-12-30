import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { DIAMOND_PRINTS, FAKE_POINTERS, fakeLayout, writeFakeCode, writeFakeWildCode } from '../test/fake-code';
import {
  type BattleCode,
  type BattleFunction,
  findBattleCode,
  findPokedexGetter,
  findWildCode,
  packCode,
  packWild,
  PRINTS,
  unpackCode,
  unpackWild,
} from './functions';
import { REPLACED_FUNCTIONS } from './program';

const PART = { name: 'main', base: 0x02000000, size: 0x110000 };
const NAMES = Object.keys(PRINTS) as BattleFunction[];

function game({ from = 0x02030000, skip = [] as BattleFunction[], twice = null as BattleFunction | null, form = 0 } = {}) {
  const raw = new Uint8Array(PART.size);
  const dv = new DataView(raw.buffer);
  const layout = fakeLayout(from);
  const put16 = (a: number, v: number) => dv.setUint16(a - PART.base, v, true);
  const put32 = (a: number, v: number) => dv.setUint32(a - PART.base, v, true);
  writeFakeCode(layout, put16, put32, skip, form);
  if (twice) {
    const [src, dst] = [layout[twice] - PART.base, 0xf0000 + ((layout[twice] - PART.base) & 3)];
    raw.copyWithin(dst, src, src + 0x100);
  }
  return { view: new MemoryView(PART, raw), layout };
}

/** Las que en Platino son otro código, medido en `CPUS` y `CPUE` (#223). */
const PLATINUM: BattleFunction[] = [
  'sendData',
  'sendHuge',
  'sendDataServer',
  'sendHugeServer',
  'netId',
  'syncInit',
  'syncUpdate',
  'newSetup',
  'loadTrainers',
  'transition',
  'music',
  'encounterTask',
  'copyParty',
];

test('solo tienen otra forma las que en Platino o en Diamante son otro código', () => {
  expect(NAMES.filter((name) => PRINTS[name].length > 1)).toEqual(NAMES.filter((name) => PLATINUM.includes(name) || DIAMOND_PRINTS.includes(name)));
});

test.each(
  [0, 1, 2].flatMap((form) => [
    [0x02030000, form],
    [0x02041234 & ~3, form],
  ]),
)('encuentra todas las funciones y los punteros estén donde estén (0x%s, forma %i)', (from, form) => {
  const { view, layout } = game({ from, form });
  expect(findBattleCode(view)).toEqual({
    fn: layout,
    encounterTaskAt: ((layout.callEncounter + 18 + 4) & ~3) + 8,
    commandsPointer: FAKE_POINTERS.commands,
    syncPointer: FAKE_POINTERS.sync,
  });
});

test.each(NAMES)('sin %s no hay combates en pareja en esa versión, y dice que falta', (name) => {
  for (const form of [0, 1, 2])
    expect(findBattleCode(game({ skip: [name], form }).view)).toMatchObject({ missing: expect.arrayContaining([name]) as string[] });
});

test('si una función aparece dos veces, no se sabe cuál es y no se usa ninguna', () => {
  expect(findBattleCode(game({ twice: 'newSetup' }).view)).toEqual({ missing: ['newSetup'] });
});

describe('con nuestro código ya puesto, dentro de un estado guardado', () => {
  const patched = (form = 0) => {
    const { view } = game({ form });
    const code = findBattleCode(view) as BattleCode;
    for (const name of REPLACED_FUNCTIONS) view.raw.fill(0x47, code.fn[name] - PART.base, code.fn[name] - PART.base + 8);
    return { view, code };
  };

  test.each([0, 1, 2])('las cambiadas ya no tienen su huella, pero se sabe dónde estaban (forma %i)', (form) => {
    const { view, code } = patched(form);
    expect(findBattleCode(view)).toHaveProperty('missing');
    expect(unpackCode(packCode(code), view, REPLACED_FUNCTIONS)).toEqual(code);
  });

  test('recupera un estado anterior a las tres huellas de dificultad', () => {
    const { view, code } = patched();
    const previous = packCode(code);
    previous.splice(previous.length - 6, 3);
    expect(unpackCode([...previous, 0, 0, 0], view, REPLACED_FUNCTIONS)).toEqual(code);
  });

  test('si lo apuntado no es de este juego, no vale', () => {
    const { view, code } = patched();
    expect(unpackCode(packCode({ ...code, fn: { ...code.fn, newSetup: code.fn.music } }), view, REPLACED_FUNCTIONS)).toBeNull();
    expect(unpackCode(packCode({ ...code, fn: { ...code.fn, netId: 0x04000000 } }), view, REPLACED_FUNCTIONS)).toBeNull();
    expect(unpackCode([1, 2, 3], view, REPLACED_FUNCTIONS)).toBeNull();
  });
});

test('la Pokédex de la partida se encuentra dentro de lo que prepara un combate por conexión', () => {
  const { view, layout } = game();
  expect(findPokedexGetter(view, layout.fillLinkSetup)).toBe(FAKE_POINTERS.pokedexGet);
  expect(findPokedexGetter(view, layout.newSetup)).toBeNull();
  view.raw[layout.fillLinkSetup - PART.base] ^= 1;
  expect(findPokedexGetter(view, layout.fillLinkSetup)).toBeNull();
});

describe('los salvajes en pareja', () => {
  const AT = { wildTask: 0x02050c18, walkEncounter: 0x02050b08, createMon: 0x0206e108, roamers: 0x0202d9c4 };
  const HGSS_PART = 21;
  const PT_PART = 25;
  const find = (view: MemoryView, part = HGSS_PART) => findWildCode(view, part);
  const wild = (pointsTo?: number, skip?: keyof typeof AT, form = 0) => {
    const { view } = game();
    const dv = new DataView(view.raw.buffer);
    writeFakeWildCode(
      AT,
      (a, v) => dv.setUint16(a - PART.base, v, true),
      (a, v) => dv.setUint32(a - PART.base, v, true),
      { ...(pointsTo === undefined ? {} : { pointsTo }), form, part: form ? PT_PART : HGSS_PART },
    );
    if (skip) view.raw.fill(0, AT[skip] - PART.base, AT[skip] - PART.base + 0x40);
    return view;
  };

  test('encuentra la tarea del salvaje y dónde la elige el encuentro de andar', () => {
    expect(find(wild())).toEqual({ fn: AT, wildTaskAt: AT.walkEncounter + 0x84 });
  });

  test.each(['wildTask', 'walkEncounter', 'createMon', 'roamers'] as const)('sin %s no hay salvajes en pareja', (name) => {
    expect(find(wild(undefined, name))).toBeNull();
  });

  test('en Platino, otras dos funciones y otra parte de la partida, también con nuestro código ya puesto (#226)', () => {
    const found = find(wild(undefined, undefined, 1), PT_PART)!;
    expect(found).toEqual({ fn: AT, wildTaskAt: AT.walkEncounter + 0x64 });
    expect(unpackWild(packWild(found), wild(0x023d9001, undefined, 1), PT_PART)).toEqual(found);
    // La función que da la parte 21 es allí otra cosa.
    expect(find(wild(undefined, undefined, 1), HGSS_PART)).toBeNull();
  });

  test('si el encuentro de andar no elige esa tarea, no se toca', () => {
    expect(find(wild(0x02012345))).toBeNull();
  });

  test('con nuestro código ya puesto, el literal señala al nuestro, pero se sabe dónde estaba todo', () => {
    const found = find(wild())!;
    const patched = wild(0x023d9001);
    expect(unpackWild(packWild(found), patched, HGSS_PART)).toEqual(found);
    expect(unpackWild(packWild(null), patched, HGSS_PART)).toBeNull();
    expect(unpackWild(packWild({ ...found, fn: { ...found.fn, createMon: found.fn.wildTask } }), patched, HGSS_PART)).toBeNull();
  });
});
