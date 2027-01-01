import { cartridge, garcFile } from '@ss-link/system-3ds/testing';
import { describe, expect, test } from 'vitest';
import { archives } from '../game';
import { readZones } from './zones';

const [COUNT, SIZE] = [360, 56];
const table = new Uint8Array(COUNT * SIZE);
const zone = (map: number, matrix: number, flags: number) =>
  new DataView(table.buffer, map * SIZE).setUint16(2, matrix, true) ?? new DataView(table.buffer, map * SIZE).setUint16(0x20, flags, true);
zone(259, 2, 0x6c01);
zone(54, 61, 0x4803);
const rom = (files?: Record<string, Uint8Array>) => {
  const bytes = cartridge({ files });
  return { read: async (at: number, length: number) => bytes.slice(at, at + length) };
};
const packed = (bytes: Uint8Array) => garcFile([...Array.from({ length: 360 }, () => new Uint8Array(4)), bytes]);

describe('readZones: en qué exteriores está cada mapa', () => {
  test('al aire libre, su trozo de mundo; en un interior, que las coordenadas son solo suyas', async () => {
    const zones = await readZones(rom({ 'a/0/1/2': packed(table) }), archives);
    expect([zones!(259), zones!(54)]).toEqual([2, null]);
    expect([zones!(-1), zones!(360), zones!(1.5)]).toEqual([null, null, null]);
  });

  test('sin la tabla que se espera, no se sabe', async () => {
    expect(await readZones(rom({ 'a/0/1/2': packed(new Uint8Array(8)) }), archives)).toBeNull();
    expect(await readZones({ read: () => Promise.reject(new Error('no se lee')) }, archives)).toBeNull();
  });
});
