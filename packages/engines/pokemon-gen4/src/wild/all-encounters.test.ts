import type { RomReader } from '@ss-link/core';
import { ARM9_PREFIX, narcFile, ndsRom, withArm9 } from '@ss-link/system-nds/testing';
import { describe, expect, test, vi } from 'vitest';
import { dataFor, type Program } from '../game';
import { loadAllEncounters, romTables } from './all-encounters';
import { ENCOUNTERS, TABLE } from './encounters';
import { SINNOH } from './sinnoh-table';

const LOAD = 0x02000000;
const TABLE_AT = 0x80;
const [PIDGEY, HOOTHOOT, SENTRET, MAGIKARP] = [16, 163, 161, 129];

/** El código principal con la función que lee las cabeceras de mapa, y en cada cabecera, el número de tabla de salvajes. */
function codeWith(game: Program, tables: Record<number, number>): Uint8Array {
  const body = new Uint8Array(TABLE_AT + game.maps! * 24);
  const dv = new DataView(body.buffer);
  [0xb508, 0xf7ff, 0xff00, 0x2118, 0x4341, 0x4803, 0x1840, 0x8a40, 0x0600, 0x0e00, 0xbd08, 0x46c0].forEach((h, i) => dv.setUint16(0x40 + i * 2, h, true));
  dv.setUint32(0x40 + 24, LOAD + ARM9_PREFIX + TABLE_AT, true);
  for (let map = 0; map < game.maps!; map++) {
    const at = TABLE_AT + map * 24;
    if (game.wildTable === 'johto') body[at] = tables[map] ?? 0xff;
    else dv.setUint16(at + 0x0e, tables[map] ?? 0xffff, true);
  }
  return body;
}

function romOf(game: Program, tables: Record<number, number>, files: Uint8Array[], more: Record<string, Uint8Array> = {}): RomReader {
  const bytes = withArm9(ndsRom({ [game.archives!.encounters]: narcFile(files), ...more }), codeWith(game, tables), { load: LOAD });
  return { read: async (offset, length) => bytes.slice(offset, offset + length) };
}

function johto({ morning = PIDGEY, day = PIDGEY, night = PIDGEY, rod = 0 } = {}): Uint8Array {
  const table = new Uint8Array(ENCOUNTERS.size);
  const dv = new DataView(table.buffer);
  table[TABLE.landRate] = 10;
  for (let i = 0; i < 12; i++) {
    table[ENCOUNTERS.levels + i] = 3;
    dv.setUint16(ENCOUNTERS.morning + i * 2, morning, true);
    dv.setUint16(ENCOUNTERS.day + i * 2, day, true);
    dv.setUint16(ENCOUNTERS.night + i * 2, night, true);
  }
  for (let i = 0; rod && i < 5; i++) {
    table.set([10, 10], TABLE.oldRod + i * 4);
    dv.setUint16(TABLE.oldRod + i * 4 + 2, rod, true);
  }
  return table;
}

function sinnoh({ swarm = PIDGEY, night = PIDGEY } = {}): Uint8Array {
  const table = new Uint8Array(SINNOH.size);
  const dv = new DataView(table.buffer);
  const put = (at: number, n: number) => dv.setUint32(at, n, true);
  put(SINNOH.landRate, 30);
  for (let i = 0; i < 12; i++) {
    put(SINNOH.land + i * 8, 20 + i);
    put(SINNOH.land + i * 8 + 4, PIDGEY);
  }
  for (let at: number = SINNOH.swarm; at < SINNOH.radar + 16; at += 4) put(at, PIDGEY);
  for (const i of [0, 1]) {
    put(SINNOH.swarm + i * 4, swarm);
    put(SINNOH.night + i * 4, night);
  }
  return table;
}

describe('HG/SS', () => {
  const game = dataFor('heart-gold');

  test('si la ROM no se deja leer una vez, la tabla de un mapa se vuelve a pedir', async () => {
    const rom = romOf(game, { 35: 0 }, [johto()]);
    let failing = true;
    const tables = romTables(
      {
        read: async (offset, length) => {
          if (failing) throw new Error('ocupada');
          return rom.read(offset, length);
        },
      },
      game,
    );
    expect(tables(35)).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    failing = false;
    await vi.waitFor(() => expect(tables(35)).toEqual(johto()));
  });

  test('la tabla de un mapa suelto, cuando se ha leído; null si no tiene', async () => {
    const tables = romTables(romOf(game, { 35: 0 }, [johto()]), game);
    expect([tables(35), tables(36)]).toEqual([null, null]);
    await vi.waitFor(() => expect(tables(35)).toEqual(johto()));
    expect(tables(36)).toBeNull();
  });

  test('los de cada mapa con tabla, por el número de su cabecera, con los objetos que pueden llevar', async () => {
    const personal = Array.from({ length: PIDGEY + 1 }, () => new Uint8Array(44));
    personal[PIDGEY][14] = 155;
    const rom = romOf(game, { 35: 1, 60: 0 }, [johto({ morning: SENTRET, day: SENTRET, night: SENTRET }), johto({ rod: MAGIKARP })], {
      [game.archives!.personal]: narcFile(personal),
    });
    expect(await loadAllEncounters(rom, game)).toEqual([
      {
        mapId: 35,
        groups: [
          { method: 'grass', mons: [{ species: PIDGEY, min: 3, max: 3, chance: 100, items: [{ item: 155, chance: 5 }] }] },
          { method: 'old-rod', mons: [{ species: MAGIKARP, min: 10, max: 10, chance: 100, items: [] }] },
        ],
      },
      { mapId: 60, groups: [{ method: 'grass', mons: [{ species: SENTRET, min: 3, max: 3, chance: 100, items: [] }] }] },
    ]);
  });

  test('si la hierba cambia con la franja, un grupo por franja; lo demás, una vez', async () => {
    const areas = await loadAllEncounters(romOf(game, { 35: 0 }, [johto({ night: HOOTHOOT, rod: MAGIKARP })]), game);
    expect(areas?.[0].groups.map((g) => [g.method, g.period, g.mons[0].species])).toEqual([
      ['grass', 'morning', PIDGEY],
      ['grass', 'day', PIDGEY],
      ['grass', 'night', HOOTHOOT],
      ['old-rod', undefined, MAGIKARP],
    ]);
  });

  test('un mapa cuya tabla no está o no cuadra se salta; uno sin salvajes no sale', async () => {
    const rom = romOf(game, { 1: 0, 2: 1, 3: 2, 4: 9 }, [johto(), johto({ day: 900 }), new Uint8Array(ENCOUNTERS.size)]);
    expect((await loadAllEncounters(rom, game))?.map((a) => a.mapId)).toEqual([1]);
  });

  test('un mapa con la tabla de relleno (la entrada de la Zona Safari) no sale', async () => {
    const rom = romOf(game, { 35: 0, [game.fillerMaps![0]]: 0 }, [johto()]);
    expect((await loadAllEncounters(rom, game))?.map((a) => a.mapId)).toEqual([35]);
  });

  test('las lecturas de la ROM van a la vez, no una detrás de otra: el motor las atiende entre fotogramas', async () => {
    const rom = romOf(game, Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i + 1, i])), Array(100).fill(johto()), {
      [game.archives!.personal]: narcFile(Array(494).fill(new Uint8Array(44))),
    });
    let turns = 0;
    let turn: Promise<void> | null = null;
    const slow: RomReader = {
      read: async (at, length) => {
        turn ??= new Promise((done) => setTimeout(() => (turns++, (turn = null), done()), 0));
        await turn;
        return rom.read(at, length);
      },
    };
    expect(await loadAllEncounters(slow, game)).toHaveLength(100);
    expect(turns).toBeLessThan(40);
  });

  test('sin el archivo o sin la tabla de cabeceras, null', async () => {
    const bytes = ndsRom({ [game.archives!.encounters]: narcFile([johto()]) });
    expect(await loadAllEncounters({ read: async (o, n) => bytes.slice(o, o + n) }, game)).toBeNull();
    const other = withArm9(ndsRom({ otro: narcFile([johto()]) }), codeWith(game, { 35: 0 }), { load: LOAD });
    expect(await loadAllEncounters({ read: async (o, n) => other.slice(o, o + n) }, game)).toBeNull();
  });
});

describe('Sinnoh', () => {
  const game = dataFor('platinum');
  const { gardenMap, marshMaps, swarmMaps, archive } = game.wildSpecial!;
  const words = (n: number, species: number) => new Uint8Array(new Uint32Array(n).fill(species).buffer);
  const lists = { [archive]: narcFile([...Array(8).fill(new Uint8Array(4)), words(16, 25), words(32, 46), words(32, 47)]) };

  test('el número de tabla es de 16 bits, y solo hay enjambre en los mapas donde puede haberlo, sin decir si es hoy', async () => {
    const table = sinnoh({ swarm: SENTRET });
    const areas = await loadAllEncounters(romOf(game, { 1: 0, [swarmMaps[0]]: 260 }, Array(261).fill(table)), game);
    expect(areas?.map((a) => [a.mapId, a.groups.map((g) => g.variant)])).toEqual([
      [1, [undefined]],
      [swarmMaps[0], [undefined, 'swarm']],
    ]);
    expect(areas?.[1].groups[1]).toEqual({ method: 'grass', variant: 'swarm', mons: [{ species: SENTRET, min: 20, max: 21, chance: 40, items: [] }] });
  });

  test('los Pokémon del día: todos los que pueden tocar, con su probabilidad el día que tocan', async () => {
    const areas = await loadAllEncounters(romOf(game, { [gardenMap]: 0, [marshMaps[0]]: 1 }, [sinnoh(), sinnoh()], lists), game);
    expect(areas?.map((a) => a.groups.filter((g) => g.variant === 'daily').map((g) => g.mons))).toEqual([
      [[{ species: 25, min: 26, max: 27, chance: 5, items: [] }]],
      [[47, 46].map((species) => ({ species, min: 26, max: 27, chance: 10, items: [] }))],
    ]);
  });

  test('en el Gran Pantano, lo que trae la tabla en los huecos del día no sale nunca', async () => {
    const table = sinnoh();
    for (const i of [6, 7]) new DataView(table.buffer).setUint32(SINNOH.land + i * 8 + 4, SENTRET, true);
    const areas = await loadAllEncounters(romOf(game, { [gardenMap]: 0, [marshMaps[0]]: 0 }, [table], lists), game);
    const grass = (i: number) => areas?.[i].groups.find((g) => !g.variant)?.mons.map((m) => [m.species, m.chance]);
    expect(grass(0)).toEqual([
      [PIDGEY, 90],
      [SENTRET, 10],
    ]); // el Jardín Trofeo, sin la Pokédex Nacional
    expect(grass(1)).toEqual([[PIDGEY, 90]]);
  });

  test('en el Gran Pantano, un Pokémon del día que la tabla ya trae en esos huecos sale con toda su probabilidad', async () => {
    for (const slots of [[6, 7], [6]]) {
      const table = sinnoh();
      for (const i of slots) new DataView(table.buffer).setUint32(SINNOH.land + i * 8 + 4, 47, true);
      const areas = await loadAllEncounters(romOf(game, { [marshMaps[0]]: 0 }, [table], lists), game);
      const daily = areas?.[0].groups.find((g) => g.variant === 'daily');
      expect(daily?.mons.map((m) => [m.species, m.chance])).toEqual([
        [47, 10],
        [46, 10],
      ]);
    }
  });
});

test('cada edición lee las suyas', () => {
  expect(['heart-gold', 'soul-silver', 'platinum', 'diamond', 'pearl'].map((id) => dataFor(id).archives?.encounters)).toEqual([
    'a/0/3/7',
    'a/1/3/6',
    'fielddata/encountdata/pl_enc_data.narc',
    'fielddata/encountdata/d_enc_data.narc',
    'fielddata/encountdata/p_enc_data.narc',
  ]);
});
