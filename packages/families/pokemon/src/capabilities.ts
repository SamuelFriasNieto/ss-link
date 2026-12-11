// Capacidades de la familia Pokémon (ADR 0009). Cambiar algo aquí es cambiar un contrato: necesita ADR y revisión.
import { defineKey, type Unavailable } from '@ss-link/core';
import type { PartyMon } from './gen4/pk4';

export interface PartyReader {
  /** `engine`: leído con los datos de la versión; `scan`: encontrado buscando en la memoria. */
  read(): { mons: PartyMon[]; source: 'engine' | 'scan' } | Unavailable;
}

export interface PositionReader {
  /**
   * `world` agrupa los mapas que comparten numeración (ADR 0006, 0015): dos jugadores solo se ven en el mapa si
   * están en el mismo mundo. Es dato del motor o de la versión, nunca de una funcionalidad.
   */
  read(): { world: string; mapId: number; x: number; y: number } | Unavailable;
}

export const PARTY = defineKey<PartyReader>('pokemon.party');
export const POSITION = defineKey<PositionReader>('pokemon.position');
