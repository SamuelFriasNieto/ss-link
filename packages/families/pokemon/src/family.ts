import { type FamilyPlugin, unavailable } from '@ss-link/core';
import { PARTY, type PartyReader } from './capabilities';
import { findParties, readParty } from './gen4/party';
import { WIRE_PROTOCOL } from './wire';

const RETRY_MS = 2000;

/**
 * Familia Pokémon. Ofrece, como respaldo genérico, el equipo de Gen 4 buscándolo en la memoria
 * (como mucho una búsqueda cada 2 s mientras no lo encuentre). Un motor con datos de versión lo anula.
 */
export const pokemonFamily: FamilyPlugin = {
  kind: 'family',
  id: 'pokemon',
  name: 'Pokémon',
  wireVersion: WIRE_PROTOCOL,
  appliesTo: (rom) => rom.systemId === 'nds',
  activate(ctx) {
    let addr: number | null = null;
    let lastSearch = -Infinity;
    const reader: PartyReader = {
      read() {
        const view = ctx.memory();
        if (!view) return unavailable('No hay memoria del juego');
        let mons = addr === null ? null : readParty(view, addr);
        if (!mons?.length) {
          addr = null;
          const now = Date.now();
          if (now - lastSearch >= RETRY_MS) {
            lastSearch = now;
            addr = findParties(view)[0] ?? null;
            mons = addr === null ? null : readParty(view, addr);
          }
        }
        return mons?.length ? { mons, source: 'scan' } : unavailable('No se encuentra el equipo en la memoria');
      },
    };
    return ctx.capabilities.provide(PARTY, reader, 'family');
  },
};
