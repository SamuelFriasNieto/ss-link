import type { RomReader } from '@ss-link/core';
import type { MonLook } from '@ss-link/family-pokemon';
import { narcFile, ncgrFile, nclrFile, ndsRom } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { filesOf } from './files-of';
import { spriteReader } from './sprites';

const look = (species: number, over: Partial<MonLook> = {}): MonLook => ({ species, form: 0, female: false, shiny: false, egg: false, ...over });

describe('qué archivos son el sprite de cada Pokémon', () => {
  test('una especie: macho o hembra, y la paleta normal o la variocolor', () => {
    expect(filesOf(look(152))).toEqual({ archive: 'a/0/0/4', image: 152 * 6 + 3, otherImage: 152 * 6 + 2, palette: 152 * 6 + 4 });
    expect(filesOf(look(152, { female: true, shiny: true }))).toEqual({ archive: 'a/0/0/4', image: 152 * 6 + 2, otherImage: 152 * 6 + 3, palette: 152 * 6 + 5 });
  });

  // De `GetMonSpriteCharAndPlttNarcIdsEx` (pret/pokeheartgold), mirando al frente.
  test.each<[string, MonLook, number, number]>([
    ['Deoxys Velocidad', look(386, { form: 3 }), 0x07, 0x9e],
    ['Unown A', look(201), 0x09, 0xa0],
    ['Unown ? variocolor', look(201, { form: 27, shiny: true }), 0x3f, 0xa1],
    ['Castform Nieve variocolor', look(351, { form: 3, shiny: true }), 0x47, 0xa9],
    ['Burmy Basura', look(412, { form: 2 }), 0x4d, 0xae],
    ['Wormadam Arena variocolor', look(413, { form: 1, shiny: true }), 0x51, 0xb3],
    ['Shellos Este', look(422, { form: 1 }), 0x57, 0xb8],
    ['Gastrodon Oeste', look(423), 0x5a, 0xba],
    ['Cherrim Soleado variocolor', look(421, { form: 1, shiny: true }), 0x5f, 0xc1],
    ['Arceus', look(493, { form: 17 }), 0x83, 0xe4],
    ['Shaymin Cielo', look(492, { form: 1 }), 0x89, 0xea],
    ['Rotom Corte', look(479, { form: 5 }), 0x95, 0xf6],
    ['Giratina Origen', look(487, { form: 1 }), 0x99, 0xfa],
    ['Pichu Picoreja', look(172, { form: 1 }), 0x9d, 0xfe],
    ['un huevo', look(152, { egg: true, shiny: true }), 0x84, 0xe6],
    ['el huevo de Manaphy', look(490, { egg: true }), 0x85, 0xe7],
  ])('%s', (_name, l, image, palette) => {
    expect(filesOf(l)).toEqual({ archive: 'a/1/1/4', image, otherImage: image, palette });
  });

  test('una forma que el juego no conoce es la normal', () => {
    expect(filesOf(look(386, { form: 9 }))).toEqual(filesOf(look(386)));
    expect(filesOf(look(152, { form: 4 }))).toEqual(filesOf(look(152)));
  });
});

/** Cifra como el juego: XOR con un generador que empieza en la primera palabra, que por eso queda a 0 al descifrar. */
function encrypt(pixels: Uint8Array, seed = 0x1234): Uint8Array {
  const out = pixels.slice();
  const v = new DataView(out.buffer);
  let s = seed;
  for (let i = 0; i < out.length; i += 2) {
    v.setUint16(i, v.getUint16(i, true) ^ (s & 0xffff), true);
    s = (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;
  }
  return out;
}

/** Dos fotogramas de 80×80, uno al lado del otro: en el primero, un píxel del color `color` en (x, y); el segundo, lleno. */
function frames(color: number, x: number, y: number): Uint8Array {
  const px = new Uint8Array((160 * 80) / 2);
  const set = (px_: number, py: number, c: number) => (px[(py * 160 + px_) >> 1] |= c << ((px_ & 1) * 4));
  set(x, y, color);
  for (let py = 0; py < 80; py++) for (let i = 80; i < 160; i++) set(i, py, 5);
  return ncgrFile(160, 80, encrypt(px));
}

const none = new Uint8Array(0);
const RED = 0x001f;
const BLUE = 0x7c00;

/** Una ROM con la especie 1: macho con un punto en (10, 20), hembra con él en (11, 20), normal en rojo y variocolor en azul. */
function rom({ male = frames(1, 10, 20), female = frames(1, 11, 20) } = {}) {
  const palette = (c: number) => nclrFile([0x7fff, c, ...new Array(14).fill(0)]);
  const bytes = ndsRom({ 'a/0/0/4': narcFile([...new Array(6).fill(none), none, none, female, male, palette(RED), palette(BLUE)]) });
  const reads: number[] = [];
  const reader: RomReader = { read: async (o, n) => (reads.push(n), bytes.slice(o, o + n)) };
  return { reader, reads };
}

const pixel = (s: { width: number; rgba: Uint8Array } | null, x: number, y: number) => (s ? [...s.rgba.subarray((y * s.width + x) * 4, (y * s.width + x) * 4 + 4)] : null);

describe('spriteReader', () => {
  test('el primer fotograma, descifrado y con su paleta; el color 0 es transparente', async () => {
    const sprite = await spriteReader(rom().reader).front(look(1));
    expect(sprite).toMatchObject({ width: 80, height: 80 });
    expect(sprite!.rgba).toHaveLength(80 * 80 * 4);
    expect(pixel(sprite, 10, 20)).toEqual([255, 0, 0, 255]);
    expect(pixel(sprite, 11, 20)).toEqual([0, 0, 0, 0]);
    expect(sprite!.rgba.filter((_, i) => i % 4 === 3 && sprite!.rgba[i] > 0)).toHaveLength(1); // nada del segundo fotograma
  });

  test('la hembra con su sprite y el variocolor con su paleta', async () => {
    const sprite = await spriteReader(rom().reader).front(look(1, { female: true, shiny: true }));
    expect(pixel(sprite, 11, 20)).toEqual([0, 0, 255, 255]);
    expect(pixel(sprite, 10, 20)).toEqual([0, 0, 0, 0]);
  });

  // Las especies de un solo sexo dejan vacío el archivo del otro.
  test('si la ROM no tiene sprite de ese sexo, sale el del otro', async () => {
    expect(pixel(await spriteReader(rom({ male: none }).reader).front(look(1)), 11, 20)).toEqual([255, 0, 0, 255]);
  });

  test('lo ya leído no se vuelve a leer', async () => {
    const { reader, reads } = rom();
    const sprites = spriteReader(reader);
    const first = await sprites.front(look(1));
    const before = reads.length;
    expect(await sprites.front(look(1))).toBe(first);
    expect(reads).toHaveLength(before);
  });

  // La forma de un Pokémon de un amigo la dice él: una que no existe no puede ocupar memoria aparte.
  test('dos que se ven igual son el mismo sprite', async () => {
    const sprites = spriteReader(rom().reader);
    const normal = await sprites.front(look(1));
    expect(normal).not.toBeNull();
    for (const form of [1, 30]) expect(await sprites.front(look(1, { form }))).toBe(normal);
  });

  test('lo que no está o no se entiende es null, nunca basura', async () => {
    const sprites = spriteReader(rom({ male: new Uint8Array([1, 2, 3]), female: new Uint8Array([4]) }).reader);
    expect(await sprites.front(look(1))).toBeNull(); // imágenes rotas
    expect(await sprites.front(look(2))).toBeNull(); // no está en el paquete
    expect(await sprites.front(look(1, { egg: true }))).toBeNull(); // no hay paquete de formas
    expect(await spriteReader({ read: async () => none }).front(look(1))).toBeNull(); // no es una ROM
  });

  test('un fallo al leer la ROM no se queda para siempre', async () => {
    const good = rom().reader;
    let broken = true;
    const sprites = spriteReader({ read: async (o, n) => (broken ? Promise.reject(new Error('disco')) : good.read(o, n)) });
    expect(await sprites.front(look(1))).toBeNull();
    broken = false;
    expect(await sprites.front(look(1))).not.toBeNull();
  });
});
