import type { RomReader } from '@ss-link/core';
import type { MonLook } from '@ss-link/family-pokemon';
import { narcFile, ncgrFile, nclrFile, ndsRom } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { dataFor } from '../game';
import { iconOf } from './icon-of';
import { spriteReader } from './sprites';

const look = (species: number, over: Partial<MonLook> = {}): MonLook => ({ species, form: 0, egg: false, ...over });

// De `GetMonIconNaixEx` y `GetMonIconPaletteEx` (pret/pokeheartgold).
describe('qué icono y qué paleta son los de cada Pokémon', () => {
  test.each<[string, MonLook, number, number]>([
    ['Bulbasaur', look(1), 8, 1],
    ['Charmander', look(4), 11, 0],
    ['Caterpie', look(10), 17, 1],
    ['Chikorita', look(152), 159, 1],
    ['un huevo', look(152, { egg: true }), 501, 1],
    ['el huevo de Manaphy', look(490, { egg: true }), 502, 2],
  ])('%s', (_name, l, image, palette) => {
    expect(iconOf(l)).toEqual({ image, palette });
  });

  test.each<[string, number, number, number]>([
    ['Deoxys Velocidad', 386, 3, 505],
    ['Unown ?', 201, 27, 533],
    ['Burmy Basura', 412, 2, 535],
    ['Wormadam Basura', 413, 2, 537],
    ['Shellos Este', 422, 1, 538],
    ['Gastrodon Este', 423, 1, 539],
    ['Giratina Origen', 487, 1, 540],
    ['Shaymin Cielo', 492, 1, 541],
    ['Rotom Corte', 479, 5, 546],
  ])('con su forma: %s', (_name, species, form, image) => {
    expect(iconOf(look(species, { form })).image).toBe(image);
  });

  test('una forma sin icono propio, o que no existe, lleva el normal', () => {
    for (const [species, form] of [
      [386, 4],
      [201, 28],
      [493, 5],
      [152, 4],
    ])
      expect(iconOf(look(species, { form }))).toEqual(iconOf(look(species)));
  });
});

/**
 * Dos fotogramas de 32×32, uno debajo del otro, en baldosas de 8×8: en el primero, el píxel (x, y) con ese color; el
 * segundo, lleno.
 */
function frames(color: number, x: number, y: number): Uint8Array {
  const data = new Uint8Array(1024).fill(0x55, 512);
  const tile = (y >> 3) * 4 + (x >> 3);
  data[tile * 32 + (y & 7) * 4 + ((x & 7) >> 1)] = color << ((x & 1) * 4);
  return ncgrFile(data);
}

const none = new Uint8Array(0);
const ICONS = 'a/0/2/0';

/** Una ROM con el icono de la especie 1 (archivo 8, paleta 1): un punto en (13, 22) del color 2 de su paleta, rojo. */
function rom(icon = frames(2, 13, 22), path = ICONS) {
  const colors = new Array(48).fill(0x7fff);
  colors[16 + 2] = 0x001f;
  const bytes = ndsRom({ [path]: narcFile([nclrFile(colors), ...new Array(7).fill(none), icon]) });
  const reads: number[] = [];
  const reader: RomReader = { read: async (o, n) => (reads.push(n), bytes.slice(o, o + n)) };
  return { reader, reads };
}

describe('spriteReader', () => {
  // Detrás del último de la 4.ª generación están los de los huevos y las formas: el 494 no puede salir como uno de ellos.
  test('una especie de la 5.ª generación no tiene icono en estos juegos; su huevo, sí', async () => {
    const { reader, reads } = rom();
    expect(await spriteReader(reader, ICONS).icon(look(494))).toBeNull();
    expect(reads).toEqual([]);
    expect(iconOf(look(494, { egg: true }))).toEqual(iconOf(look(152, { egg: true })));
  });

  test('el primer fotograma, con su paleta; el color 0 es transparente', async () => {
    const sprite = (await spriteReader(rom().reader, ICONS).icon(look(1)))!;
    expect(sprite).toMatchObject({ width: 32, height: 32 });
    expect(sprite.rgba).toHaveLength(32 * 32 * 4);
    const visible = [...Array(32 * 32).keys()].filter((i) => sprite.rgba[i * 4 + 3]);
    expect(visible).toEqual([22 * 32 + 13]); // en su sitio, y nada del segundo fotograma
    expect([...sprite.rgba.subarray(visible[0] * 4, visible[0] * 4 + 4)]).toEqual([255, 0, 0, 255]);
  });

  test('del paquete de cada programa', async () => {
    const path = dataFor('platinum').archives!.icons;
    expect(await spriteReader(rom(undefined, path).reader, path).icon(look(1))).not.toBeNull();
    expect(await spriteReader(rom(undefined, 'poketool/icongra/poke_icon.narc').reader, path).icon(look(1))).toBeNull(); // el de Diamante y Perla
  });

  // Diamante no tiene iconos para el Rotom con forma, por ejemplo: el amigo que lo lleva puede jugar a Platino.
  test('una forma que esta ROM no trae lleva el icono normal', async () => {
    const colors = new Array(48).fill(0x7fff);
    const files = [nclrFile(colors), ...new Array(7 + 478).fill(none), frames(2, 1, 1)]; // hasta Rotom (479), sin sus formas
    const bytes = ndsRom({ [ICONS]: narcFile(files) });
    const sprites = spriteReader({ read: async (o, n) => bytes.slice(o, o + n) }, ICONS);
    const normal = await sprites.icon(look(479));
    expect(normal).not.toBeNull();
    expect(await sprites.icon(look(479, { form: 5 }))).toEqual(normal);
  });

  test('lo ya leído no se vuelve a leer, y dos que se ven igual son el mismo', async () => {
    const { reader, reads } = rom();
    const sprites = spriteReader(reader, ICONS);
    const first = await sprites.icon(look(1));
    const before = reads.length;
    expect(first).not.toBeNull();
    // La forma de un Pokémon de un amigo la dice él: una que no existe no puede ocupar memoria aparte.
    for (const form of [0, 1, 30]) expect(await sprites.icon(look(1, { form }))).toBe(first);
    expect(reads).toHaveLength(before);
  });

  test('lo que no está o no se entiende es null, nunca basura', async () => {
    for (const bad of [none, new Uint8Array([1, 2, 3]), ncgrFile(new Uint8Array(32))])
      expect(await spriteReader(rom(bad).reader, ICONS).icon(look(1))).toBeNull();
    expect(await spriteReader(rom().reader, ICONS).icon(look(2))).toBeNull(); // no está en el paquete
    expect(await spriteReader({ read: async () => none }, ICONS).icon(look(1))).toBeNull(); // no es una ROM
  });

  test('un fallo al leer la ROM no se queda para siempre', async () => {
    const good = rom().reader;
    let broken = true;
    const sprites = spriteReader({ read: async (o, n) => (broken ? Promise.reject(new Error('disco')) : good.read(o, n)) }, ICONS);
    expect(await sprites.icon(look(1))).toBeNull();
    broken = false;
    expect(await sprites.icon(look(1))).not.toBeNull();
  });
});
