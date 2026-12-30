// Lo que se lee de la memoria del juego. Cada lectura pasa una comprobación de cordura: nunca se enseñan datos basura.
import { type Memory, type MemoryView, type SessionContext, unavailable, type Unavailable } from '@ss-link/core';
import { MAX_SPECIES_GEN5, type PartyMon, type PartyReader, type Pokedex, type PositionReader, readParty5 } from '@ss-link/family-pokemon';
import { program } from './game';
import type { VersionData } from './versions';
import { texts } from './texts';

/** Lo que señala el puntero de `at`, o null si aún no señala nada. */
export function follow(view: MemoryView, at: number): number | null {
  const to = view.u32(at);
  return to !== null && view.contains(to) ? to : null;
}

/** Dónde está la copia de la partida: tiene la forma del archivo, y es lo que el juego escribe al guardar. */
export function saveAt(view: MemoryView, version: VersionData): number | null {
  const control = follow(view, version.savePointer);
  return control === null ? null : follow(view, control + program.save.block);
}

/** Lee trozos sueltos, para lo que se mira en cada fotograma: pedir la memoria entera sale caro. */
export function memoryReader(memory: Memory, region: string) {
  return {
    bytes: (address: number, length: number): Uint8Array | null => memory.read(region, { address, length })?.bytes(address, length) ?? null,
    /** Null también si es 0: un puntero que aún no señala nada. */
    u32: (address: number): number | null => memory.read(region, { address, length: 4 })?.u32(address) || null,
  };
}

/** Como `saveAt`, con lecturas sueltas. */
export function saveIn(u32: (address: number) => number | null, version: VersionData): number | null {
  const control = u32(version.savePointer);
  return control === null ? null : u32(control + program.save.block);
}

/** Las medallas de la partida, un bit cada una, o null si no hay partida. */
export function badgesReader({ memory, region }: { memory: Memory; region: string }, version: VersionData): () => number | null {
  const { bytes, u32 } = memoryReader(memory, region);
  return () => {
    const save = saveIn(u32, version);
    return save === null ? null : (bytes(save + program.story.badges, 1)?.[0] ?? null);
  };
}

/** El mapa en marcha, o null si no lo hay (el título, la introducción). */
export function mapAt(view: MemoryView, version: VersionData): number | null {
  const game = follow(view, version.gamePointer);
  const map = game === null ? null : view.u32(game + program.location);
  return map !== null && map < program.maps ? map : null;
}

/** Si la partida tiene puesta esa marca, o null si no se puede leer. */
export function flagIn(view: MemoryView, version: VersionData, flag: number): boolean | null {
  const save = saveAt(view, version);
  const bits = save === null ? undefined : view.bytes(save + program.save.flags + (flag >> 3), 1)?.[0];
  return bits === undefined ? null : ((bits >> (flag & 7)) & 1) === 1;
}

export function partyReader(ctx: SessionContext, version: VersionData): PartyReader {
  const t = texts[ctx.locale];
  let before: PartyMon[] = [];
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable(t.noMemory);
      const save = saveAt(view, version);
      if (save === null) return unavailable(t.noSaveFound);
      const mons = readParty5(view, save + program.save.party, before);
      before = mons ?? [];
      return mons?.length ? { mons, source: 'engine' } : unavailable(t.noParty);
    },
  };
}

/** Las coordenadas van en coma fija, con una casilla en los 16 bits altos. */
const TILE = 16;
const s32 = (view: MemoryView, at: number) => (view.u32(at) ?? -1) | 0;

/**
 * La posición en vivo: mapa, X, altura y Z. La de la copia de la partida solo cambia al guardar. La altura no se dice: en
 * la familia una casilla son dos números, y aquí el plano del mapa es X y Z.
 */
export function positionReader(ctx: SessionContext, version: VersionData): PositionReader {
  const t = texts[ctx.locale];
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable(t.noMemory);
      if (version.missing) return unavailable(t.cannotRead);
      const game = follow(view, version.gamePointer);
      if (game === null) return unavailable(t.notStarted);
      const at = game + program.location;
      const mapId = s32(view, at);
      const [x, y] = [s32(view, at + 4) >> TILE, s32(view, at + 12) >> TILE];
      const plausible = mapId >= 0 && mapId < program.maps && x >= 0 && y >= 0;
      return plausible ? { world: program.world, mapId, x, y } : unavailable(t.badPosition);
    },
  };
}

/** Un bit por especie (la n en el bit n−1). Lo visto va en cuatro listas: macho, hembra, y los dos en variocolor. */
const DEX = { magic: 0xbeefcafe, caught: 0x08, seen: 0x5c, flags: 0x54, seenLists: 4 };
const DEX_SIZE = DEX.seen + DEX.flags * DEX.seenLists;

export function pokedexReader(ctx: SessionContext, version: VersionData): Pokedex {
  const t = texts[ctx.locale];
  const read = (): { caught: Set<number>; seen: Set<number> } | Unavailable => {
    const view = ctx.memory();
    if (!view) return unavailable(t.noMemory);
    if (version.missing) return unavailable(t.cannotRead);
    const save = saveAt(view, version);
    const at = save === null ? null : save + program.save.pokedex;
    const data = at !== null && view.u32(at) === DEX.magic ? view.bytes(at, DEX_SIZE) : null;
    if (!data) return unavailable(t.noDex);
    const list = (from: number) => Array.from({ length: MAX_SPECIES_GEN5 }, (_, i) => i + 1).filter((s) => data[from + ((s - 1) >> 3)] & (1 << ((s - 1) & 7)));
    const caught = new Set(list(DEX.caught));
    const seen = new Set(Array.from({ length: DEX.seenLists }, (_, i) => list(DEX.seen + i * DEX.flags)).flat());
    return [...caught].every((s) => seen.has(s)) ? { caught, seen } : unavailable(t.dexMismatch);
  };
  const part = (which: 'caught' | 'seen') => {
    const dex = read();
    return 'seen' in dex ? dex[which] : dex;
  };
  return { caught: () => part('caught'), seen: () => part('seen') };
}
