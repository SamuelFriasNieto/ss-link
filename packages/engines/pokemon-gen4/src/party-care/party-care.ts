// Curar el equipo en la 4.ª generación (ADR 0063): lo hace `HealParty`, por el mismo `GameCaller` que los amigos del mapa.
import type { MemoryView } from '@ss-link/core';
import { GamePartyCare as FamilyPartyCare, monCare, type PartyCareDeps as FamilyDeps, PK4_PARTY_SIZE, readTeam } from '@ss-link/family-pokemon';
import { CODE_PART } from '../overworld/game-code';
import { findHealParty } from './heal-code';

export type PartyCareDeps = Omit<FamilyDeps, 'findHeal' | 'team'> & { read(address: number, length: number): MemoryView | null };

export class GamePartyCare extends FamilyPartyCare {
  constructor(deps: PartyCareDeps) {
    super({
      ...deps,
      findHeal() {
        const view = deps.read(CODE_PART.address, CODE_PART.length);
        return view ? findHealParty(view) : undefined;
      },
      team: (party) => readTeam(deps.read, party, { size: PK4_PARTY_SIZE, care: monCare }),
    });
  }
}
