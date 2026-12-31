import { narcFile, ndsRom } from '@ss-link/system-nds/testing';
import { expect, test } from 'vitest';
import { dataFor } from '../game';
import { encodeMessages } from '../testing/messages';
import { learnsetReader } from './learnsets';

const { archives, textFiles } = dataFor('soul-silver');
const game = { archives: archives!, textFiles: textFiles! };
const NONE = new Uint8Array(0);

/** Una lista como la guarda el juego: el movimiento en los 9 bits bajos y el nivel en los 7 altos, y 0xFFFF para acabar. */
const list = (...moves: [level: number, move: number][]) =>
  new Uint8Array(Uint16Array.from([...moves.map(([level, move]) => (level << 9) | move), 0xffff, 0]).buffer);
/** Un movimiento de la ROM: 16 bytes. */
const move = (category: number, power: number, type: number, accuracy: number, pp: number) =>
  Uint8Array.from([0, 0, category, power, type, accuracy, pp, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

const MOVES = [move(0, 0, 0, 0, 0), move(0, 40, 0, 100, 35), move(1, 95, 10, 100, 15), move(2, 0, 14, 0, 20), move(0, 1, 4, 100, 30)];
const TEXTS = ['-', 'Uno.', 'Una ráfaga\nde fuego. ¿Quema?', 'Tres.', 'Una nube sleep-\ninducing. '];

function romWith({ lists = {} as Record<number, Uint8Array>, count = 508, moves = MOVES as Uint8Array[] | null, texts = TEXTS as string[] | null } = {}) {
  const files: Record<string, Uint8Array> = { [game.archives.learnsets]: narcFile(Array.from({ length: count }, (_, i) => lists[i] ?? list([1, 1]))) };
  if (moves) files[game.archives.moves] = narcFile(moves);
  if (texts) files[game.archives.messages] = narcFile([...new Array(game.textFiles.moveInfo).fill(NONE), encodeMessages(texts, 7)]);
  const rom = ndsRom(files);
  return { read: async (offset: number, length: number) => rom.slice(offset, offset + length) };
}

test('cada movimiento con su nivel y sus datos', async () => {
  const moves = await learnsetReader(romWith({ lists: { 156: list([1, 1], [42, 2], [50, 3]) } }), game).of(156, 0);
  expect(moves).toEqual([
    { id: 1, level: 1, type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, description: 'Uno.' },
    // El salto de línea del juego es un espacio, y sus interrogaciones se quedan.
    { id: 2, level: 42, type: 'fire', category: 'special', power: 95, accuracy: 100, pp: 15, description: 'Una ráfaga de fuego. ¿Quema?' },
    { id: 3, level: 50, type: 'psychic', category: 'status', power: null, accuracy: null, pp: 20, description: 'Tres.' },
  ]);
});

test('la potencia 1 de la ROM es «no tiene una fija», como la enseña el juego', async () => {
  expect((await learnsetReader(romWith({ lists: { 1: list([5, 4]) } }), game).of(1, 0))?.[0]).toMatchObject({ type: 'ground', power: null });
});

test('una palabra partida por su guion a final de línea queda junta, y no sobran espacios', async () => {
  expect((await learnsetReader(romWith({ lists: { 1: list([5, 4]) } }), game).of(1, 0))?.[0].description).toBe('Una nube sleep-inducing.');
});

test('van por nivel aunque la ROM no los tenga en orden, y los del mismo nivel como estaban', async () => {
  const moves = await learnsetReader(romWith({ lists: { 1: list([20, 1], [9, 2], [9, 1], [30, 3]) } }), game).of(1, 0);
  expect(moves?.map((m) => [m.level, m.id])).toEqual([
    [9, 2],
    [9, 1],
    [20, 1],
    [30, 3],
  ]);
});

test.each([
  ['Deoxys', 386, 1, 496],
  ['Deoxys', 386, 3, 498],
  ['Wormadam', 413, 2, 500],
  ['Rotom', 479, 5, 507],
  ['Giratina', 487, 1, 501],
  ['Shaymin', 492, 1, 502],
])('%s tiene una lista por forma', async (_, species, form, file) => {
  expect((await learnsetReader(romWith({ lists: { [file]: list([33, 2]) } }), game).of(species, form))?.[0]).toMatchObject({ level: 33, id: 2 });
});

test('una forma sin lista propia usa la de su especie: las que no cambian y las que ese juego aún no tiene', async () => {
  const lists = { 201: list([11, 1]), 487: list([12, 1]) };
  expect((await learnsetReader(romWith({ lists }), game).of(201, 7))?.[0].level).toBe(11); // Unown
  expect((await learnsetReader(romWith({ lists, count: 501 }), game).of(487, 1))?.[0].level).toBe(12); // Giratina en Diamante
});

test('sin descripciones, salen los demás datos; sin las listas o los datos, null', async () => {
  expect((await learnsetReader(romWith({ texts: null }), game).of(1, 0))?.[0]).toMatchObject({ id: 1, pp: 35, description: null });
  expect(await learnsetReader(romWith({ moves: null }), game).of(1, 0)).toBeNull();
  expect(await learnsetReader(romWith({ count: 1 }), game).of(1, 0)).toBeNull();
});

test('un fallo al leer es null, y a la siguiente se vuelve a intentar', async () => {
  const rom = romWith();
  let broken = true;
  const reader = learnsetReader(
    {
      read: async (o, l) => {
        if (broken) throw new Error('disco');
        return rom.read(o, l);
      },
    },
    game,
  );
  expect(await reader.of(1, 0)).toBeNull();
  broken = false;
  expect(await reader.of(1, 0)).toHaveLength(1);
});

test.each(['heart-gold', 'soul-silver', 'platinum', 'diamond', 'pearl'])('%s dice dónde está todo', (id) => {
  const data = dataFor(id);
  expect(data.archives).toMatchObject({ learnsets: expect.any(String), moves: expect.any(String) });
  expect(data.textFiles!.moveInfo).toBe(data.textFiles!.move - 1);
});

// Detrás de las especies van las formas: el 496 es Deoxys Ataque.
test('una especie de la 5.ª generación no tiene lista en estos juegos', async () => {
  expect(await learnsetReader(romWith({ lists: { 496: list([5, 1]) } }), game).of(496, 0)).toBeNull();
});
