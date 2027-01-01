import { encodeMessages5 } from '@ss-link/family-pokemon/testing';
import { expect, test } from 'vitest';
import { program } from '../game';
import { archive, fakeRom, personal } from '../test/fake-rom';
import { tradeRules } from './rules';

const names = Array.from({ length: program.texts.item.count }, (_, i) => (i === 113 || i === 622 ? '???' : `Objeto ${i}`));
const files = (items: Uint8Array) => ({
  [program.archives.messages]: archive(program.texts.item.file + 1, { [program.texts.item.file]: items }),
  [program.archives.species]: archive(650, { 1: personal(), 492: personal({ forms: 2 }), 649: personal() }),
});

test('lo que existe en el juego sale de su ROM: los objetos con nombre propio y las formas de cada especie', async () => {
  const rules = (await tradeRules(fakeRom(files(encodeMessages5(names))).reader))!;
  expect([1, 112, 621, 626].map(rules.items)).toEqual([true, true, true, true]);
  expect([113, 622, 627, 638].map(rules.items)).toEqual([false, false, false, false]);
  expect([1, 492].map(rules.forms)).toEqual([1, 2]);
});

test('sin los nombres no se sabe', async () => {
  expect(await tradeRules(fakeRom(files(new Uint8Array(8))).reader)).toBeNull();
});
