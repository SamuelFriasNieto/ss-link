// El repelente constante en Blanco y Negro (ADR 0065): dónde está cada dato que cambia el de la familia.
import type { Memory, RomReader } from '@ss-link/core';
import { GameRepel } from '@ss-link/family-pokemon';
import { program } from './game';
import type { LiveMap } from './overworld/overworld';
import { memoryReader, saveIn } from './readers';
import { perMap, romStore } from './rom-files';
import type { GameVersion } from './versions';
import { TABLE } from './wild/table';
import { openZones } from './zones';

/** En la memoria, el byte del sitio lleva además si hay una tabla cargada. */
const LOADED = 0x80;

const SHAPE = {
  size: TABLE.size,
  // La hierba, la oscura, lo que se mueve al andar, el agua y lo que se mueve en ella. Detrás van las dos de pescar.
  rates: [0, 1, 2, 3, 4],
  width: 1,
  same: Array.from({ length: TABLE.size - TABLE.slots }, (_, i) => TABLE.slots + i),
};

export function gameRepel({ memory, region }: { memory: Memory; region: string }, version: GameVersion, live: LiveMap, rom: RomReader | undefined): GameRepel {
  const { bytes, u32 } = memoryReader(memory, region);
  const store = rom && romStore(rom);
  /** Las de un mapa: una, o una por estación. En las dos ROM, dos estaciones con los mismos huecos tienen las mismas tasas: basta con comparar los huecos. */
  const tables = perMap(async (map) => {
    const zone = store && (await openZones(store))?.(map);
    const file = zone && (await store.file(program.archives.encounters, zone.encounters));
    return file ? Array.from({ length: Math.floor(file.length / TABLE.size) }, (_, i) => file.subarray(i * TABLE.size, (i + 1) * TABLE.size)) : null;
  });
  return new GameRepel(SHAPE, {
    read: bytes,
    write: (address, data) => memory.write(region, address, data),
    unknown: live.unknown,
    field() {
      const field = live.field();
      if (!field) return null;
      const data = u32(field.game + program.data);
      const table = data === null ? null : data + program.wildTable;
      const loaded = table !== null && ((bytes(table + TABLE.place, 1)?.[0] ?? 0) & LOADED) !== 0;
      return { map: field.map, busy: field.busy, table: loaded ? table : null };
    },
    steps() {
      const save = saveIn(u32, version);
      return save === null ? null : save + program.save.repel;
    },
    romTables: (map) => tables(map) ?? [],
  });
}
