// Curar el equipo como en un Centro Pokémon (ADR 0063), igual en todos los motores: se le pide al propio juego que llame a su
// función. Solo con el mapa en marcha y libre. Cada motor dice dónde está ella, dónde el equipo y cómo se lee un Pokémon.
import type { MemoryView } from '@ss-link/core';
import type { CareBlock, PartyCare } from './capabilities';
import type { PartyMon } from './mon';
import { MOVE_SLOTS, OFF } from './pk45';

/** Lo que cura un Centro Pokémon: los PS, el estado (0: ninguno) y, de cada movimiento, sus PP y sus Más PP (0 a 3). */
export interface MonCare {
  egg: boolean;
  hp: number;
  maxHp: number;
  status: number;
  moves: { id: number; pp: number; ppUps: number }[];
}

/** Lo que un Pokémon ya abierto no cuenta en su `PartyMon`: hace falta para saber si necesita curarse. */
export function careOf(
  open: { mon: Pick<PartyMon, 'egg' | 'hp' | 'maxHp'>; data: DataView } | null,
  at: Record<'moves' | 'pp' | 'ppUps' | 'status', number> = OFF,
): MonCare | null {
  if (!open) return null;
  const { mon, data } = open;
  const moves: MonCare['moves'] = [];
  for (let i = 0; i < MOVE_SLOTS; i++) {
    const id = data.getUint16(at.moves + i * 2, true);
    if (id !== 0) moves.push({ id, pp: data.getUint8(at.pp + i), ppUps: data.getUint8(at.ppUps + i) });
  }
  return { egg: mon.egg, hp: mon.hp, maxHp: mon.maxHp, status: data.getUint32(at.status, true), moves };
}

/** Los PP máximos de un movimiento: cada Más PP suma un quinto de los base, sin decimales. */
export const maxPp = (base: number, ppUps: number): number => base + Math.floor((base * ppUps) / 5);

/**
 * Si un Centro Pokémon no tendría nada que curarle: todos los PS, sin estado y los PP al máximo. `basePp` da los PP base
 * de un movimiento, o null si no se saben: entonces no se puede decir que sí. Un huevo no se cura: siempre lo está.
 */
export function isHealthy(mon: MonCare, basePp: (move: number) => number | null): boolean {
  if (mon.egg) return true;
  // Todos, y antes de mirar nada más: hay motores que los leen de la ROM al pedirlos, y así ya están tras la cura.
  const base = mon.moves.map((m) => basePp(m.id));
  if (mon.hp !== mon.maxHp || mon.status !== 0) return false;
  return mon.moves.every(({ pp, ppUps }, i) => base[i] !== null && pp >= maxPp(base[i], ppUps));
}

const PARTY_COUNT = 4;
const PARTY_MONS = 8;
const PARTY_MAX = 6;

/** Un Pokémon del equipo leído ahora. `key`: lo que lo distingue y no va cifrado. `care`: null si el juego lo tiene a medias. */
export interface TeamMon {
  key: number;
  care: MonCare | null;
}

/** El equipo de los juegos de DS: la estructura `Party`, con su capacidad y su cantidad delante y todos seguidos. Null si no se puede leer. */
export function readTeam(
  read: (address: number, length: number) => MemoryView | null,
  party: number,
  { size, care }: { size: number; care(raw: Uint8Array): MonCare | null },
): TeamMon[] | null {
  const view = read(party, PARTY_MONS + PARTY_MAX * size);
  const count = view?.u32(party + PARTY_COUNT);
  if (!view || count == null || count > PARTY_MAX) return null;
  return Array.from({ length: count }, (_, i) => {
    const at = party + PARTY_MONS + i * size;
    return { key: view.u32(at)!, care: care(view.raw.slice(at - view.region.base, at - view.region.base + size)) };
  });
}

export interface PartyCareDeps {
  /** El mapa en marcha, o null. `busy`: hay una tarea del mapa (un diálogo, una puerta, una escena, el menú). */
  field(): { busy: boolean; playerTask: number } | null;
  caller: { start(task: number, call: { func: number; args: number[] }): boolean; running(): boolean };
  /** La función del juego que cura el equipo: undefined si aún no se puede buscar, null si no está. */
  findHeal(): number | null | undefined;
  /** Dónde está el equipo de la partida, que es lo que se le pasa a la función, o null. */
  party(): number | null;
  /** Los Pokémon de ese equipo, o null si no se pueden leer. */
  team(party: number): TeamMon[] | null;
  fighting(): boolean;
  /** Los PP base de un movimiento, o null si (aún) no se saben. */
  basePp(move: number): number | null;
}

export class GamePartyCare implements PartyCare {
  /** La función: undefined mientras no se ha buscado, null si no está. */
  private code: number | null | undefined;
  private pending = false;

  constructor(private readonly deps: PartyCareDeps) {}

  blocked(): CareBlock | null {
    if (this.deps.fighting()) return 'battle';
    const field = this.deps.field();
    if (!field || field.busy) return 'not-on-field';
    // Se busca con el mapa en marcha: el código ya está cargado. Una vez basta, aparezca o no.
    if (this.code === undefined) this.code = this.deps.findHeal();
    if (this.code === undefined) return 'not-on-field';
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
   * última lectura buena de su hueco, si es el mismo (`TeamMon.key`).
   */
  private healthy(): boolean {
    const party = this.deps.party();
    const team = party === null ? null : this.deps.team(party);
    if (!team) return false;
    let healthy = true;
    team.forEach(({ key, care }, i) => {
      const last = this.last[i];
      const mon = care ?? (last?.key === key ? last.mon : null);
      this.last[i] = mon ? { key, mon } : undefined;
      if (!mon || !isHealthy(mon, this.deps.basePp)) healthy = false;
    });
    return healthy;
  }

  /** La última lectura buena de cada hueco del equipo. */
  private readonly last: ({ key: number; mon: MonCare } | undefined)[] = [];
}
