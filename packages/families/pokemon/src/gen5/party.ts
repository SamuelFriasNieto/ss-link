import type { MemoryView } from '@ss-link/core';
import type { PartyMon } from '../mon';
import { readMons } from '../pk45';
import { addressesOf, wordsOf } from '../words';
import { decodePartyPk5, PK5_PARTY_SIZE } from './pk5';

/** Estructura del equipo de Gen 5: u32 capacidad (6), u32 cantidad y 6 Pokémon de 220 bytes. */
const CAPACITY = 6;
const HEADER = 8;

function header(view: MemoryView, addr: number): number | null {
  const count = view.u32(addr + 4);
  if (view.u32(addr) !== CAPACITY || count === null || count < 1 || count > CAPACITY) return null;
  return view.contains(addr, HEADER + CAPACITY * PK5_PARTY_SIZE) ? count : null;
}

/** Lee el equipo de Gen 5 en `addr`, como `readParty` el de Gen 4 (con `before`, la lectura anterior), o null si la cabecera no cuadra. */
export function readParty5(view: MemoryView, addr: number, before: readonly PartyMon[] = []): PartyMon[] | null {
  const count = header(view, addr);
  return count === null ? null : readMons(view, addr + HEADER, count, PK5_PARTY_SIZE, decodePartyPk5, before);
}

/** Busca en toda la región equipos de Gen 5 completos: todos sus Pokémon se descifran. */
export function findParties5(view: MemoryView): number[] {
  const found: number[] = [];
  for (const addr of addressesOf(wordsOf(view), CAPACITY)) {
    const count = header(view, addr);
    if (count !== null && readParty5(view, addr)?.length === count) found.push(addr);
  }
  return found;
}
