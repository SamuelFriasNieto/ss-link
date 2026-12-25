import type { MonLook } from '@ss-link/family-pokemon';
import { nclrFile, ncgrFile } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { program } from './game';
import { spriteReader } from './sprites';
import { archive, fakeRom, flaky, personal } from './test/fake-rom';

const look = (species: number, over: Partial<MonLook> = {}): MonLook => ({ species, form: 0, egg: false, ...over });

/** Dos fotogramas: el primero, lleno de ese color; el segundo, de otro. */
const icon = (color: number) => ncgrFile(new Uint8Array(1024).fill(color * 0x11, 0, 512).fill(0xff, 512));
/** El color 1 de cada paleta es rojo, verde o azul: así se sabe con cuál se ha pintado. */
const PALETTES = (() => {
  const colors = new Array<number>(48).fill(0x7fff);
  [0x001f, 0x03e0, 0x7c00].forEach((c, i) => (colors[i * 16 + 1] = c));
  return nclrFile(colors);
})();
const NAMES: Record<string, string> = { '255,0,0': 'rojo', '0,255,0': 'verde', '0,0,255': 'azul' };

/** Una ROM que solo trae el icono de ese archivo. */
function rom(file: number, species: Record<number, Uint8Array> = {}, image = icon(1)) {
  return fakeRom({ 'a/0/0/7': archive(1431, { 0: PALETTES, [file]: image }), 'a/0/1/6': archive(669, species) });
}
const colorOf = async (r: ReturnType<typeof rom>, l: MonLook) => {
  const sprite = await spriteReader(r.reader).icon(l);
  return sprite && NAMES[sprite.rgba.subarray(0, 3).join()];
};

// De las funciones del juego que dan el archivo (0x0201BAD8) y la paleta (0x0201BB78) de un icono.
describe('qué icono y qué paleta son los de cada Pokémon', () => {
  test.each<[string, MonLook, number, string]>([
    ['Bulbasaur', look(1), 9, 'verde'],
    ['Charmander', look(4), 15, 'rojo'],
    ['Blastoise', look(9), 25, 'azul'],
    ['Snivy', look(495), 997, 'verde'],
    ['Genesect', look(649), 1305, 'azul'],
    ['un huevo', look(495, { egg: true }), 1307, 'verde'],
    ['el huevo de Manaphy', look(490, { egg: true }), 1309, 'azul'],
    ['Unfezant hembra', look(521, { female: true }), 1050, 'rojo'],
    ['Frillish macho', look(592), 1191, 'rojo'],
    ['Frillish hembra', look(592, { female: true }), 1192, 'verde'],
  ])('%s', async (_, l, file, color) => {
    expect(await colorOf(rom(file), l)).toBe(color);
  });

  test('las formas van detrás de los huevos, donde dicen los datos de la especie', async () => {
    const deerling = { 585: personal({ forms: 4, icon: 49 }) };
    expect(await colorOf(rom(7 + 2 * (652 + 49), deerling), look(585, { form: 1 }))).not.toBeNull();
    expect(await colorOf(rom(7 + 2 * (652 + 51), deerling), look(585, { form: 3 }))).not.toBeNull();
  });

  test('una forma sin icono propio, o que no existe, lleva el normal', async () => {
    const arceus = { 493: personal({ forms: 17, sameIcon: true }) };
    expect(await colorOf(rom(7 + 2 * 493, arceus), look(493, { form: 5 }))).not.toBeNull();
    const shellos = { 422: personal({ forms: 2, icon: 38 }) };
    expect(await colorOf(rom(7 + 2 * 422, shellos), look(422, { form: 2 }))).not.toBeNull();
  });

  // Blanco 2 y Negro 2 tienen formas que estos juegos no: la de un amigo no se puede quedar sin icono.
  test('si falta el de su forma o el de la hembra, el normal', async () => {
    expect(await colorOf(rom(7 + 2 * 585, { 585: personal({ forms: 4, icon: 49 }) }), look(585, { form: 1 }))).not.toBeNull();
    expect(await colorOf(rom(7 + 2 * 592), look(592, { female: true }))).not.toBeNull();
  });
});

describe('spriteReader', () => {
  test('el primer fotograma, de 32×32, con el color 0 transparente', async () => {
    const sprite = await spriteReader(rom(9).reader).icon(look(1));
    expect(sprite).toMatchObject({ width: 32, height: 32 });
    expect(sprite!.rgba).toEqual(Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => [0, 255, 0, 255][i % 4]));
    expect((await spriteReader(rom(9, {}, icon(0)).reader).icon(look(1)))!.rgba.every((v) => v === 0)).toBe(true);
  });

  test('una especie que no es de estos juegos, o un archivo que no es una imagen, es null', async () => {
    expect(await spriteReader(rom(1307).reader).icon(look(650))).toBeNull();
    expect(await spriteReader(rom(9, {}, new Uint8Array([1, 2, 3])).reader).icon(look(1))).toBeNull();
    expect(await spriteReader(fakeRom({ 'a/0/0/0': new Uint8Array(4) }).reader).icon(look(1))).toBeNull();
  });

  test('lo leído no se vuelve a leer, y dos que se ven igual son el mismo', async () => {
    const { reader, reads } = rom(9, { 1: personal() });
    const sprites = spriteReader(reader);
    const first = await sprites.icon(look(1));
    expect(await sprites.icon(look(1, { form: 3 }))).toBe(first);
    const before = reads.length;
    expect(await sprites.icon(look(1))).toBe(first);
    expect(reads).toHaveLength(before);
  });

  test('un fallo al leer la ROM no se queda para siempre', async () => {
    const { reader, fix } = flaky(rom(9).reader);
    const sprites = spriteReader(reader);
    expect(await sprites.icon(look(1))).toBeNull();
    fix();
    expect(await sprites.icon(look(1))).not.toBeNull();
  });

  test('hay una paleta para cada icono', () => {
    expect(program.icons.palettes).toMatch(/^[012]{712}$/);
  });
});
