import type { MemoryView } from '@ss-link/core';
import { decodePartyPk3, isBadEgg3, type PartyMon3, PK3_PARTY_SIZE } from './pk3';

const CAPACITY = 6;

/**
 * Los seis huecos de un equipo de la 3.ª generación, seguidos desde `addr`: null en el que no hay nadie o no se lee. Null entero
 * si se sale de la memoria.
 *
 * Como en las demás generaciones, el juego descifra cada Pokémon en su sitio: uno a medias sigue como estaba en `before`, la
 * lectura anterior. Se reconoce por su PID, que no va cifrado; los iguales de un entrenador lo comparten, y vale antes el de su hueco.
 */
export function readSlots3(view: MemoryView, addr: number, before: readonly (PartyMon3 | null)[] = []): (PartyMon3 | null)[] | null {
  if (!view.contains(addr, CAPACITY * PK3_PARTY_SIZE)) return null;
  return Array.from({ length: CAPACITY }, (_, i) => {
    const at = addr + i * PK3_PARTY_SIZE;
    const raw = view.bytes(at, PK3_PARTY_SIZE)!;
    const pid = view.u32(at);
    return decodePartyPk3(raw) ?? (isBadEgg3(raw) ? null : ([before[i], ...before].find((m) => m?.pid === pid) ?? null));
  });
}

/** Los `count` primeros, sin los que no se leen. El juego guarda la cantidad en otro sitio, así que la da el motor. Null si es imposible. */
export function readParty3(view: MemoryView, addr: number, count: number, before: readonly PartyMon3[] = []): PartyMon3[] | null {
  if (!Number.isInteger(count) || count < 0 || count > CAPACITY) return null;
  return (
    readSlots3(view, addr, before)
      ?.slice(0, count)
      .filter((m) => m !== null) ?? null
  );
}
