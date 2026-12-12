import type { MemoryView } from '@ss-link/core';
import { decodePartyPk4, PK4_PARTY_SIZE, type PartyMon } from './pk4';

/** Estructura Party de Gen 4: u32 capacidad (6), u32 cantidad, 6 Pokémon de 236 bytes. */
export const PARTY_CAPACITY = 6;
const HEADER = 8;

function header(view: MemoryView, addr: number): number | null {
  if (view.u32(addr) !== PARTY_CAPACITY) return null;
  const count = view.u32(addr + 4);
  if (count === null || count < 1 || count > PARTY_CAPACITY) return null;
  return view.contains(addr, HEADER + PARTY_CAPACITY * PK4_PARTY_SIZE) ? count : null;
}

/** Lee el equipo en `addr`. Devuelve null si la cabecera no cuadra; omite los Pokémon que no se descifran. */
export function readParty(view: MemoryView, addr: number): PartyMon[] | null {
  const count = header(view, addr);
  if (count === null) return null;
  const mons: PartyMon[] = [];
  for (let i = 0; i < count; i++) {
    const raw = view.bytes(addr + HEADER + i * PK4_PARTY_SIZE, PK4_PARTY_SIZE);
    const mon = raw && decodePartyPk4(raw);
    if (mon) mons.push(mon);
  }
  return mons;
}

/** Busca en toda la región estructuras de equipo completas y válidas (todos sus Pokémon se descifran). */
export function findParties(view: MemoryView): number[] {
  const found: number[] = [];
  const raw = view.raw;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  for (let off = 0; off + HEADER <= raw.byteLength; off += 4) {
    if (dv.getUint32(off, true) !== PARTY_CAPACITY) continue; // filtro rápido antes de descifrar
    const addr = view.region.base + off;
    const count = header(view, addr);
    if (count === null) continue;
    const mons = readParty(view, addr);
    if (mons && mons.length === count) found.push(addr);
  }
  return found;
}
