import { decodePartyPk4, PK4_PARTY_SIZE, PartyMon } from './pk4';
import { Ram, RAM_BASE } from './ram';

/** Estructura Party de Gen 4: u32 capacidad (6), u32 cantidad, 6 Pokémon de 236 bytes. */
const CAPACITY = 6;
const HEADER = 8;

function header(ram: Ram, addr: number): number | null {
  if (ram.u32(addr) !== CAPACITY) return null;
  const count = ram.u32(addr + 4);
  if (count === null || count < 1 || count > CAPACITY) return null;
  return ram.contains(addr, HEADER + CAPACITY * PK4_PARTY_SIZE) ? count : null;
}

/** Lee el equipo en `addr`. Devuelve null si la cabecera no cuadra; omite los Pokémon que no se descifran. */
export function readParty(ram: Ram, addr: number): PartyMon[] | null {
  const count = header(ram, addr);
  if (count === null) return null;
  const mons: PartyMon[] = [];
  for (let i = 0; i < count; i++) {
    const raw = ram.bytes(addr + HEADER + i * PK4_PARTY_SIZE, PK4_PARTY_SIZE);
    const mon = raw && decodePartyPk4(raw);
    if (mon) mons.push(mon);
  }
  return mons;
}

/** Busca en toda la RAM estructuras de equipo completas y válidas (todos sus Pokémon se descifran). */
export function findParties(ram: Ram): number[] {
  const found: number[] = [];
  const raw = ram.raw;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  for (let off = 0; off + HEADER <= raw.byteLength; off += 4) {
    if (dv.getUint32(off, true) !== CAPACITY) continue; // filtro rápido antes de descifrar
    const addr = RAM_BASE + off;
    const count = header(ram, addr);
    if (count === null) continue;
    const mons = readParty(ram, addr);
    if (mons && mons.length === count) found.push(addr);
  }
  return found;
}
