// WILD_ENCOUNTERS (ADR 0060). Qué sale en cada mapa está en la ROM (`tables.ts`); de la partida, el mapa y lo que lo cambia: el
// brote, el errante, las casillas de Feebas, la tabla de la Cueva Cambiante y el reto del Frente. Solo lee.
import { isUnavailable, unavailable } from '@ss-link/core';
import { nationalSpecies3, type WildArea, type WildEncounters, type WildExtra, type WildGroup, type WildMethod, type WildMon } from '@ss-link/family-pokemon';
import type { Cartridge } from '../cartridge';
import { cartridge as header, program } from '../game';
import { type Game, inBlock, partyReader, positionReader, steady, view } from '../readers';
import { byChance, type FacilityMon, readWild, type Tile, type WildData } from './tables';

const EXTRAS: readonly WildExtra[] = ['tiles', 'roaming', 'event', 'battle-facility'];
const { feebas, facilities, roamer: roaming } = header;
const TOP_LEVEL = 100;
const LEVEL_50 = 50;

/** Lo de la partida que cambia los salvajes. */
interface Save {
  cave: number;
  outbreak: { map: number; species: number; level: number; chance: number } | null;
  seed: number;
  /** `waiting`: aún no ha salido. Null: ya no está. */
  roamer: { species: number; level: number } | 'waiting' | null;
  /** El reto del Frente en marcha: si es de nivel libre, el piso y la racha en cada sala. */
  frontier: { open: boolean; floor: number; pike: number; pyramid: number };
}

/** Las seis casillas, con el mismo azar que el juego. Dos pueden ser la misma. */
function feebasTiles(river: readonly Tile[], seed: number): Tile[] {
  const spots = new Set<number>();
  for (let value = seed, found = 0; found < feebas.spots;) {
    value = (Math.imul(value, 1_103_515_245) + 12_345) >>> 0;
    const spot = (value >>> 16) % feebas.tiles || feebas.tiles;
    if (spot < feebas.first) continue;
    spots.add(spot);
    found++;
  }
  return [...spots].map((spot) => river[spot - 1]);
}

/** Los de un piso o una racha: `monOf` dice qué Pokémon es cada número, y con qué niveles. */
const facility = (shares: ReadonlyMap<number, number>, monOf: (n: number) => Omit<WildMon, 'chance' | 'items'> | null): WildGroup => ({
  method: 'grass',
  variant: 'battle-facility',
  extra: 'battle-facility',
  mons: byChance(
    [...shares].flatMap(([n, chance]) => {
      const mon = monOf(n);
      return mon?.species ? [{ ...mon, chance, items: [] }] : []; // en el Frente no llevan nada
    }),
  ),
});

/** `best`: el mejor nivel del equipo, del menor al mayor que puede ser. Solo cuenta en el nivel libre. */
function pyramidGroup({ floors, modes }: NonNullable<WildData['pyramid']>, floor: number, round: number, open: boolean, best: [number, number]): WildGroup {
  const { spread } = facilities.pyramid;
  return facility(floors[floor], (n) => {
    const mon: FacilityMon | undefined = modes[open ? 1 : 0][round][n - 1];
    const [low, high] = open ? best.map((level) => level - mon?.level) : [mon?.level, mon?.level];
    return mon ? { species: mon.species, min: Math.max(1, low - spread), max: Math.min(TOP_LEVEL, high + spread) } : null;
  });
}

function pikeGroup({ streaks, modes }: NonNullable<WildData['pike']>, streak: number, open: boolean, best: [number, number]): WildGroup {
  return facility(streaks[streak], (species) => {
    const mon = modes[open ? 1 : 0][streak].find((m) => m.species === species);
    if (!mon) return null;
    const [min, max] = open ? best.map((level) => Math.max(facilities.lowest, level - mon.level)) : [LEVEL_50 - mon.level, LEVEL_50 - mon.level];
    return { species, min, max };
  });
}

const feebasGroup = (data: WildData): WildGroup => {
  const { species, min, max, chance } = feebas;
  return { method: 'any-rod', variant: 'special-tiles', mons: [{ species, min, max, chance, items: data.itemsOf(species) }] };
};

/** El errante sale en lugar de uno de la hierba o del agua. Sin `known`, puede ser cualquiera de los dos. */
function roamerGroups(data: WildData, groups: readonly WildGroup[], known?: { species: number; level: number }): WildGroup[] {
  const species = known ? [known.species] : roaming.species;
  const level = known?.level ?? roaming.level;
  const mons = species.map((s) => ({ species: s, min: level, max: level, chance: 100 / species.length, items: data.itemsOf(s) }));
  const methods: readonly WildMethod[] = ['grass', 'surf'];
  return methods
    .filter((method) => groups.some((g) => g.method === method))
    .map((method) => ({ method, variant: 'roaming', extra: 'roaming', rate: roaming.rate, mons }));
}

/** Las demás tablas de un mapa, juntas por método: cada una entera es de un evento distinto. */
function eventGroups(tables: readonly WildGroup[][]): WildGroup[] {
  const all = tables.flat();
  return [...new Set(all.map((g) => g.method))].map((method) => ({
    method,
    variant: 'event',
    extra: 'event',
    mons: all.filter((g) => g.method === method).flatMap((g) => g.mons),
  }));
}

const swarmGroup = (mon: WildMon): WildGroup => ({ method: 'grass', variant: 'swarm', mons: [mon] });

/** La hierba con el brote dentro: los demás salen en lo que deja libre. */
function withSwarm(group: WildGroup, swarm: WildMon): WildGroup {
  const mons = group.mons.map((m) => ({ ...m, chance: Math.round(m.chance * (100 - swarm.chance)) / 100 }));
  const own = mons.find((m) => m.species === swarm.species);
  const all = own ? { ...swarm, min: Math.min(own.min, swarm.min), max: Math.max(own.max, swarm.max), chance: own.chance + swarm.chance } : swarm;
  return { ...group, mons: byChance([all, ...mons.filter((m) => m !== own)]) };
}

/** Los de todos los mapas, sin nada de la partida. */
function areasOf(data: WildData): WildArea[] {
  const maps = [...data.maps].map(([mapId, [first, ...others]]): WildArea => {
    const swarm = data.outbreaks.get(mapId);
    return {
      mapId,
      groups: [
        ...first,
        ...(swarm ? [swarmGroup(swarm)] : []),
        ...(mapId === feebas.map ? [feebasGroup(data)] : []),
        ...(data.roamerMaps.has(mapId) ? roamerGroups(data, first) : []),
        ...eventGroups(others),
      ],
    };
  });
  const best: [number, number] = [facilities.lowest, TOP_LEVEL];
  const { pyramid, pike } = data;
  const modes = [false, true];
  const rooms: WildArea[] = [
    {
      mapId: facilities.pyramid.map,
      groups: pyramid
        ? modes.flatMap((open) => pyramid.modes[0].flatMap((_, round) => pyramid.floors.map((_, floor) => pyramidGroup(pyramid, floor, round, open, best))))
        : [],
    },
    { mapId: facilities.pike.map, groups: pike ? modes.flatMap((open) => pike.streaks.map((_, streak) => pikeGroup(pike, streak, open, best))) : [] },
  ];
  return [...maps, ...rooms].filter((area) => area.groups.length);
}

function saveReader(game: Game) {
  const { wild, frontier } = program;
  return steady<Save>(game, () => {
    const { saveBlock1, saveBlock2 } = game.version;
    const half = (block: number, at: number) => inBlock(game, block, at, 2)?.getUint16(0, true);
    const [cave, seed] = [half(saveBlock1, wild.cave), half(saveBlock1, wild.feebasSeed)];
    const swarm = inBlock(game, saveBlock1, wild.outbreak.at, wild.outbreak.size);
    const roamer = inBlock(game, saveBlock1, wild.roamer.at, wild.roamer.size);
    const mode = inBlock(game, saveBlock2, frontier.mode, 1);
    const open = ((mode?.getUint8(0) ?? 0) & 3) !== 0;
    const [floor, pike, pyramid] = [frontier.floor, frontier.pike + (open ? 2 : 0), frontier.pyramid + (open ? 2 : 0)].map((at) => half(saveBlock2, at));
    if (cave === undefined || seed === undefined || !swarm || !roamer || !mode || floor === undefined || pike === undefined || pyramid === undefined)
      return unavailable(game.texts.cannotRead);
    const roamerSpecies = nationalSpecies3(roamer.getUint16(wild.roamer.species, true));
    const swarmSpecies = nationalSpecies3(swarm.getUint16(0, true));
    return {
      cave,
      seed,
      outbreak:
        swarmSpecies === null
          ? null
          : {
              map: (swarm.getUint8(wild.outbreak.group) << 8) | swarm.getUint8(wild.outbreak.map),
              species: swarmSpecies,
              level: swarm.getUint8(wild.outbreak.level),
              chance: swarm.getUint8(wild.outbreak.chance),
            },
      roamer:
        roamer.getUint8(wild.roamer.active) && roamerSpecies !== null
          ? { species: roamerSpecies, level: roamer.getUint8(wild.roamer.level) }
          : roamer.getUint32(wild.roamer.pid, true)
            ? null
            : 'waiting',
      frontier: { open, floor, pike, pyramid },
    };
  });
}

export function wildEncounters(game: Game, rom: Cartridge): WildEncounters {
  /** Lo de la ROM: undefined mientras se lee, null si no se puede. */
  let data: WildData | null | undefined;
  let asked = false;
  const load = async () => {
    asked = true;
    return (data = await rom.once('salvajes', () => readWild(rom)));
  };
  const position = positionReader(game);
  const party = partyReader(game);
  const readSave = saveReader(game);

  const frontierGroup = (data: WildData, mapId: number, { open, floor, pike, pyramid }: Save['frontier']): WildGroup[] => {
    const { wins, rounds, map } = facilities.pyramid;
    const team = party.read();
    const level = Math.max(facilities.lowest, ...(isUnavailable(team) ? [] : team.mons.filter((m) => !m.egg).map((m) => m.level)));
    const best: [number, number] = [level, level];
    if (mapId === map)
      return data.pyramid && floor < data.pyramid.floors.length ? [pyramidGroup(data.pyramid, floor, Math.floor(pyramid / wins) % rounds, open, best)] : [];
    if (mapId === facilities.pike.map) return data.pike ? [pikeGroup(data.pike, facilities.pike.streaks.filter((most) => pike > most).length, open, best)] : [];
    return [];
  };

  return {
    extras: EXTRAS,
    here() {
      const at = position.read();
      if (isUnavailable(at)) return at;
      const save = readSave();
      if (isUnavailable(save)) return save;
      if (!asked) void load();
      if (!data) return unavailable(data === null ? game.texts.noWild : game.texts.readingWild);
      const { mapId } = at;
      const tables = data.maps.get(mapId) ?? [[]];
      const current = tables[save.cave] ?? tables[0];
      const { outbreak, roamer } = save;
      const groups: WildGroup[] = [];
      const swarm = outbreak?.map === mapId && {
        species: outbreak.species,
        min: outbreak.level,
        max: outbreak.level,
        chance: outbreak.chance,
        items: data.itemsOf(outbreak.species),
      };
      groups.push(...(swarm ? current.map((g) => (g.method === 'grass' ? withSwarm(g, swarm) : g)) : current));
      const possible = data.outbreaks.get(mapId);
      const other = possible && (!swarm || possible.species !== swarm.species) && { ...swarmGroup(possible), active: false };
      groups.push(...(swarm ? [{ ...swarmGroup(swarm), active: true }] : []), ...(other ? [other] : []));
      if (mapId === feebas.map) groups.push({ ...feebasGroup(data), ...(data.river && { tiles: feebasTiles(data.river, save.seed) }) });
      if (roamer) {
        const map = view(game, game.version.roamerMap, 2);
        const active = roamer !== 'waiting' && map?.u8(game.version.roamerMap) === mapId >> 8 && map.u8(game.version.roamerMap + 1) === (mapId & 0xff);
        if (active || data.roamerMaps.has(mapId))
          groups.push(...roamerGroups(data, current, roamer === 'waiting' ? undefined : roamer).map((g) => ({ ...g, active })));
      }
      groups.push(...eventGroups(tables.filter((t) => t !== current)), ...frontierGroup(data, mapId, save.frontier));
      return { period: null, groups };
    },
    all: async () => {
      const data = await load();
      return data && areasOf(data);
    },
  };
}
