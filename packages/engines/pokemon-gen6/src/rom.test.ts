// Lo que sale de la ROM: los nombres del juego en el idioma de la partida, y los iconos.
import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, MEMORY, PortRegistry, ROM } from '@ss-link/core';
import { GAME_TEXT, type GameText, LEARNSETS, type Learnsets, type MonLook, SPRITES, type SpriteReader } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { gen6Engine } from './index';
import { FakeGame } from './test/fake-game';
import { archive, fakeRom, icon, list, maps, ROM_FILES } from './test/fake-rom';

function open({ rom = fakeRom(), game = new FakeGame(), code = 'EK2A' }: { rom?: ReturnType<typeof fakeRom> | null; game?: FakeGame; code?: string } = {}) {
  const identity = { sha1: '0', header: { title: 'Pokémon Y', gameCode: code }, systemId: '3ds' };
  const match = gen6Engine.identify(identity)!;
  const [capabilities, ports, events] = [new CapabilityRegistry(), new PortRegistry(), new EventBus<CoreEvents>()];
  ports.set(MEMORY, game.memory);
  if (rom) ports.set(ROM, rom.reader);
  const active = gen6Engine.activate({ locale: 'es', rom: identity, match, capabilities, ports, events, memory: () => null }, match);
  let frame = 0;
  return {
    game,
    rom: rom!,
    capabilities,
    dispose: () => active.dispose(),
    text: capabilities.get(GAME_TEXT) as GameText,
    sprites: capabilities.get(SPRITES) as SpriteReader,
    frames: (n: number) => {
      for (let i = 0; i < n; i++) events.emit('frame', ++frame);
    },
  };
}
/** Lo que haya contestado ya, o «esperando». */
const soFar = async <T>(answer: Promise<T>) => Promise.race([answer, new Promise<string>((r) => setTimeout(() => r('esperando'), 20))]);

describe('los nombres', () => {
  test('los de la ROM, en el idioma de la partida', async () => {
    const { text } = open();
    expect(text.generation).toBe(6);
    expect((await text.names('move'))?.[1]).toBe('Destructor');
    expect((await text.names('ability'))?.[1]).toBe('Destructor (habilidad)');
    expect((await text.names('item'))?.[1]).toBe('Destructor (objeto)');
  });

  test('una partida en otro idioma, en el suyo', async () => {
    const { text, game } = open();
    game.language(2);
    expect((await text.names('move'))?.[1]).toBe('Pound');
    expect(await text.place!(259)).toBe('Route 2');
    game.language(7);
    expect(await text.place!(259)).toBe('Ruta 2');
  });

  test('hasta que se carga la partida no se sabe el idioma: esperan, y contestan solos', async () => {
    const game = new FakeGame();
    game.reset();
    const { text, frames } = open({ game });
    const names = text.names('move');
    frames(60);
    expect(await soFar(names)).toBe('esperando');
    expect(await text.place!(259)).toBeNull();
    const started = new FakeGame();
    game.memory.read = started.memory.read;
    started.language(0);
    frames(60);
    expect(await soFar(names)).toBe('esperando');
    started.language(7);
    frames(60);
    expect(((await soFar(names)) as string[])[1]).toBe('Destructor');
  });

  test('al cerrar la sesión, quien esperaba no recibe nada', async () => {
    const game = new FakeGame();
    game.language(0);
    const { text, frames, dispose } = open({ game });
    const names = text.names('move');
    dispose();
    game.language(7);
    frames(60);
    expect(await soFar(names)).toBe('esperando');
  });

  test('una lista con otro número de textos no es la suya; un idioma que la ROM no trae tampoco se inventa', async () => {
    const other = open({ rom: fakeRom({ ...ROM_FILES, 'a/0/7/8': archive(151, { 13: list(617, {}) }) }) });
    expect(await other.text.names('move')).toBeNull();
    const { text, game } = open();
    game.language(3);
    expect(await text.names('move')).toBeNull();
  });

  test('se leen una vez, y un fallo del disco no se queda para siempre', async () => {
    const { text, rom } = open();
    rom.broken = true;
    expect(await text.names('move')).toBeNull();
    expect(await text.place!(259)).toBeNull();
    rom.broken = false;
    const names = await text.names('move');
    const { reads } = rom;
    expect(await text.names('move')).toBe(names);
    expect(rom.reads).toBe(reads);
  });
});

describe('el sitio de cada mapa', () => {
  test('su nombre; sin sitio, con uno que no existe o fuera de la tabla, null', async () => {
    const { text } = open();
    expect(await text.place!(259)).toBe('Ruta 2');
    for (const map of [3, 4, 360, -1, 1.5]) expect(await text.place!(map), String(map)).toBeNull();
  });

  test('una tabla de otro tamaño no es la suya', async () => {
    const { text } = open({ rom: fakeRom({ ...ROM_FILES, 'a/0/1/2': maps({ 259: 12 }, 359) }) });
    expect(await text.place!(259)).toBeNull();
  });
});

describe('los iconos', () => {
  const look = (species: number, over: Partial<MonLook> = {}): MonLook => ({ species, form: 0, egg: false, ...over });
  /** Una ROM que solo trae esos iconos. */
  const only = (...icons: number[]) => fakeRom({ 'a/0/9/3': archive(945, Object.fromEntries(icons.map((n) => [n, icon(n)]))) });
  const drawn = async (l: MonLook, ...icons: number[]) => {
    const sprite = await open({ rom: only(...icons) }).sprites.icon(l);
    return sprite && ((sprite.rgba[0] >> 3) << 5) + (sprite.rgba[1] >> 3);
  };

  // De la tabla del código del juego (0x0053EA98). Van por especie, con las formas intercaladas: no hay regla que valga.
  test.each<[string, MonLook, number]>([
    ['Bulbasaur', look(1), 1],
    ['Venusaur, con su megaforma delante', look(3), 4],
    ['Charmander', look(4), 5],
    ['Fennekin', look(653), 878],
    ['Volcanion', look(721), 942],
    ['Deoxys Ataque', look(386, { form: 1 }), 484],
    ['Unown Z', look(201, { form: 25 }), 271],
    ['Vivillon', look(666, { form: 19 }), 848],
    ['Aegislash filo', look(681, { form: 1 }), 909],
    ['Meowstic hembra', look(678, { form: 1 }), 896],
    ['Unfezant hembra', look(521, { female: true }), 649],
    ['Pyroar hembra', look(668, { female: true }), 833],
    ['un huevo', look(653, { egg: true }), 944],
  ])('%s', async (_, l, n) => {
    expect(await drawn(l, n)).toBe(n);
  });

  test('una forma sin icono propio, o que no existe, lleva el normal', async () => {
    expect(await drawn(look(493, { form: 5 }), 618)).toBe(618);
    expect(await drawn(look(386, { form: 9 }), 486)).toBe(486);
    expect(await drawn(look(386, { form: 1 }), 486)).toBe(486);
  });

  test('a su tamaño, y lo que no está es null', async () => {
    const { sprites } = open({ rom: only(1) });
    expect(await sprites.icon(look(1))).toMatchObject({ width: 40, height: 30 });
    for (const species of [2, 0, 722]) expect(await sprites.icon(look(species))).toBeNull();
  });

  test('se leen una vez, y un fallo del disco no se queda para siempre', async () => {
    const { sprites, rom } = open({ rom: only(1) });
    rom.broken = true;
    expect(await sprites.icon(look(1))).toBeNull();
    rom.broken = false;
    const first = await sprites.icon(look(1));
    expect(first).not.toBeNull();
    const { reads } = rom;
    expect(await sprites.icon(look(1))).toBe(first);
    expect(rom.reads).toBe(reads);
  });
});

describe('lo que falte se dice', () => {
  test('sin poder leer la ROM, por qué', () => {
    const { capabilities } = open({ rom: null });
    for (const key of [GAME_TEXT, SPRITES])
      expect(capabilities.get<unknown>(key), key.id).toEqual({ unavailable: true, reason: expect.stringContaining('ROM') });
  });

  test('de una versión sin datos se ven los iconos; los nombres no, que no se sabe el idioma', () => {
    const { capabilities } = open({ code: 'EK2Z' });
    expect(isUnavailable(capabilities.get(SPRITES))).toBe(false);
    expect(isUnavailable(capabilities.get(GAME_TEXT))).toBe(true);
  });
});

describe('movimientos por nivel', () => {
  const personal = new Uint8Array(64);
  personal.set([0xd2, 2], 0x1c);
  personal[0x20] = 4;
  const files = {
    'a/2/1/8': archive(800, { 386: personal }),
    'a/2/1/4': archive(799, {
      386: Uint8Array.of(1, 0, 5, 0, 255, 255, 255, 255),
      723: Uint8Array.of(52, 0, 11, 0, 1, 0, 1, 0, 255, 255, 255, 255),
      1: Uint8Array.of(1, 0, 99, 0),
    }),
    'a/2/1/2': archive(618, { 1: Uint8Array.of(17, 0, 0, 0, 101, 10), 52: Uint8Array.of(9, 4, 2, 40, 100, 25) }),
    'a/0/7/8': archive(151, { 15: list(618, { 52: 'Puede causar\nquemaduras.' }) }),
  };

  test('el índice de la forma sale de la ficha y los datos de cada movimiento, de la ROM', async () => {
    const { capabilities, game } = open({ rom: fakeRom(files) });
    const reader = capabilities.get(LEARNSETS) as Learnsets;
    expect(await reader.of(386, 2)).toEqual([
      { id: 1, level: 1, type: 'fairy', category: 'status', power: null, accuracy: null, pp: 10, description: '???' },
      { id: 52, level: 11, type: 'fire', category: 'special', power: 40, accuracy: 100, pp: 25, description: 'Puede causar quemaduras.' },
    ]);
    game.language(2);
    expect(await reader.of(386, 4)).toMatchObject([{ id: 1, level: 5, description: null }]);
  });

  test('ni listas truncadas, ni formas usadas como especies, ni fallos del disco', async () => {
    const { capabilities, rom } = open({ rom: fakeRom(files) });
    const reader = capabilities.get(LEARNSETS) as Learnsets;
    rom.broken = true;
    expect(await reader.of(386, 0)).toBeNull();
    rom.broken = false;
    expect(await reader.of(386, 0)).toHaveLength(1);
    expect(await reader.of(1, 0)).toBeNull();
    expect(await reader.of(723, 0)).toBeNull();
  });
});
