import type { Storage } from '@ss-link/core';
import type { DuoSettings, StoryRun } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { Solo } from './solo';

class MemoryStorage implements Storage {
  files = new Map<string, Uint8Array>();
  get = async (key: string) => this.files.get(key) ?? null;
  put = async (key: string, data: Uint8Array) => void this.files.set(key, data);
  savedAt = async () => null;
}

const lira: StoryRun = { story: 'hgss', name: 'Lira', trainerId: 1 };
const eco: StoryRun = { story: 'hgss', name: 'Eco', trainerId: 2 };
const NORMAL: DuoSettings = { difficulty: 'Normal', bosses: null, trainers: null };
const harder: DuoSettings = { difficulty: 'Harder', bosses: 3, trainers: -1 };
const settled = () => new Promise((r) => setTimeout(r, 0));
const read = (s: MemoryStorage, key: string) => JSON.parse(new TextDecoder().decode(s.files.get(key)!)) as unknown;

describe('Solo: los ajustes propios de los combates a solas', () => {
  test('sin partida no hay ajustes', () => {
    const solo = new Solo(new MemoryStorage());
    solo.follow(null);
    expect(solo.settings).toBeNull();
    solo.configure(harder);
    expect(solo.settings).toBeNull();
  });

  test('de fábrica, el juego tal cual: Normal y los dos desfases a null', async () => {
    const solo = new Solo(new MemoryStorage());
    solo.follow(lira);
    expect(solo.settings).toBeNull(); // mientras se lee
    await settled();
    expect(solo.settings).toEqual(NORMAL);
  });

  test('se guardan por partida (historia, ID y nombre en hex) y se recuerdan', async () => {
    const storage = new MemoryStorage();
    const solo = new Solo(storage);
    solo.follow(lira);
    await settled();
    solo.configure(harder);
    expect(solo.settings).toEqual(harder);
    await settled();
    expect(read(storage, 'solo/hgss-1-4c697261.json')).toEqual(harder);

    solo.follow(eco);
    await settled();
    expect(solo.settings).toEqual(NORMAL);
    const again = new Solo(storage);
    again.follow(lira);
    await settled();
    expect(again.settings).toEqual(harder);
  });

  test('lo guardado que no cuadra se descarta, y lo que pide la ventana y no cuadra se ignora', async () => {
    const storage = new MemoryStorage();
    storage.files.set('solo/hgss-1-4c697261.json', new TextEncoder().encode(JSON.stringify({ difficulty: 'Imposible', bosses: 0, trainers: 0 })));
    const solo = new Solo(storage);
    solo.follow(lira);
    await settled();
    expect(solo.settings).toEqual(NORMAL);
    solo.configure({ difficulty: 'Hard', bosses: 99, trainers: null });
    solo.configure('Hard');
    expect(solo.settings).toEqual(NORMAL);
  });

  test('si no se puede leer, de fábrica; sin almacenamiento, duran la sesión', async () => {
    const broken = new MemoryStorage();
    broken.get = () => Promise.reject(new Error('disco'));
    const solo = new Solo(broken);
    solo.follow(lira);
    await settled();
    expect(solo.settings).toEqual(NORMAL);

    const memory = new Solo(null);
    memory.follow(lira);
    expect(memory.settings).toEqual(NORMAL);
    memory.configure(harder);
    expect(memory.settings).toEqual(harder);
  });

  test('avisa al cambiar, y lo leído tarde de otra partida no se mezcla', async () => {
    const storage = new MemoryStorage();
    storage.files.set('solo/hgss-1-4c697261.json', new TextEncoder().encode(JSON.stringify(harder)));
    const solo = new Solo(storage);
    let changes = 0;
    solo.onChange(() => changes++);
    solo.follow(lira);
    solo.follow(eco);
    await settled();
    expect(solo.settings).toEqual(NORMAL);
    expect(changes).toBeGreaterThan(0);
    const before = changes;
    solo.follow(eco); // la misma partida: nada
    expect(changes).toBe(before);
  });
});
