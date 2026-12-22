import type { MemoryView } from '@ss-link/core';
import { decodePartyPk4, emptyPartyPk4, PK4_PARTY_SIZE, type PartyMon } from './pk4';

/** Estructura Party de Gen 4: u32 capacidad (6), u32 cantidad, 6 Pokémon de 236 bytes. */
export const PARTY_CAPACITY = 6;
const HEADER = 8;

function header(view: MemoryView, addr: number, anyCapacity = false): number | null {
  const capacity = view.u32(addr);
  if (capacity === null || (anyCapacity ? capacity < 1 || capacity > PARTY_CAPACITY : capacity !== PARTY_CAPACITY)) return null;
  const count = view.u32(addr + 4);
  if (count === null || count < 1 || count > capacity) return null;
  return view.contains(addr, HEADER + PARTY_CAPACITY * PK4_PARTY_SIZE) ? count : null;
}

/** Marcas del juego en +0x04 de cada Pokémon: la del bit 2 es que sus datos están rotos («Huevo malo»). */
const FLAGS = 4;
const BROKEN = 0b100;

/**
 * Lee el equipo en `addr`. Devuelve null si la cabecera no cuadra; omite los Pokémon que no se descifran.
 *
 * El juego descifra un Pokémon en su sitio, lo usa y lo vuelve a cifrar, y con varios en el equipo es fácil mirar justo a
 * medias (comprobado con seis: 4 de cada 10 fotogramas). Con `before`, la lectura anterior, ese Pokémon sigue como estaba en ella:
 * se reconoce por su PID, que no va cifrado.
 *
 * Con `anyCapacity`, vale también una capacidad de 1 a 6 (el sitio siempre es el de 6): en un combate de dos
 * entrenadores de un lado, el juego crea con capacidad 3 el equipo de combate del segundo. Sin ella, solo 6, que es lo
 * que distingue un equipo al buscarlo por la memoria.
 */
export function readParty(view: MemoryView, addr: number, before: readonly PartyMon[] = [], { anyCapacity = false } = {}): PartyMon[] | null {
  const count = header(view, addr, anyCapacity);
  if (count === null) return null;
  const mons: PartyMon[] = [];
  for (let i = 0; i < count; i++) {
    const at = addr + HEADER + i * PK4_PARTY_SIZE;
    const raw = view.bytes(at, PK4_PARTY_SIZE);
    const broken = raw !== null && (raw[FLAGS] & BROKEN) !== 0;
    const mon = raw && (decodePartyPk4(raw) ?? (broken ? null : before.find((m) => m.pid === view.u32(at))));
    if (mon) mons.push(mon);
  }
  return mons;
}

const EMPTY_SLOT = emptyPartyPk4();

/** ¿Hay en `addr` un equipo sin ningún Pokémon, con sus 6 huecos vacíos? Son 1424 bytes fijos: no sale por casualidad. */
function isEmptyParty(view: MemoryView, addr: number): boolean {
  if (view.u32(addr) !== PARTY_CAPACITY || view.u32(addr + 4) !== 0) return false;
  const slots = view.bytes(addr + HEADER, PARTY_CAPACITY * PK4_PARTY_SIZE);
  return slots !== null && slots.every((b, i) => b === EMPTY_SLOT[i % PK4_PARTY_SIZE]);
}

/**
 * Busca en toda la región estructuras de equipo completas y válidas (todos sus Pokémon se descifran). Con `orEmpty`,
 * también las de una partida recién empezada, que aún no tiene ninguno.
 */
export function findParties(view: MemoryView, { orEmpty = false } = {}): number[] {
  const found: number[] = [];
  const raw = view.raw;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  for (let off = 0; off + HEADER <= raw.byteLength; off += 4) {
    if (dv.getUint32(off, true) !== PARTY_CAPACITY) continue; // filtro rápido antes de descifrar
    const addr = view.region.base + off;
    if (orEmpty && isEmptyParty(view, addr)) {
      found.push(addr);
      continue;
    }
    const count = header(view, addr);
    if (count === null) continue;
    const mons = readParty(view, addr);
    if (mons && mons.length === count) found.push(addr);
  }
  return found;
}
