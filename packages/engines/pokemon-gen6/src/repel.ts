// El repelente constante en X e Y (ADR 0065): dónde está cada dato que cambia el de la familia. Aquí también hay salvajes que
// no salen de la tabla, sino de un personaje del mapa que está al acecho: a esos se les quita lo lejos que ven.
import type { Locale, RomReader } from '@ss-link/core';
import { GameRepel, type Repel } from '@ss-link/family-pokemon';
import { archives, program } from './game';
import { mapCharacters, openMapFile, wildPart } from './map-file';
import { type Field, readField } from './overworld/field';
import { bytes, follow, type Game, started } from './readers';
import { perMap, romStore } from './rom-files';
import { isLurking } from './wild/special';
import { TABLE } from './wild/table';

const SHAPE = {
  size: TABLE.size,
  // La hierba, las flores de tres colores, el terreno áspero y el agua. Las hordas salen de los encuentros de estos.
  rates: [0, 1, 2, 3, 4, 5],
  width: 1,
  same: Array.from({ length: TABLE.size - TABLE.slots }, (_, i) => TABLE.slots + i),
};
const { sight: SIGHT } = program.map.character;

export function gameRepel(game: Game, locale: Locale, rom: RomReader): Repel {
  const { memory, region } = game;
  const store = romStore(rom);
  const fromRom = perMap(async (map) => {
    const packed = map < archives.maps.count ? await store.file(archives.maps.archive, map) : null;
    const file = packed && openMapFile(packed);
    return file && { tables: file.wild.length === TABLE.size ? [file.wild] : [], lurking: (mapCharacters(file) ?? []).filter(isLurking) };
  });
  const write = (address: number, data: Uint8Array) => memory.write(region, address, data);
  const inGame = () => {
    const at = started(game);
    return typeof at === 'number' ? at : null;
  };
  /** El mapa en marcha, leído una vez en cada `apply`. */
  let field: Field | null = null;

  const repel = new GameRepel(SHAPE, {
    locale,
    read: (address, length) => bytes(game, address, length),
    write,
    unknown: () => started(game) === 'other',
    field() {
      const at = inGame();
      field = at === null ? null : readField(game);
      const zone = at !== null && field ? follow(game, at + program.zone.at) : null;
      const map = zone && bytes(game, zone + program.zone.map, 2);
      if (!field || !zone || !map) return null;
      const file = follow(game, zone + program.zone.file);
      const head = file && bytes(game, file, wildPart.header);
      const part = head ? wildPart.of(head) : null;
      return { map: map[0] | (map[1] << 8), busy: field.busy, table: file && part?.length === TABLE.size ? file + part.from : null };
    },
    steps() {
      const at = inGame();
      const data = at === null ? null : follow(game, at + program.gameData);
      return data === null ? null : data + program.repel;
    },
    romTables: (map) => fromRom(map)?.tables ?? [],
  });

  /** Con cero no ven a nadie. Lo suyo, para devolvérselo, está en la ficha de cada uno en la ROM. */
  const keepSight = (none: boolean) => {
    for (const c of field?.characters.filter(isLurking) ?? []) {
      const wanted = none ? 0 : c.sight || (fromRom(c.tag >>> 16)?.lurking.find((o) => o.id === c.id && o.model === c.model)?.sight ?? 0);
      if (wanted !== c.sight) write(c.at + SIGHT, Uint8Array.of(wanted & 0xff, wanted >> 8));
    }
  };

  return {
    apply(mode) {
      field = null;
      const can = repel.apply(mode);
      if (can === true) keepSight(mode === 'all');
      return can;
    },
  };
}
