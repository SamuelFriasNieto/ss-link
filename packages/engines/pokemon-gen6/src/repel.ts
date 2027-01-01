// El repelente constante (ADR 0065): dónde está cada dato que cambia el de la familia. En X e Y también hay salvajes que
// no salen de la tabla, sino de un personaje del mapa que está al acecho: a esos se les quita lo lejos que ven.
import type { Locale, RomReader } from '@ss-link/core';
import { GameRepel, type Repel } from '@ss-link/family-pokemon';
import { mapCharacters, openMapFile } from './map-file';
import { type Field, readField } from './overworld/field';
import { bytes, follow, type Game, started } from './readers';
import { perMap, romStore } from './rom-files';
import { loadedTable } from './wild/loaded';
import { isLurking } from './wild/special';
import { TABLES } from './wild/table';

/** `blocksAll`: está puesto para todos, y con él tampoco hay salvajes en pareja. */
export function gameRepel(game: Game, locale: Locale, rom: RomReader): Repel & Pick<GameRepel, 'blocksAll'> {
  const { memory, region, version } = game;
  const { program, archives, programId } = version;
  const { size, slots, rates } = TABLES[programId];
  const SHAPE = { size, rates, width: 1, same: Array.from({ length: size - slots }, (_, i) => slots + i) };
  const { sight: SIGHT } = program.map.character;
  const store = romStore(rom);
  const fromRom = perMap(async (map) => {
    const packed = map < archives.maps.count ? await store.file(archives.maps.archive, map) : null;
    const file = packed && openMapFile(packed);
    return file && { tables: file.wild.length === size ? [file.wild] : [], lurking: (mapCharacters(file) ?? []).filter(isLurking) };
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
      field = inGame() === null ? null : readField(game);
      const loaded = field && loadedTable(game);
      return field && loaded ? { ...loaded, busy: field.busy } : null;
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

  /** Con los pasos siempre a cero, el jugador acaba de entrar en la hierba: es un estado normal del juego, y no hay nada que deshacer. */
  const keepGrace = () => {
    const { grace } = program;
    const at = grace && inGame();
    const counter = at && follow(game, at + grace.at);
    const now = counter && bytes(game, counter, grace.size);
    if (!now || now[grace.flags] > 3) return;
    const wanted = new Uint8Array(grace.size);
    wanted[grace.flags] = now[grace.flags] | grace.waits;
    if (wanted.some((b, i) => b !== now[i])) write(counter, wanted);
  };

  return {
    blocksAll: repel.blocksAll,
    apply(mode) {
      field = null;
      const can = repel.apply(mode);
      if (can === true) keepSight(mode === 'all');
      if (field && mode === 'all') keepGrace();
      return can;
    },
  };
}
