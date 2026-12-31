import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import type { WirePokemon } from '@ss-link/family-pokemon';
import { dataForMatch } from '../game';
import { fillTeam } from './team';

/** Lo que `tools/trade` necesita de cada generación. */
export interface TradeTest {
  format: WirePokemon['format'];
  /** Prepara el equipo, sin que ninguno esté a medio descifrar: al menos dos que puedan luchar. Con `lead`, ese va el primero. */
  prepare(emu: Emulator & Memory, team: [Uint8Array, Uint8Array], lead?: Uint8Array): void;
  /** Si dos de sus especies evolucionan solo al cambiarse entre sí: la que se da, la que llega y en qué acaba. */
  mates?: readonly [given: number, received: number, evolved: number];
}

export const tradeTest = (match: EngineMatch): TradeTest => ({
  format: 'pk4',
  prepare: (emu, team) => fillTeam(emu, dataForMatch(match).saveLayout, team), // el último que puede luchar no se cambia
});
