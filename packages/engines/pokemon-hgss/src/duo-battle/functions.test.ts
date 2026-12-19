import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { FAKE_POINTERS, fakeLayout, writeFakeCode } from '../test/fake-code';
import { type BattleCode, type BattleFunction, findBattleCode, packCode, PRINTS, unpackCode } from './functions';
import { REPLACED_FUNCTIONS } from './program';

const PART = { name: 'main', base: 0x02000000, size: 0x110000 };
const NAMES = Object.keys(PRINTS) as BattleFunction[];

function game({ from = 0x02030000, skip = [] as BattleFunction[], twice = null as BattleFunction | null } = {}) {
  const raw = new Uint8Array(PART.size);
  const dv = new DataView(raw.buffer);
  const layout = fakeLayout(from);
  const put16 = (a: number, v: number) => dv.setUint16(a - PART.base, v, true);
  const put32 = (a: number, v: number) => dv.setUint32(a - PART.base, v, true);
  writeFakeCode(layout, put16, put32, skip);
  if (twice) {
    const [src, dst] = [layout[twice] - PART.base, 0xf0000 + ((layout[twice] - PART.base) & 3)];
    raw.copyWithin(dst, src, src + 0x100);
  }
  return { view: new MemoryView(PART, raw), layout };
}

test.each([0x02030000, 0x02041234 & ~3])('encuentra todas las funciones y los punteros estén donde estén (0x%s)', (from) => {
  const { view, layout } = game({ from });
  expect(findBattleCode(view)).toEqual({
    fn: layout,
    encounterTaskAt: ((layout.callEncounter + 18 + 4) & ~3) + 8,
    commandsPointer: FAKE_POINTERS.commands,
    syncPointer: FAKE_POINTERS.sync,
  });
});

test.each(NAMES)('sin %s no hay combates en pareja en esa versión, y dice que falta', (name) => {
  expect(findBattleCode(game({ skip: [name] }).view)).toMatchObject({ missing: expect.arrayContaining([name]) as string[] });
});

test('si una función aparece dos veces, no se sabe cuál es y no se usa ninguna', () => {
  expect(findBattleCode(game({ twice: 'newSetup' }).view)).toEqual({ missing: ['newSetup'] });
});

describe('con nuestro código ya puesto, dentro de un estado guardado', () => {
  const patched = () => {
    const { view } = game();
    const code = findBattleCode(view) as BattleCode;
    for (const name of REPLACED_FUNCTIONS) view.raw.fill(0x47, code.fn[name] - PART.base, code.fn[name] - PART.base + 8);
    return { view, code };
  };

  test('las cambiadas ya no tienen su huella, pero se sabe dónde estaban', () => {
    const { view, code } = patched();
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
