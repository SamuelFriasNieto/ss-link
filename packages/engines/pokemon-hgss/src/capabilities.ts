import { isUnavailable, type MemoryView, type SessionContext, unavailable } from '@ss-link/core';
import { readParty, type PartyReader, type PositionReader } from '@ss-link/family-pokemon';
import { NO_BLOCK, type LocateBlock } from './save-block';
import type { SaveLayout } from './versions';

// Posición actual dentro del bloque de partida: mapa, punto de entrada, x, y (s32 cada uno).
const LOCATION = { mapId: 0, x: 8, y: 12 };
// Valores plausibles: HG/SS tiene unos 540 mapas; las coordenadas son casillas.
const MAX_MAP_ID = 1000;
const MAX_COORD = 0xffff;
/**
 * Mundo de la posición (ADR 0015). Todos los mapas de HG/SS, también Kanto, comparten numeración: dos jugadores de
 * HeartGold o SoulSilver, de cualquier versión, se ven en el mapa. Como en LinkCable, se llama como la región del juego.
 */
const WORLD = 'johto';

const s32 = (view: MemoryView, addr: number) => {
  const u = view.u32(addr);
  return u === null ? null : u | 0;
};

export function partyReader(ctx: SessionContext, locate: LocateBlock, layout: SaveLayout): PartyReader {
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable('No hay memoria del juego');
      const block = locate(view);
      if (typeof block !== 'number') return block;
      const mons = readParty(view, block + layout.party);
      return mons?.length ? { mons, source: 'engine' } : unavailable('Todavía no hay equipo');
    },
  };
}

/** Lo que diga `first` y, si no puede, lo que diga `second`. */
export const partyOr = (first: PartyReader, second: PartyReader): PartyReader => ({
  read() {
    const party = first.read();
    return isUnavailable(party) ? second.read() : party;
  },
});

/** Cada lectura pasa una comprobación de cordura: nunca se muestran datos basura con apariencia de buenos. */
export function positionReader(ctx: SessionContext, locate: LocateBlock, layout: SaveLayout): PositionReader {
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable('No hay memoria del juego');
      const block = locate(view);
      if (typeof block !== 'number') return block;
      const at = block + layout.location;
      const mapId = s32(view, at + LOCATION.mapId);
      const x = s32(view, at + LOCATION.x);
      const y = s32(view, at + LOCATION.y);
      if (mapId === null || x === null || y === null) return unavailable(NO_BLOCK);
      const plausible = mapId >= 0 && mapId < MAX_MAP_ID && x >= 0 && x <= MAX_COORD && y >= 0 && y <= MAX_COORD;
      return plausible ? { world: WORLD, mapId, x, y } : unavailable('Los datos de posición no son válidos para esta versión');
    },
  };
}
