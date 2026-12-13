import { type FamilyPlugin, type SessionContext, unavailable } from '@ss-link/core';
import { PARTY, type PartyReader } from './capabilities';
import { findParties, readParty } from './gen4/party';
import type { PartyMon } from './gen4/pk4';
import { WIRE_PROTOCOL } from './wire';

const RETRY_MS = 2000;

/**
 * El equipo de Gen 4, buscado en la memoria por su contenido (como mucho una búsqueda cada 2 s mientras no lo encuentre).
 * Sirve para cualquier juego, pero se queda con el primero que aparece, que podría ser una copia atrasada.
 */
export function scanParty(ctx: SessionContext): PartyReader {
  let addr: number | null = null;
  let lastSearch = -Infinity;
  let before: PartyMon[] = [];
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable('No hay memoria del juego');
      let mons = addr === null ? null : readParty(view, addr, before);
      if (!mons?.length) {
        addr = null;
        const now = Date.now();
        if (now - lastSearch >= RETRY_MS) {
          lastSearch = now;
          addr = findParties(view)[0] ?? null;
          mons = addr === null ? null : readParty(view, addr);
        }
      }
      before = mons ?? [];
      return mons?.length ? { mons, source: 'scan' } : unavailable('No se encuentra el equipo en la memoria');
    },
  };
}

/**
 * Familia Pokémon. Ofrece, como respaldo genérico, el equipo de Gen 4 buscándolo en la memoria. Un motor que sepa dónde
 * está lo anula.
 */
export const pokemonFamily: FamilyPlugin = {
  kind: 'family',
  id: 'pokemon',
  name: 'Pokémon',
  wireVersion: WIRE_PROTOCOL,
  appliesTo: (rom) => rom.systemId === 'nds',
  activate(ctx) {
    return ctx.capabilities.provide(PARTY, scanParty(ctx), 'family');
  },
};
