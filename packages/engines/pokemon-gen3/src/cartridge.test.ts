// Lo que el motor saca de la ROM: nombres, sitios, iconos y movimientos.
import { type Key, isUnavailable, type RomReader } from '@ss-link/core';
import { encodeText3, GAME_TEXT, LEARNSETS, SPRITES } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { Cartridge, type Peek } from './cartridge';
import { FakeCartridge } from './test/fake-cartridge';
import { FakeGame, romInfo, sessionOf } from './test/fake-game';
import { loadVersions } from './versions';

const versions = loadVersions();

function capability<T>(rom: RomReader, key: Key<T>): T {
  const cap = sessionOf(new FakeGame(), undefined, rom).ctx.capabilities.get(key);
  if (isUnavailable(cap)) throw new Error(cap.reason);
  return cap;
}

describe('los nombres', () => {
  test('los de la ROM, por el número de la app', async () => {
    const cartridge = new FakeCartridge().moves({ 1: 'DESTRUCTOR', 354: 'PSICOATAQUE' }).items({ 13: 'POCIÓN', 376: 'MAPA VIEJO' });
    const text = capability(cartridge.rom, GAME_TEXT);
    expect(text.generation).toBe(3);
    const moves = await text.names('move');
    expect([moves?.length, moves?.[1], moves?.[354]]).toEqual([355, 'DESTRUCTOR', 'PSICOATAQUE']);
    const items = await text.names('item');
    expect([items?.length, items?.[13], items?.[376]]).toEqual([377, 'POCIÓN', 'MAPA VIEJO']);
  });

  test('Bucle Aire es la 77 del juego y la 76 de la app', async () => {
    const names = await capability(new FakeCartridge().abilities({ 75: 'CAPARAZÓN', 76: 'CACOFONÍA', 77: 'BUCLE AIRE' }).rom, GAME_TEXT).names('ability');
    expect(names?.slice(75)).toEqual(['CAPARAZÓN', 'BUCLE AIRE']);
  });

  test('un número sin objeto no tiene nombre', async () => {
    expect((await capability(new FakeCartridge().items({ 52: '????????' }).rom, GAME_TEXT).names('item'))?.[52]).toBe('');
  });

  test('«POKéBLOCK», que el juego escribe con cinco dibujos', async () => {
    const cartridge = new FakeCartridge().items({ 273: 'TUBO xxxxxS' });
    cartridge.bytes.set([0x55, 0x56, 0x57, 0x58, 0x59], cartridge.table('items', 0) + 273 * 44 + 5);
    expect((await capability(cartridge.rom, GAME_TEXT).names('item'))?.[273]).toBe('TUBO POKéBLOCKS');
  });

  test('una lista que no lo es, o que se sale de la ROM, es null', async () => {
    const cartridge = new FakeCartridge().moves({}).items({});
    cartridge.bytes.fill(0xbb, cartridge.table('moves', 0), cartridge.table('moves', 0) + 13);
    cartridge.pointer(0x1c8, cartridge.bytes.length - 100);
    const text = capability(cartridge.rom, GAME_TEXT);
    expect(await text.names('move')).toBeNull();
    expect(await text.names('item')).toBeNull();
    expect(await text.names('ability')).toBeNull(); // un puntero a cero
  });

  test('se leen una vez, y un fallo de lectura se reintenta', async () => {
    const cartridge = new FakeCartridge().moves({ 1: 'POUND' });
    let broken = true;
    const text = capability({ read: (at, size) => (broken ? Promise.reject(new Error('disco')) : cartridge.rom.read(at, size)) }, GAME_TEXT);
    expect(await text.names('move')).toBeNull();
    broken = false;
    expect((await text.names('move'))?.[1]).toBe('POUND');
    const { reads } = cartridge;
    await text.names('move');
    expect(cartridge.reads).toBe(reads);
  });
});

describe('el sitio de un mapa', () => {
  test.each(versions)('en $id, el de su cabecera', async (version) => {
    const cartridge = new FakeCartridge(version).map(0, 9, 0, 'VILLA RAÍZ').map(24, 7, 55, 'CUEVA GRANITO');
    const session = sessionOf(new FakeGame(version), romInfo(version), cartridge.rom);
    const text = session.ctx.capabilities.get(GAME_TEXT);
    if (isUnavailable(text)) throw new Error(text.reason);
    expect(await text.place!(0x0009)).toBe('VILLA RAÍZ');
    expect(await text.place!(0x1807)).toBe('CUEVA GRANITO');
  });

  test('sin nombre, con un sitio que no existe o en un mapa que no hay, null', async () => {
    const text = capability(new FakeCartridge().map(25, 24, 87, '').map(1, 1, 213, '').rom, GAME_TEXT);
    expect(await text.place!(0x1918)).toBeNull();
    expect(await text.place!(0x0101)).toBeNull();
    expect(await text.place!(0x2101)).toBeNull();
  });
});

describe('los movimientos por nivel', () => {
  const TACKLE = [35, 0, 95, 35];

  test('los de la especie, por su número de la Pokédex, con sus datos', async () => {
    // Torchic: el 255 de la nacional y el 280 del juego.
    const cartridge = new FakeCartridge()
      .learnset(280, [
        [1, 33],
        [10, 52],
        [43, 354],
      ])
      .move(33, TACKLE, 'Embiste con|todo el cuerpo.')
      .move(52, [40, 10, 100, 25], 'Ascuas.')
      .move(354, [140, 14, 90, 5], 'Baja el Ataque Esp.');
    const moves = await capability(cartridge.rom, LEARNSETS).of(255, 0);
    expect(moves).toEqual([
      { id: 33, level: 1, type: 'normal', category: 'physical', power: 35, accuracy: 95, pp: 35, description: 'Embiste con todo el cuerpo.' },
      { id: 52, level: 10, type: 'fire', category: 'special', power: 40, accuracy: 100, pp: 25, description: 'Ascuas.' },
      { id: 354, level: 43, type: 'psychic', category: 'special', power: 140, accuracy: 90, pp: 5, description: 'Baja el Ataque Esp.' },
    ]);
  });

  test('el físico y el especial van por el tipo; sin potencia es de estado, y la que no es fija o no falla no se enseña', async () => {
    const cartridge = new FakeCartridge()
      .learnset(1, [
        [1, 247],
        [1, 45],
        [1, 90],
        [1, 174],
        [1, 44],
      ])
      .move(247, [80, 7, 100, 15], 'a')
      .move(45, [0, 0, 100, 40], 'b')
      .move(90, [1, 4, 30, 5], 'c')
      .move(174, [0, 9, 0, 10], 'd')
      .move(44, [60, 17, 100, 25], 'e');
    const moves = await capability(cartridge.rom, LEARNSETS).of(1, 0);
    expect(moves?.map((m) => [m.type, m.category, m.power, m.accuracy])).toEqual([
      ['ghost', 'physical', 80, 100],
      ['normal', 'status', null, 100],
      ['ground', 'physical', null, 30],
      ['unknown', 'status', null, null],
      ['dark', 'special', 60, 100],
    ]);
  });

  test('la «er» de «1.er turno», que es una sola letra del juego', async () => {
    const cartridge = new FakeCartridge().learnset(1, [[1, 76]]).move(76, TACKLE, '1.x turno: absorbe luz.');
    const at = cartridge.bytes.indexOf(encodeText3('x')[0], 0x1d_0000);
    cartridge.bytes[at] = 0x2c;
    expect((await capability(cartridge.rom, LEARNSETS).of(1, 0))?.[0].description).toBe('1.er turno: absorbe luz.');
  });

  test('si falla la lectura de un movimiento, no se queda con la lista a medias', async () => {
    const cartridge = new FakeCartridge()
      .learnset(1, [
        [1, 33],
        [7, 52],
      ])
      .move(33, TACKLE, 'a')
      .move(52, [40, 10, 100, 25], 'b');
    const ember = cartridge.table('moveData', 0) + 52 * 12;
    let broken = true;
    const learnsets = capability(
      { read: (at, size) => (broken && at === ember ? Promise.reject(new Error('disco')) : cartridge.rom.read(at, size)) },
      LEARNSETS,
    );
    expect(await learnsets.of(1, 0)).toBeNull();
    broken = false;
    expect((await learnsets.of(1, 0))?.map((m) => m.id)).toEqual([33, 52]);
  });

  test('una especie que no existe en Esmeralda, o una lista que no se puede leer, null', async () => {
    const cartridge = new FakeCartridge().learnset(280, [[1, 33]]).move(33, TACKLE, 'x');
    const learnsets = capability(cartridge.rom, LEARNSETS);
    expect(await learnsets.of(387, 0)).toBeNull();
    expect(await learnsets.of(0, 0)).toBeNull();
    expect(await learnsets.of(1, 0)).toBeNull();
  });
});

describe('los iconos', () => {
  const [RED, GREEN, BLUE] = [0x001f, 0x03e0, 0x7c00];
  const look = (species: number, form = 0, egg = false) => ({ species, form, egg });
  const cartridge = () => new FakeCartridge().palette(0, { 1: RED, 2: GREEN }).palette(2, { 1: BLUE, 2: RED, 3: GREEN });
  const first = async (c: FakeCartridge, ...args: Parameters<typeof look>) => {
    const sprite = await capability(c.rom, SPRITES).icon(look(...args));
    return sprite && [sprite.width, sprite.height, ...sprite.rgba.slice(0, 4)];
  };

  test('el primer fotograma, por el número del juego y con su paleta', async () => {
    const c = cartridge().icon(1, 0, 1).icon(280, 2, 1);
    expect(await first(c, 1)).toEqual([32, 32, 255, 0, 0, 255]);
    expect(await first(c, 255)).toEqual([32, 32, 0, 0, 255, 255]);
  });

  test('el color 0 es transparente', async () => {
    expect((await first(cartridge().icon(1, 0, 0), 1))?.at(-1)).toBe(0);
  });

  test('las baldosas van de ocho en ocho píxeles', async () => {
    const c = cartridge().icon(1, 0, 1);
    const icon = new DataView(c.bytes.buffer).getUint32(c.table('icons', 0) + 4, true) - 0x0800_0000;
    c.bytes[icon + 32] = 0x12; // la segunda baldosa: su primer píxel es el del medio byte bajo
    const { rgba } = (await capability(c.rom, SPRITES).icon(look(1)))!;
    expect([...rgba.slice(8 * 4, 8 * 4 + 4)]).toEqual([0, 255, 0, 255]);
    expect([...rgba.slice(9 * 4, 9 * 4 + 4)]).toEqual([255, 0, 0, 255]);
  });

  test('el huevo, sea de quien sea', async () => {
    expect(await first(cartridge().icon(1, 0, 1).icon(412, 0, 2), 1, 0, true)).toEqual([32, 32, 0, 255, 0, 255]);
  });

  test('las letras de Unown: la A es la especie, y detrás del huevo van las demás', async () => {
    const c = cartridge().icon(201, 0, 1).icon(413, 0, 2).icon(439, 2, 1);
    expect(await first(c, 201, 0)).toEqual([32, 32, 255, 0, 0, 255]);
    expect(await first(c, 201, 1)).toEqual([32, 32, 0, 255, 0, 255]);
    expect(await first(c, 201, 27)).toEqual([32, 32, 0, 0, 255, 255]);
    expect(await first(c, 201, 28)).toEqual([32, 32, 255, 0, 0, 255]);
  });

  test('Deoxys Velocidad va detrás del normal, que es el de las formas que Esmeralda no trae', async () => {
    const c = cartridge().icon(410, 0, 1, true);
    expect(await first(c, 386, 3)).toEqual([32, 32, 0, 255, 0, 255]);
    for (const form of [0, 1, 2]) expect(await first(c, 386, form)).toEqual([32, 32, 255, 0, 0, 255]);
  });

  test('una especie de otra generación, o sin icono, null', async () => {
    const c = cartridge().icon(1, 0, 1);
    expect(await first(c, 387)).toBeNull();
    expect(await first(c, 2)).toBeNull();
  });
});

test('sin la ROM, lo dice', () => {
  const { capabilities } = sessionOf(new FakeGame()).ctx;
  for (const key of [GAME_TEXT, SPRITES, LEARNSETS] as Key<unknown>[])
    expect(capabilities.get(key)).toEqual({ unavailable: true, reason: 'No se puede leer la ROM' });
});

describe('seguir muchos punteros a la vez', () => {
  const at = (address: number) => 0x0800_0000 + address;
  /** Los dos bytes de cada dirección. */
  const words = (addresses: readonly number[]) => (peek: Peek) => addresses.map((a) => peek(a, 2)?.getUint16(0, true) ?? null);

  test('junta las lecturas, también entre dos trozos, y lo de fuera de la ROM es null', async () => {
    const cartridge = new FakeCartridge();
    cartridge.halves(0x10, [0x1234]);
    cartridge.halves(0x20, [0x4321]);
    cartridge.bytes.set([0xcd, 0xab], 0x1fff);
    const rom = new Cartridge(cartridge.rom, versions[0]);
    expect(await rom.gather(words([at(0x10), at(0x20), at(0x1fff), 0, at(cartridge.bytes.length), at(0x0300_0000)]))).toEqual([
      0x1234,
      0x4321,
      0xabcd,
      null,
      null,
      null,
    ]);
    expect(cartridge.reads).toBe(2); // el primer trozo, y el de detrás de la ROM
  });

  test('un fallo de lectura rechaza, no es que no haya nada', async () => {
    const rom = new Cartridge({ read: () => Promise.reject(new Error('disco')) }, versions[0]);
    await expect(rom.gather(words([at(0x10)]))).rejects.toThrow('disco');
  });
});
