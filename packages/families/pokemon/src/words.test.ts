import { MemoryView } from '@ss-link/core';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { findParties } from './gen4/party';
import { findParties5 } from './gen5/party';
import { addressesOf, wordsOf } from './words';

const BASE = 0x02000000;
const region = (size: number) => ({ name: 'main', base: BASE, size });

describe('addressesOf', () => {
  test('todas las direcciones de una palabra, en orden, también la primera y la última', () => {
    const raw = new Uint8Array(Uint32Array.of(6, 1, 6, 0xffffffff, 6).buffer);
    const words = wordsOf(new MemoryView(region(raw.length), raw));
    expect(addressesOf(words, 6)).toEqual([BASE, BASE + 8, BASE + 16]);
    expect(addressesOf(words, 0xffffffff)).toEqual([BASE + 12]);
    expect(addressesOf(words, 7)).toEqual([]);
  });

  test('solo cuentan las alineadas, y los bytes que sobran al final no molestan', () => {
    const raw = Uint8Array.of(0, 6, 0, 0, 0, 6, 0, 0, 0, 6, 0);
    expect(addressesOf(wordsOf(new MemoryView(region(raw.length), raw)), 6)).toEqual([]);
  });

  test('vale una vista que empieza a mitad de otro bloque de memoria', () => {
    const whole = new Uint8Array(13);
    whole[5] = 6;
    const raw = whole.subarray(1);
    expect(addressesOf(wordsOf(new MemoryView(region(raw.length), raw)), 6)).toEqual([BASE + 4]);
  });
});

// Leer los 4 MiB palabra a palabra para el juego unos 200 ms en QuickJS (#559): aquí se busca con código nativo.
describe('buscar equipos no lee la memoria palabra a palabra', () => {
  afterEach(() => vi.restoreAllMocks());

  test.each([
    ['findParties', findParties],
    ['findParties5', findParties5],
  ])('%s', (_name, find) => {
    const view = new MemoryView(region(0x100000), new Uint8Array(0x100000));
    const reads = vi.spyOn(DataView.prototype, 'getUint32');
    expect(find(view)).toEqual([]);
    expect(reads.mock.calls.length).toBeLessThan(100);
  });
});
