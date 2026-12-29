import type { Boss } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { cartridge, FakeSave } from '../test/fake-save';
import { compareSaves } from './save-diff';

const boss: Boss = {
  key: 'x', name: 'X', awayFrom: [], badge: { bit: 0, name: 'Medalla' }, tm: { item: 394, name: 'MT67' }, gym: [9],
  set: [126], clear: [548], vars: [[0x408c, 1]], items: [{ item: 421, name: 'Vuelo' }], bonus: [{ item: 155, quantity: 3, name: 'Bayas' }],
};

/** Un cartucho con sus dos copias iguales, tras aplicarle `edit`. */
function saved(edit: (save: FakeSave) => void = () => {}) {
  const save = new FakeSave().begin();
  save.setFlag(548);
  save.fill('machines', [[400, 1]]);
  edit(save);
  return cartridge(save.seal(3));
}
const gift = (save: FakeSave) => {
  save.setBadges(1);
  save.bytes[0x1c704] = 26;
  for (const id of [126, 1420 + 9]) save.setFlag(id);
  save.setFlag(548, false);
  save.setVar(0x408c, 1);
  save.fill('machines', [[394, 1], [400, 1], [421, 1]]);
  save.fill('berries', [[155, 3]]);
};
const unexpected = (without: Uint8Array, given: Uint8Array) => compareSaves(without, given, [boss]).filter((c) => !c.expected).map((c) => c.what);

test('dos partidas iguales no tienen diferencias', () => {
  expect(compareSaves(saved(), saved(), [boss])).toEqual([]);
});

test('lo que da el jefe se espera', () => {
  expect(unexpected(saved(), saved(gift))).toEqual([]);
  expect(compareSaves(saved(), saved(gift), [boss]).map((c) => c.what)).toEqual([
    'medalla 0: 0 → 1', 'marca 126: 0 → 1', 'marca 548: 1 → 0', 'marca 1429: 0 → 1', 'variable 0x408c: 0 → 1', 'fecha y brillo de las medallas en la tarjeta',
    'objeto 394 (MT y MO): 0 → 1', 'objeto 421 (MT y MO): 0 → 1', 'objeto 155 (bayas): 0 → 3', 'sumas de comprobación y contadores de los bloques',
  ]);
});

test('lo que no da, no', () => {
  const with_ = (edit: (save: FakeSave) => void) => unexpected(saved(), saved((save) => (gift(save), edit(save))));
  expect(with_((s) => s.setFlag(127))).toEqual(['marca 127: 0 → 1']);
  expect(with_((s) => s.setVar(0x408d, 2))).toEqual(['variable 0x408d: 0 → 2']);
  expect(with_((s) => s.fill('berries', [[155, 4]]))).toEqual(['objeto 155 (bayas): 0 → 4']);
  expect(with_((s) => s.fill('medicine', [[17, 1]]))).toEqual(['objeto 17 (medicinas): 0 → 1']);
  expect(with_((s) => s.setBadges(3))).toEqual(['medalla 1: 0 → 1']);
  expect(with_((s) => s.bytes.set([1, 2], 0x400))).toEqual(['0x400 a 0x401 de la partida']);
});

test('la segunda copia tiene que ser como la primera', () => {
  const given = saved(gift);
  given[0x24000 + 0x500] ^= 1;
  expect(unexpected(saved(), given)).toEqual(['0x24500 de la segunda copia']);
});
