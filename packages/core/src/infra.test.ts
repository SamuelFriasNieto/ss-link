import { describe, expect, test } from 'vitest';
import { EventBus } from './events';
import { defineKey } from './keys';
import { PortRegistry } from './ports';
import { romBytes } from './rom-bytes';
import { sha1Hex } from './sha1';

describe('PortRegistry', () => {
  test('guarda y devuelve puertos; un puerto que no existe es undefined', () => {
    const ports = new PortRegistry();
    const CLOCK = defineKey<{ now(): number }>('test.clock');
    const clock = { now: () => 1 };
    ports.set(CLOCK, clock);
    expect(ports.get(CLOCK)).toBe(clock);
    expect(ports.get(defineKey('test.missing'))).toBeUndefined();
  });
});

describe('EventBus', () => {
  test('entrega los eventos a sus suscriptores hasta que se dan de baja', () => {
    const bus = new EventBus<{ frame: number }>();
    const seen: number[] = [];
    const sub = bus.on('frame', (n) => seen.push(n));
    bus.emit('frame', 1);
    sub.dispose();
    bus.emit('frame', 2);
    expect(seen).toEqual([1]);
  });

  test('un suscriptor que falla no impide que lleguen los demás', () => {
    const bus = new EventBus<{ frame: number }>();
    const seen: number[] = [];
    bus.on('frame', () => {
      throw new Error('fallo');
    });
    bus.on('frame', (n) => seen.push(n));
    bus.emit('frame', 7);
    expect(seen).toEqual([7]);
  });
});

describe('romBytes', () => {
  test('da los trozos y la huella de una ROM que ya está en memoria', async () => {
    const bytes = new TextEncoder().encode('abc');
    const rom = romBytes(bytes);
    expect([...(await rom.read(1, 10))]).toEqual([98, 99]);
    expect(await rom.read(5, 2)).toHaveLength(0);
    expect(await rom.sha1()).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    (await rom.read(0, 1))[0] = 0; // es una copia: quien la lee no cambia la ROM
    expect(bytes[0]).toBe(97);
  });
});

describe('sha1Hex', () => {
  test('vector conocido', async () => {
    await expect(sha1Hex(new TextEncoder().encode('abc'))).resolves.toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
  });
});
