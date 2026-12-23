import type { RomReader } from '@ss-link/core';
import { encodeText4 } from '@ss-link/family-pokemon';
import { ARM9_PREFIX, narcFile, ndsRom, withArm9 } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { dataFor, game } from '../game';
import { gameText } from './names';

/** Un archivo de mensajes de la 4.ª generación con esos textos, cifrado como lo hace el juego. */
function encodeMessages(texts: string[], seed: number): Uint8Array {
  const units = texts.map((t) => [...encodeText4(t)]);
  const tableEnd = 4 + texts.length * 8;
  const size = tableEnd + units.reduce((n, u) => n + u.length * 2, 0);
  const buf = new Uint8Array(size);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, texts.length, true);
  dv.setUint16(2, seed, true);
  let at = tableEnd;
  units.forEach((u, i) => {
    const key = Math.imul(Math.imul(seed, 0x2fd) & 0xffff, i + 1) & 0xffff;
    const k2 = (key | (key << 16)) >>> 0;
    dv.setUint32(4 + i * 8, (at ^ k2) >>> 0, true);
    dv.setUint32(8 + i * 8, (u.length ^ k2) >>> 0, true);
    let ck = Math.imul(0x91bd3, i + 1) & 0xffff;
    u.forEach((c, j) => {
      dv.setUint16(at + j * 2, c ^ ck, true);
      ck = (ck + 0x493d) & 0xffff;
    });
    at += u.length * 2;
  });
  return buf;
}

const MOVES = ['-', 'Destructor', 'Síntesis'];
const ABILITIES = ['-', 'Hedor'];
const ITEMS = ['-', 'Master Ball', 'Ultra Ball'];
const PLACES = ['Lugar misterioso', 'Pueblo Primavera', 'Ruta 31', ''];

const LOAD = 0x02000000;
const MAPS = 540;
/** Dónde ponen la función y la tabla de mapas `codeWith` dentro de su código. */
const FN_AT = 0x40;
const TABLE_AT = 0x80;

/**
 * El código principal de una ROM de mentira, con la función del juego que da el sitio de un mapa (`b508 … bd08`, con su
 * constante detrás) y su tabla de mapas (540 en HG/SS) de 24 bytes: el sitio de cada uno en `+0x12`, y el byte de al lado lleno.
 */
function codeWith(sections: Record<number, number>, { print = 0x8a40, twice = false, maps = MAPS } = {}): Uint8Array {
  const body = new Uint8Array(TABLE_AT + maps * 24);
  const dv = new DataView(body.buffer);
  const fn = (at: number) => {
    [0xb508, 0xf7ff, 0xff00, 0x2118, 0x4341, 0x4803, 0x1840, print, 0x0600, 0x0e00, 0xbd08, 0x46c0].forEach((h, i) => dv.setUint16(at + i * 2, h, true));
    dv.setUint32(at + 24, LOAD + ARM9_PREFIX + TABLE_AT, true);
  };
  fn(FN_AT);
  if (twice) fn(FN_AT - 0x20);
  for (let m = 0; m < maps; m++) body[TABLE_AT + m * 24 + 0x13] = 0x55;
  for (const [map, section] of Object.entries(sections)) body[TABLE_AT + Number(map) * 24 + 0x12] = section;
  return body;
}

/**
 * Lo mismo como en Diamante: dos funciones seguidas que solo cambian en la columna que leen. La primera, la del sitio, lee
 * los 16 bits, y su constante ya apunta a la columna `+0x12`; la otra, un byte.
 */
function dpCodeWith(sections: Record<number, number>, { read = 0x5a40, twice = false } = {}): Uint8Array {
  const maps = 559;
  const body = new Uint8Array(TABLE_AT + 0x40 + maps * 24);
  const dv = new DataView(body.buffer);
  const pair = (at: number) =>
    [[read, 0x12], [0x5c40, 0x16]].forEach(([load, column], n) => {
      [0xb508, 0xf7ff, 0xff00, 0x2118, 0x4341, 0x4801, load, 0xbd08].forEach((h, i) => dv.setUint16(at + n * 20 + i * 2, h, true));
      dv.setUint32(at + n * 20 + 16, LOAD + ARM9_PREFIX + TABLE_AT + 0x40 + column, true);
    });
  pair(FN_AT);
  if (twice) pair(FN_AT + 0x30);
  for (const [map, section] of Object.entries(sections)) dv.setUint16(TABLE_AT + 0x40 + Number(map) * 24 + 0x12, section, true);
  return body;
}

/** Una ROM con el paquete de textos: 751 archivos, casi todos vacíos, y los de movimientos, habilidades, objetos y sitios. */
function rom(files: Record<string, Uint8Array> | null = null, code: Uint8Array | null = codeWith({ 35: 2, 60: 1, 539: 3 })) {
  const empty = encodeMessages([], 1);
  const list = Array.from({ length: 751 }, () => empty);
  list[750] = encodeMessages(MOVES, 0x1234);
  list[720] = encodeMessages(ABILITIES, 0x2345);
  list[222] = encodeMessages(ITEMS, 0x3456);
  list[279] = encodeMessages(PLACES, 0x4567);
  const fs = ndsRom(files ?? { 'a/0/2/7': narcFile(list) });
  const bytes = code ? withArm9(fs, code, { load: LOAD }) : fs;
  const reads: number[] = [];
  const reader: RomReader = { read: async (o, n) => (reads.push(n), bytes.slice(o, o + n)) };
  return { reader, reads };
}

describe('gameText', () => {
  test('los nombres de cada lista, de su archivo', async () => {
    const text = gameText(rom().reader, game);
    expect(await text.names('move')).toEqual(MOVES);
    expect(await text.names('ability')).toEqual(ABILITIES);
    expect(await text.names('item')).toEqual(ITEMS);
  });

  test('el texto 0 se devuelve tal cual', async () => {
    expect((await gameText(rom().reader, game).names('move'))?.[0]).toBe('-');
  });

  test('se lee una vez', async () => {
    const { reader, reads } = rom();
    const text = gameText(reader, game);
    await text.names('move');
    const before = reads.length;
    expect(await text.names('move')).toEqual(MOVES);
    expect(reads.length).toBe(before);
  });

  test('sin el paquete, o con un archivo que no cuadra, null', async () => {
    expect(await gameText(rom({ 'a/0/0/0': new Uint8Array(4) }).reader, game).names('move')).toBeNull();
    expect(await gameText(rom({ 'a/0/2/7': narcFile([new Uint8Array(4)]) }).reader, game).names('move')).toBeNull();
    const junk = Array.from({ length: 751 }, () => new Uint8Array([1, 2, 3]));
    expect(await gameText(rom({ 'a/0/2/7': narcFile(junk) }).reader, game).names('item')).toBeNull();
  });

  test('tras un fallo de lectura da null, y se vuelve a intentar', async () => {
    const good = rom().reader;
    let fail = true;
    const text = gameText({ read: async (o, n) => (fail ? Promise.reject(new Error('disco')) : good.read(o, n)) }, game);
    expect(await text.names('move')).toBeNull();
    fail = false;
    expect(await text.names('move')).toEqual(MOVES);
  });

  test('una ROM que no es de DS da null, sin rechazar', async () => {
    const text = gameText({ read: async (_o, n) => new Uint8Array(n) }, game);
    expect(await text.names('move')).toBeNull();
  });

  test('dos llamadas a la vez comparten una sola lectura', async () => {
    const { reader, reads } = rom();
    const text = gameText(reader, game);
    const [a, b] = await Promise.all([text.names('move'), text.names('move')]);
    expect(a).toEqual(MOVES);
    expect(b).toBe(a);
    const once = reads.length;
    await text.names('move');
    expect(reads.length).toBe(once);
  });

  test('en otro programa: su paquete, sus números de archivo y sus mapas', async () => {
    const list = Array.from({ length: 648 }, () => encodeMessages([], 1));
    list[647] = encodeMessages(MOVES, 0x1234);
    list[610] = encodeMessages(ABILITIES, 0x2345);
    list[392] = encodeMessages(ITEMS, 0x3456);
    list[433] = encodeMessages(PLACES, 0x4567);
    // La ROM de Platino trae también el paquete de Diamante y Perla, casi con el mismo nombre: no es el suyo.
    const files = { 'msgdata/msg.narc': narcFile([encodeMessages(['otro'], 1)]), 'msgdata/pl_msg.narc': narcFile(list) };
    const { textFiles, archives, maps } = dataFor('platinum');
    const text = gameText(rom(files, codeWith({ 592: 2 }, { maps: 593 })).reader, { textFiles: textFiles!, archives: archives!, maps: maps! });
    expect(await text.names('move')).toEqual(MOVES);
    expect(await text.names('ability')).toEqual(ABILITIES);
    expect(await text.names('item')).toEqual(ITEMS);
    expect(await text.place!(592)).toBe('Ruta 31');
    expect(await text.place!(593)).toBeNull();
  });

  test('en Diamante: sus números de archivo, y el sitio de la función que lo lee entero', async () => {
    const { textFiles, archives, maps } = dataFor('diamond');
    const data = { textFiles: textFiles!, archives: archives!, maps: maps! };
    const list = Array.from({ length: 624 }, () => encodeMessages([], 1));
    list[588] = encodeMessages(MOVES, 0x1234);
    list[552] = encodeMessages(ABILITIES, 0x2345);
    list[344] = encodeMessages(ITEMS, 0x3456);
    list[382] = encodeMessages(PLACES, 0x4567);
    const files = { 'msgdata/msg.narc': narcFile(list) };
    const text = gameText(rom(files, dpCodeWith({ 344: 2, 558: 1, 7: 0x0102 })).reader, data);
    expect(await text.names('move')).toEqual(MOVES);
    expect(await text.names('ability')).toEqual(ABILITIES);
    expect(await text.names('item')).toEqual(ITEMS);
    expect(await text.place!(344)).toBe('Ruta 31');
    expect(await text.place!(558)).toBe('Pueblo Primavera');
    expect(await text.place!(7)).toBeNull(); // el sitio 0x0102, no el 2
    expect(await text.place!(559)).toBeNull();
    for (const code of [dpCodeWith({ 344: 2 }, { read: 0x5c40 }), dpCodeWith({ 344: 2 }, { twice: true })])
      expect(await gameText(rom(files, code).reader, data).place!(344)).toBeNull();
  });

  describe('el sitio de cada mapa (#135)', () => {
    test('su nombre, por la tabla de mapas del código principal y el archivo de sitios', async () => {
      const text = gameText(rom().reader, game);
      expect(await text.place!(35)).toBe('Ruta 31');
      expect(await text.place!(60)).toBe('Pueblo Primavera');
      expect(await text.place!(0)).toBe('Lugar misterioso');
    });

    test('un mapa que no existe, un sitio sin nombre o sin nombre en la lista es null', async () => {
      const text = gameText(rom(null, codeWith({ 35: 2, 36: 200 })).reader, game);
      expect(await text.place!(540)).toBeNull();
      expect(await text.place!(-1)).toBeNull();
      expect(await text.place!(1.5)).toBeNull();
      expect(await text.place!(36)).toBeNull();
      expect(await gameText(rom().reader, game).place!(539)).toBeNull(); // el texto está vacío
    });

    test('sin la función del juego, o si sale dos veces, null: nunca una tabla adivinada', async () => {
      expect(await gameText(rom(null, null).reader, game).place!(35)).toBeNull();
      expect(await gameText(rom(null, codeWith({ 35: 2 }, { print: 0x8a41 })).reader, game).place!(35)).toBeNull();
      expect(await gameText(rom(null, codeWith({ 35: 2 }, { twice: true })).reader, game).place!(35)).toBeNull();
    });

    test('el código principal se lee una vez', async () => {
      const { reader, reads } = rom();
      const text = gameText(reader, game);
      await text.place!(35);
      const before = reads.length;
      expect(await text.place!(60)).toBe('Pueblo Primavera');
      expect(reads.length).toBe(before);
    });

    test('tras un fallo de lectura da null, y se vuelve a intentar', async () => {
      const good = rom().reader;
      let fail = true;
      const text = gameText({ read: async (o, n) => (fail ? Promise.reject(new Error('disco')) : good.read(o, n)) }, game);
      expect(await text.place!(35)).toBeNull();
      fail = false;
      expect(await text.place!(35)).toBe('Ruta 31');
    });
  });
});
