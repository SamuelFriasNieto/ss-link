import { MemoryView, type Memory } from '@ss-link/core';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dataFor } from '../game';
import { runningField } from './running-field';

const BASE = 0x02000000;
const [CODE, POINTER, FIELD] = [0x0203d1fc, 0x021c09dc, 0x0229fc8c];
const layout = dataFor('platinum').field!;

function setup() {
  const view = new MemoryView({ name: 'main', base: BASE, size: 0x400000 }, new Uint8Array(0x400000));
  const dv = new DataView(view.raw.buffer);
  const put = (address: number, n: number) => dv.setUint32(address - BASE, n, true);
  const read = vi.fn(() => view);
  /** El juego carga su código, con la función que lee el puntero del mapa. */
  const load = () => {
    [0x4804, 0x6800, 0x6840, 0x2800, 0xd101, 0x2000, 0x4770, 0x6940, 0x4770, 0x46c0].forEach((op, i) => dv.setUint16(CODE - BASE + i * 2, op, true));
    put(CODE + 20, POINTER);
  };
  put(POINTER, FIELD);
  put(FIELD + layout.running, 1);
  return { field: runningField({ read } as unknown as Memory, 'main', layout), read, load, put };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('si el código aún no está, lo busca otra vez, como mucho una por segundo', () => {
  const { field, read, load } = setup();
  expect(field()).toBeNull();
  load();
  expect(field()).toBeNull();
  expect(read).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1000);
  expect(field()).toBe(FIELD);
});

test('sin el código, deja de buscar', () => {
  const { field, read } = setup();
  for (let i = 0; i < 30; i++) {
    expect(field()).toBeNull();
    vi.advanceTimersByTime(1000);
  }
  expect(read).toHaveBeenCalledTimes(10);
});

test('sin mapa en marcha, null', () => {
  const { field, load, put } = setup();
  load();
  expect(field()).toBe(FIELD);
  put(FIELD + layout.running, 0);
  expect(field()).toBeNull();
  put(POINTER, 0);
  expect(field()).toBeNull();
});
