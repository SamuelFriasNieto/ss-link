import { game } from './game';
import { isUnavailable, type MemoryView, type SessionContext, unavailable } from '@ss-link/core';
import { type PartyMon, readParty, type PartyReader, type PositionReader } from '@ss-link/family-pokemon';
import { NO_BLOCK, type LocateBlock } from './save-block';
import type { SaveLayout } from './versions';

// Posición actual dentro del bloque de partida: mapa, punto de entrada, x, y (s32 cada uno).
const LOCATION = { mapId: 0, x: 8, y: 12 };
// Valores plausibles: HG/SS tiene 540 mapas y Platino, 593; las coordenadas son casillas.
const MAX_MAP_ID = 1000;
const MAX_COORD = 0xffff;
/** No es un sitio del juego: es lo que hay en una partida nueva hasta que aparece el protagonista. */
const NO_MAP = 0;
/**
 * Mundo de la posición (ADR 0015) en HeartGold y SoulSilver. Todos los mapas de HG/SS, también Kanto, comparten numeración: dos jugadores de
 * HeartGold o SoulSilver, de cualquier versión, se ven en el mapa. Como en LinkCable, se llama como la región del juego.
 */
export const WORLD = game.world;

const s32 = (view: MemoryView, addr: number) => {
  const u = view.u32(addr);
  return u === null ? null : u | 0;
};

/** `fallback`: de dónde sacar el equipo mientras no se encuentra el bloque. Con el bloque, solo vale lo que diga él. */
export function partyReader(ctx: SessionContext, locate: LocateBlock, layout: SaveLayout, fallback?: PartyReader): PartyReader {
  let before: PartyMon[] = [];
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable('No hay memoria del juego');
      const block = locate(view);
      if (typeof block !== 'number') {
        const party = fallback?.read();
        return party && !isUnavailable(party) ? party : block;
      }
      const mons = readParty(view, block + layout.party, before);
      before = mons ?? [];
      return mons?.length ? { mons, source: 'engine' } : unavailable('Todavía no hay equipo');
    },
  };
}

/** Cada lectura pasa una comprobación de cordura: nunca se muestran datos basura con apariencia de buenos. */
export function positionReader(ctx: SessionContext, locate: LocateBlock, layout: SaveLayout, world: string): PositionReader {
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
      if (mapId === NO_MAP) return unavailable('La partida aún no ha empezado');
      const plausible = mapId > 0 && mapId < MAX_MAP_ID && x >= 0 && x <= MAX_COORD && y >= 0 && y <= MAX_COORD;
      return plausible ? { world, mapId, x, y } : unavailable('Los datos de posición no son válidos para esta versión');
    },
  };
}
