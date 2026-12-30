import { encodeMessages5 } from '@ss-link/family-pokemon/testing';
import { expect, test } from 'vitest';
import { learnsetReader } from './learnsets';
import { archive, fakeRom, flaky, personal } from './test/fake-rom';

/** Una lista como la guarda el juego: el movimiento y el nivel, y 0xFFFF 0xFFFF para acabar. */
const list = (...moves: [level: number, move: number][]) =>
  new Uint8Array(Uint16Array.from([...moves.flatMap(([level, move]) => [move, level]), 0xffff, 0xffff]).buffer);
/** Un movimiento de la ROM: 36 bytes. */
const move = (type: number, category: number, power: number, accuracy: number, pp: number) =>
  Uint8Array.from({ length: 36 }, (_, i) => [type, 9, category, power, accuracy, pp][i] ?? 0);

const MOVES = { 1: move(0, 1, 40, 100, 35), 2: move(9, 2, 95, 100, 15), 3: move(13, 0, 0, 101, 20), 4: move(4, 1, 1, 100, 30), 5: move(16, 1, 60, 100, 10) };
const TEXTS = Array.from({ length: 560 }, (_, i) => (i === 2 ? 'Ataca con llamas que\ufffepueden quemar.' : `Texto ${i}.`));

function romWith({
  lists = {} as Record<number, Uint8Array>,
  species = {} as Record<number, Uint8Array>,
  moves = MOVES as Record<number, Uint8Array> | null,
  texts = TEXTS,
} = {}) {
  return fakeRom({
    'a/0/1/8': archive(668, lists),
    'a/0/1/6': archive(669, species),
    'a/0/0/2': archive(288, { 202: encodeMessages5(texts) }),
    ...(moves ? { 'a/0/2/1': archive(560, moves) } : {}),
  });
}

test('cada movimiento con su nivel, sus datos y su descripción en una línea', async () => {
  const { reader } = romWith({ lists: { 495: list([1, 1], [7, 2], [100, 3]) } });
  expect(await learnsetReader(reader).of(495, 0)).toEqual([
    { id: 1, level: 1, type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, description: 'Texto 1.' },
    { id: 2, level: 7, type: 'fire', category: 'special', power: 95, accuracy: 100, pp: 15, description: 'Ataca con llamas que pueden quemar.' },
    // La precisión 101 es de los que no fallan: el juego no enseña ninguna.
    { id: 3, level: 100, type: 'psychic', category: 'status', power: null, accuracy: null, pp: 20, description: 'Texto 3.' },
  ]);
});

test('la potencia 1 es «no tiene una fija», y los tipos no llevan «???» en medio', async () => {
  const { reader } = romWith({ lists: { 1: list([5, 4], [6, 5]) } });
  expect(await learnsetReader(reader).of(1, 0)).toMatchObject([
    { type: 'ground', power: null },
    { type: 'dark', power: 60 },
  ]);
});

test('van por nivel aunque la ROM no los tenga en orden, y los del mismo nivel como estaban', async () => {
  const { reader } = romWith({ lists: { 1: list([20, 1], [9, 2], [9, 1]) } });
  expect((await learnsetReader(reader).of(1, 0))?.map((m) => [m.level, m.id])).toEqual([
    [9, 2],
    [9, 1],
    [20, 1],
  ]);
});

test('una forma con datos propios tiene su lista; las demás, la de su especie', async () => {
  const lists = { 479: list([1, 1]), 657: list([2, 1]), 661: list([3, 1]), 585: list([4, 1]) };
  const { reader } = romWith({ lists, species: { 479: personal({ forms: 6, data: 657 }), 585: personal({ forms: 4 }) } });
  const level = async (species: number, form: number) => (await learnsetReader(reader).of(species, form))?.[0].level;
  expect([await level(479, 0), await level(479, 1), await level(479, 5), await level(479, 6), await level(585, 2)]).toEqual([1, 2, 3, 1, 4]);
});

// Detrás de las especies van las formas: el 650 es Deoxys Ataque.
test('una especie que no existe, una lista vacía o una ROM sin los datos es null', async () => {
  expect(await learnsetReader(romWith({ lists: { 650: list([1, 1]) } }).reader).of(650, 0)).toBeNull();
  expect(await learnsetReader(romWith().reader).of(1, 0)).toBeNull();
  expect(await learnsetReader(romWith({ lists: { 1: list([1, 1]) }, moves: null }).reader).of(1, 0)).toBeNull();
});

test('sin descripciones, o con otro número de ellas, salen los demás datos', async () => {
  const { reader } = romWith({ lists: { 1: list([1, 1]) }, texts: ['uno', 'dos'] });
  expect(await learnsetReader(reader).of(1, 0)).toMatchObject([{ id: 1, pp: 35, description: null }]);
});

test('en japonés las descripciones están un archivo más allá; los nombres no se dan por descripciones', async () => {
  const names = Array.from({ length: 560 }, (_, i) => `Nombre ${i}`);
  const at = (files: Record<number, string[]>) =>
    fakeRom({
      'a/0/1/8': archive(668, { 1: list([1, 1]) }),
      'a/0/1/6': archive(669, {}),
      'a/0/0/2': archive(288, Object.fromEntries(Object.entries(files).map(([n, t]) => [n, encodeMessages5(t)]))),
      'a/0/2/1': archive(560, MOVES),
    }).reader;
  expect(await learnsetReader(at({ 203: TEXTS, 204: names })).of(1, 0)).toMatchObject([{ description: 'Texto 1.' }]);
  expect(await learnsetReader(at({ 202: names, 203: names })).of(1, 0)).toMatchObject([{ description: null }]);
});

test('un fallo al leer es null, y a la siguiente se vuelve a intentar', async () => {
  const { reader, fix } = flaky(romWith({ lists: { 1: list([1, 1]) } }).reader);
  const learnsets = learnsetReader(reader);
  expect(await learnsets.of(1, 0)).toBeNull();
  fix();
  expect(await learnsets.of(1, 0)).toHaveLength(1);
});
