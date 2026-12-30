import { CapabilityRegistry, EventBus, isUnavailable, PortRegistry, ROM, type CoreEvents, type RomReader } from '@ss-link/core';
import { GAME_TEXT, LEARNSETS, SPRITES } from '@ss-link/family-pokemon';
import { encodeMessages5 } from '@ss-link/family-pokemon/testing';
import { narcFile, ndsRom } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { gen5Engine } from './index';
import { gameText } from './text';

/** Una lista con todos sus huecos, y esos nombres en su sitio. */
const list = (count: number, names: Record<number, string>) => encodeMessages5(Array.from({ length: count }, (_, i) => names[i] ?? '???'));
const LISTS: Record<number, Uint8Array> = {
  54: list(627, { 1: 'Master Ball' }),
  89: list(117, { 0: '－－－', 4: 'Pueblo Arcilla', 14: 'Ruta 1', 116: '' }),
  182: list(165, { 1: 'Hedor' }),
  203: list(560, { 235: 'Síntesis' }),
};

/** La tabla de zonas: 48 bytes por mapa, con el sitio en `+0x1A` y otra cosa en el byte de al lado. */
function zones(places: Record<number, number>, maps = 427): Uint8Array {
  const table = new Uint8Array(maps * 48);
  for (let map = 0; map < maps; map++) table.set([places[map] ?? 1, 4], map * 48 + 0x1a);
  return table;
}
const ZONES = zones({ 317: 14, 389: 4, 150: 0, 5: 116, 6: 200 });

function rom({ lists = LISTS, table = ZONES }: { lists?: Record<number, Uint8Array>; table?: Uint8Array } = {}) {
  const messages = Array.from({ length: 288 }, (_, i) => lists[i] ?? new Uint8Array(4));
  const bytes = ndsRom({ 'a/0/0/2': narcFile(messages), 'a/0/1/2': narcFile([table]) }, 'IRAS');
  const reads: number[] = [];
  const reader: RomReader = { read: async (o, n) => (reads.push(n), bytes.slice(o, o + n)) };
  return { reader, reads };
}

describe('los nombres', () => {
  test('cada lista, de su archivo, y dice que son de la 5.ª generación', async () => {
    const text = gameText(rom().reader);
    expect((await text.names('move'))?.[235]).toBe('Síntesis');
    expect((await text.names('ability'))?.[1]).toBe('Hedor');
    expect((await text.names('item'))?.[1]).toBe('Master Ball');
    expect(text.generation).toBe(5);
  });

  test('una lista con otro número de textos es otra lista: null', async () => {
    const text = gameText(rom({ lists: { ...LISTS, 203: list(559, {}) } }).reader);
    expect(await text.names('move')).toBeNull();
    expect(await text.names('item')).not.toBeNull();
  });

  test('en japonés los movimientos están un archivo más allá, y donde los demás los tienen están sus descripciones', async () => {
    const lists = { ...LISTS, 202: list(42, {}), 203: list(560, { 235: 'Se cura\ufffeal sol.' }), 204: list(560, { 235: 'Síntesis' }) };
    expect((await gameText(rom({ lists }).reader).names('move'))?.[235]).toBe('Síntesis');
  });

  test('las descripciones nunca se dan por nombres', async () => {
    const info = list(560, { 235: 'Se cura\ufffeal sol.' });
    expect(await gameText(rom({ lists: { ...LISTS, 202: info, 203: info, 204: info } }).reader).names('move')).toBeNull();
  });

  test('se lee una vez, también si se pide dos veces a la vez', async () => {
    const { reader, reads } = rom();
    const text = gameText(reader);
    const [a, b] = await Promise.all([text.names('move'), text.names('move')]);
    expect(b).toBe(a);
    const before = reads.length;
    await text.names('move');
    expect(reads.length).toBe(before);
  });

  test('si no se puede leer es null, sin rechazar, y se vuelve a intentar', async () => {
    const good = rom().reader;
    let fail = true;
    const text = gameText({ read: async (o, n) => (fail ? Promise.reject(new Error('disco')) : good.read(o, n)) });
    expect(await text.names('move')).toBeNull();
    expect(await text.place!(317)).toBeNull();
    fail = false;
    expect(await text.names('move')).not.toBeNull();
    expect(await text.place!(317)).toBe('Ruta 1');
  });

  test('una ROM sin esos archivos da null', async () => {
    const bytes = ndsRom({ 'a/0/0/0': new Uint8Array(4) });
    const text = gameText({ read: async (o, n) => bytes.slice(o, o + n) });
    expect(await text.names('move')).toBeNull();
    expect(await text.place!(317)).toBeNull();
  });
});

describe('el sitio de cada mapa', () => {
  test('su nombre, por la tabla de zonas', async () => {
    const text = gameText(rom().reader);
    expect(await text.place!(317)).toBe('Ruta 1');
    expect(await text.place!(389)).toBe('Pueblo Arcilla');
  });

  test('un mapa sin sitio, con uno sin nombre o que no existe es null', async () => {
    const text = gameText(rom().reader);
    for (const map of [150, 5, 6, 427, -1, 1.5]) expect(await text.place!(map), String(map)).toBeNull();
  });

  test('una tabla de otro tamaño no es la suya', async () => {
    expect(await gameText(rom({ table: zones({ 317: 14 }, 426) }).reader).place!(317)).toBeNull();
  });
});

describe('GAME_TEXT', () => {
  const activate = (gameCode: string, reader?: RomReader) => {
    const identity = { sha1: '0', header: { title: 'POKEMON', gameCode }, systemId: 'nds' };
    const match = gen5Engine.identify(identity)!;
    const capabilities = new CapabilityRegistry();
    const ports = new PortRegistry();
    if (reader) ports.set(ROM, reader);
    const active = gen5Engine.activate(
      { rom: identity, match, locale: 'es', capabilities, ports, events: new EventBus<CoreEvents>(), memory: () => null },
      match,
    );
    return { text: capabilities.get(GAME_TEXT), active, capabilities };
  };

  test.each(['IRAS', 'IRBS', 'IRAJ'])('se ofrece en %s, también en un idioma sin datos', async (code) => {
    const { text, active, capabilities } = activate(code, rom().reader);
    expect(isUnavailable(text) ? text : await text.place!(317)).toBe('Ruta 1');
    active.dispose();
    expect(isUnavailable(capabilities.get(GAME_TEXT))).toBe(true);
  });

  test('donde no se puede leer la ROM, dice por qué', () => {
    const { capabilities } = activate('IRAS');
    for (const key of [GAME_TEXT, SPRITES, LEARNSETS])
      expect(capabilities.get<unknown>(key), key.id).toEqual({ unavailable: true, reason: expect.stringContaining('ROM') });
  });

  test.each(['IRBS', 'IRAJ'])('los iconos y los movimientos por nivel también se ofrecen en %s', (code) => {
    const { capabilities } = activate(code, rom().reader);
    for (const key of [SPRITES, LEARNSETS]) expect(isUnavailable(capabilities.get<unknown>(key) as object), key.id).toBe(false);
  });
});
