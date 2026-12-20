import type { RomReader } from '@ss-link/core';
import { encodeText4 } from '@ss-link/family-pokemon';
import { narcFile, ndsRom } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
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

/** Una ROM con el paquete de textos: 751 archivos, casi todos vacíos, y los de movimientos, habilidades y objetos. */
function rom(files: Record<string, Uint8Array> | null = null) {
  const empty = encodeMessages([], 1);
  const list = Array.from({ length: 751 }, () => empty);
  list[750] = encodeMessages(MOVES, 0x1234);
  list[720] = encodeMessages(ABILITIES, 0x2345);
  list[222] = encodeMessages(ITEMS, 0x3456);
  const bytes = ndsRom(files ?? { 'a/0/2/7': narcFile(list) });
  const reads: number[] = [];
  const reader: RomReader = { read: async (o, n) => (reads.push(n), bytes.slice(o, o + n)) };
  return { reader, reads };
}

describe('gameText', () => {
  test('los nombres de cada lista, de su archivo', async () => {
    const text = gameText(rom().reader);
    expect(await text.names('move')).toEqual(MOVES);
    expect(await text.names('ability')).toEqual(ABILITIES);
    expect(await text.names('item')).toEqual(ITEMS);
  });

  test('el texto 0 se devuelve tal cual', async () => {
    expect((await gameText(rom().reader).names('move'))?.[0]).toBe('-');
  });

  test('se lee una vez', async () => {
    const { reader, reads } = rom();
    const text = gameText(reader);
    await text.names('move');
    const before = reads.length;
    expect(await text.names('move')).toEqual(MOVES);
    expect(reads.length).toBe(before);
  });

  test('sin el paquete, o con un archivo que no cuadra, null', async () => {
    expect(await gameText(rom({ 'a/0/0/0': new Uint8Array(4) }).reader).names('move')).toBeNull();
    expect(await gameText(rom({ 'a/0/2/7': narcFile([new Uint8Array(4)]) }).reader).names('move')).toBeNull();
    const junk = Array.from({ length: 751 }, () => new Uint8Array([1, 2, 3]));
    expect(await gameText(rom({ 'a/0/2/7': narcFile(junk) }).reader).names('item')).toBeNull();
  });

  test('tras un fallo de lectura da null, y se vuelve a intentar', async () => {
    const good = rom().reader;
    let fail = true;
    const text = gameText({ read: async (o, n) => (fail ? Promise.reject(new Error('disco')) : good.read(o, n)) });
    expect(await text.names('move')).toBeNull();
    fail = false;
    expect(await text.names('move')).toEqual(MOVES);
  });

  test('una ROM que no es de DS da null, sin rechazar', async () => {
    const text = gameText({ read: async (_o, n) => new Uint8Array(n) });
    expect(await text.names('move')).toBeNull();
  });

  test('dos llamadas a la vez comparten una sola lectura', async () => {
    const { reader, reads } = rom();
    const text = gameText(reader);
    const [a, b] = await Promise.all([text.names('move'), text.names('move')]);
    expect(a).toEqual(MOVES);
    expect(b).toBe(a);
    const once = reads.length;
    await text.names('move');
    expect(reads.length).toBe(once);
  });
});
