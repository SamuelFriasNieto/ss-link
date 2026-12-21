// Curar el equipo como en un Centro Pokémon (ADR 0063): se le pide al propio juego que llame a `HealParty`, con el mismo
// `GameCaller` que los amigos del mapa, enganchado a la tarea del protagonista. Solo con el mapa en marcha y libre.
import type { MemoryView } from '@ss-link/core';
import { type CareBlock, isHealthy, monCare, type MonCare, type PartyCare, PK4_PARTY_SIZE } from '@ss-link/family-pokemon';
import type { GameCall } from '../overworld/game-call';
import { CODE_PART } from '../overworld/game-code';
import { findHealParty } from './heal-code';

const PARTY_COUNT = 4;
const PARTY_MONS = 8;
const PARTY_MAX = 6;

export interface PartyCareDeps {
  read(address: number, length: number): MemoryView | null;
  /** El mapa en marcha, o null. `busy`: hay una tarea del mapa (un diálogo, una puerta, una escena; el menú START no lo es). */
  field(): { busy: boolean; playerTask: number } | null;
  caller: { start(task: number, call: GameCall): boolean; running(): boolean };
  /** Dónde está el equipo de la partida (la estructura `Party`, con su capacidad delante), o null. */
  party(): number | null;
  fighting(): boolean;
  /** Los PP base de un movimiento, o null si (aún) no se saben. */
  basePp(move: number): number | null;
}

export class HgssPartyCare implements PartyCare {
  /** `HealParty`: undefined mientras no se ha buscado, null si no está. */
  private code: number | null | undefined;
  private pending = false;

  constructor(private readonly deps: PartyCareDeps) {}

  blocked(): CareBlock | null {
    if (this.deps.fighting()) return 'battle';
    const field = this.deps.field();
    if (!field || field.busy) return 'not-on-field';
    // Se busca con el mapa en marcha: el código ya está cargado. Una vez basta, aparezca o no.
    if (this.code === undefined) {
      const view = this.deps.read(CODE_PART.address, CODE_PART.length);
      if (!view) return 'not-on-field';
      this.code = findHealParty(view);
    }
    if (this.code === null) return 'unsupported';
    return this.healthy() ? 'healthy' : null;
  }

  heal(): 'started' | 'busy' | CareBlock {
    if (this.healing()) return 'started';
    const blocked = this.blocked();
    if (blocked) return blocked;
    const [field, party] = [this.deps.field(), this.deps.party()];
    if (!field || party === null || this.deps.caller.running()) return 'busy';
    if (!this.deps.caller.start(field.playerTask, { func: this.code!, args: [party] })) return 'busy';
    this.pending = true;
    return 'started';
  }

  healing(): boolean {
    if (this.pending && !this.deps.caller.running()) this.pending = false;
    return this.pending;
  }

  /**
   * Si un Centro Pokémon no tendría nada que hacer. Lo que no se puede leer cuenta como «hay algo que curar». En el mapa, el
   * juego tiene a menudo un Pokémon a medio descifrar (uno de cada dos fotogramas, en HeartGold EU): ese cuenta como en la
   * última lectura buena de su hueco, si es el mismo (su PID, que no se cifra).
   */
  private healthy(): boolean {
    const party = this.deps.party();
    const view = party === null ? null : this.deps.read(party, PARTY_MONS + PARTY_MAX * PK4_PARTY_SIZE);
    const count = view?.u32(party! + PARTY_COUNT);
    if (!view || count == null || count > PARTY_MAX) return false;
    let healthy = true;
    for (let i = 0; i < count; i++) {
      const at = party! + PARTY_MONS + i * PK4_PARTY_SIZE;
      const pid = view.u32(at)!;
      const read = monCare(view.raw.slice(at - view.region.base, at - view.region.base + PK4_PARTY_SIZE));
      const last = this.last[i];
      const mon = read ?? (last?.pid === pid ? last.mon : null);
      this.last[i] = mon ? { pid, mon } : undefined;
      if (!mon || !isHealthy(mon, this.deps.basePp)) healthy = false;
    }
    return healthy;
  }

  /** La última lectura buena de cada hueco del equipo. */
  private readonly last: ({ pid: number; mon: MonCare } | undefined)[] = [];
}
