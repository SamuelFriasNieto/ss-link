import { CapabilityRegistry, EventBus, MEMORY, type Memory, MemoryView, PortRegistry, ROM, type CoreEvents, type RomReader } from '@ss-link/core';
import { gen5Engine } from '../index';
import { loadVersions } from '../versions';

const BASE = 0x02000000;
const CONTROL = 0x0221b598;
const BLOCK = 0x0221bb6c;
const GAME = 0x0224f70c;
const DATA = 0x0224f7b8;

/** Lo que la memoria dice del mapa en marcha y de la partida. Sin `map`, el juego está en el título. */
export interface Live {
  map?: number;
  /** 0, primavera; 3, invierno. */
  season?: number;
  flags?: number[];
  /** El enjambre que ha tocado hoy. */
  outbreak?: number;
}

export function fakeMemory({ map, season = 0, flags = [], outbreak = 0 }: Live): Uint8Array {
  const raw = new Uint8Array(0x400000);
  const dv = new DataView(raw.buffer);
  const w = (address: number, value: number) => dv.setUint32(address - BASE, value, true);
  const { savePointer, gamePointer } = loadVersions()[0];
  w(savePointer, CONTROL);
  w(CONTROL + 0x98, BLOCK);
  raw[BLOCK + 0x21b30 - BASE] = outbreak;
  for (const f of flags) raw[BLOCK + 0x20100 + 0x27c - BASE + (f >> 3)] |= 1 << (f & 7);
  if (map === undefined) return raw;
  w(gamePointer, GAME);
  w(GAME + 0x1c, DATA);
  w(GAME + 0x1c0, map);
  raw[DATA + 0x1c4 - BASE] = season;
  return raw;
}

/** El motor en marcha con esa ROM. `live` se puede cambiar por el camino. */
export function play(code: string, rom: RomReader, start: Live = {}) {
  const identity = { sha1: '0', header: { title: 'POKEMON', gameCode: code }, systemId: 'nds' };
  const match = gen5Engine.identify(identity)!;
  const capabilities = new CapabilityRegistry();
  const ports = new PortRegistry();
  ports.set(ROM, rom);
  let raw = fakeMemory(start);
  const memory = () => new MemoryView({ name: 'main', base: BASE, size: raw.length }, raw);
  gen5Engine.activate({ rom: identity, match, locale: 'es', capabilities, ports, events: new EventBus<CoreEvents>(), memory }, match);
  return { capabilities, go: (live: Live) => void (raw = fakeMemory(live)) };
}

/** El motor en marcha sobre una memoria que se puede cambiar. */
export function playOn(memory: Memory, rom: RomReader | null, code = 'IRAS'): CapabilityRegistry {
  const identity = { sha1: '0', header: { title: 'POKEMON', gameCode: code }, systemId: 'nds' };
  const match = gen5Engine.identify(identity)!;
  const capabilities = new CapabilityRegistry();
  const ports = new PortRegistry();
  ports.set(MEMORY, memory);
  if (rom) ports.set(ROM, rom);
  gen5Engine.activate(
    { rom: identity, match, locale: 'es', capabilities, ports, events: new EventBus<CoreEvents>(), memory: () => memory.read('main') },
    match,
  );
  return capabilities;
}

/** La tabla de zonas: lo que se use de cada mapa. Los demás no tienen nada. */
export function zoneTable(zones: Record<number, { wild?: number; events?: number; scripts?: number }>, maps = 427): Uint8Array {
  const table = new Uint8Array(maps * 48);
  const dv = new DataView(table.buffer);
  for (let map = 0; map < maps; map++) {
    dv.setUint16(map * 48 + 0x06, zones[map]?.scripts ?? 0, true);
    dv.setUint16(map * 48 + 0x14, zones[map]?.wild ?? 0xffff, true);
    dv.setUint16(map * 48 + 0x16, zones[map]?.events ?? 0, true);
  }
  return table;
}
