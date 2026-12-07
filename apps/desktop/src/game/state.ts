import { AddressTable, FieldRef } from './addresses';
import { findParties, readParty } from './party';
import { PartyMon } from './pk4';
import { Ram, resolveChain } from './ram';

export interface GameState {
  mapId: number | null;
  x: number | null;
  y: number | null;
  party: PartyMon[];
  partySource: 'table' | 'auto' | 'none';
}

const AUTO_RETRY_MS = 2000;

function readField(ram: Ram, f: FieldRef | undefined): number | null {
  if (!f) return null;
  const a = resolveChain(ram, f.base, f.offsets);
  if (a === null) return null;
  return f.type === 'u8' ? ram.u8(a) : f.type === 'u16' ? ram.u16(a) : ram.u32(a);
}

/** Lee mapa, coordenadas y equipo. Si la tabla no da el equipo, lo busca solo (como mucho cada 2 s). */
export class GameStateReader {
  private autoAddr: number | null = null;
  private lastSearch = -Infinity;

  constructor(
    private readonly table: AddressTable | null,
    private readonly now: () => number = () => Date.now(),
  ) {}

  read(ram: Ram): GameState {
    const f = this.table?.fields ?? {};
    const state: GameState = {
      mapId: readField(ram, f.mapId),
      x: readField(ram, f.x),
      y: readField(ram, f.y),
      party: [],
      partySource: 'none',
    };

    if (f.party) {
      const a = resolveChain(ram, f.party.base, f.party.offsets);
      const mons = a === null ? null : readParty(ram, a);
      if (mons && mons.length) return { ...state, party: mons, partySource: 'table' };
    }

    let mons = this.autoAddr === null ? null : readParty(ram, this.autoAddr);
    if (!mons || !mons.length) {
      this.autoAddr = null;
      if (this.now() - this.lastSearch >= AUTO_RETRY_MS) {
        this.lastSearch = this.now();
        this.autoAddr = findParties(ram)[0] ?? null;
        mons = this.autoAddr === null ? null : readParty(ram, this.autoAddr);
      }
    }
    return mons && mons.length ? { ...state, party: mons, partySource: 'auto' } : state;
  }
}
