import { nameBosses, TMS_GEN3 } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { BOSSES } from '../story/bosses';
import { emptyCartridge, FakeSave } from '../test/fake-save';
import { texts } from '../texts';
import { compareEmeraldSaves } from './save-diff';

const bosses = nameBosses(BOSSES, texts.es.story, TMS_GEN3);
const petra = bosses.filter((b) => b.key === 'gym-roxanne');
function changes(does: (s: FakeSave) => void, touch: (sram: Uint8Array) => void = () => {}) {
  const [without, given] = [false, true].map((on) => {
    const s = new FakeSave().begin();
    const sram = s.saveTo(emptyCartridge(), 1);
    if (on) does(s);
    s.saveTo(sram, 2);
    if (on) touch(sram);
    return sram;
  });
  return compareEmeraldSaves(without, given, petra);
}
const wrong = (list: ReturnType<typeof changes>) => list.filter((c) => !c.expected).map((c) => c.what);

test('lo que da el jefe se cuenta como suyo', () => {
  const list = changes((s) => {
    s.badge(0);
    s.setFlag(0xa5);
    s.setFlag(0x500 + 265);
    s.setVar(0x4085, 3);
    s.fill('machines', [[327, 1]]);
  });
  expect(list).toHaveLength(5);
  expect(wrong(list)).toEqual([]);
});

test('lo que no da, no: marcas, variables, objetos, otros bytes y la copia de antes', () => {
  expect(wrong(changes((s) => s.badge(1)))).toEqual(['marca 0x868: 0 → 1']);
  expect(wrong(changes((s) => s.setVar(0x40ff, 1)))).toEqual(['variable 0x40ff: 0 → 1']);
  expect(wrong(changes((s) => s.fill('machines', [[327, 2]])))).toEqual(['objeto 327 (MT y MO): 0 → 2']);
  expect(
    wrong(
      changes((s) =>
        s.fill('key', [
          [0, 0],
          [0, 1],
        ]),
      ),
    ),
  ).toHaveLength(1);
  expect(wrong(changes((s) => s.one.put(0x490, Uint8Array.of(1, 1))))).toEqual(['0x490 a 0x491 del primer bloque']);
  expect(wrong(changes((s) => s.two.put(0x20, Uint8Array.of(1))))).toEqual(['0x20 del segundo bloque']);
  expect(
    wrong(
      changes(
        () => {},
        (sram) => (sram[14 * 0x1000 + 5] ^= 1),
      ),
    ),
  ).toEqual(['0x5 del guardado de antes']);
  expect(
    wrong(
      changes(
        () => {},
        (sram) => (sram[30 * 0x1000] ^= 1),
      ),
    ),
  ).toEqual(['0x2000 del resto del cartucho']);
});
