import { type FamilyPlugin, type SessionContext, unavailable } from '@ss-link/core';
import { PARTY, type PartyReader } from './capabilities';
import { findParties, readParty } from './gen4/party';
import { findParties5, readParty5 } from './gen5/party';
import { generationOf } from './generation';
import type { PartyMon } from './mon';
import { texts } from './texts';
import { WIRE_PROTOCOL } from './wire';

const RETRY_MS = 2000;

/**
 * El equipo, buscado en la memoria por su contenido (como mucho una búsqueda cada 2 s mientras no lo encuentre).
 * Sirve para cualquier juego, pero se queda con el primero que aparece, que podría ser una copia atrasada.
 *
 * Busca solo la forma de la generación de la ROM, y no las dos: un equipo de un solo Pokémon pasa por bueno en ambas, y con la
 * que no es salen mal el mote y la naturaleza.
 */
export function scanParty(ctx: SessionContext): PartyReader {
  const t = texts[ctx.locale];
  const gen5 = generationOf(ctx.rom) === 5;
  const find = gen5 ? findParties5 : findParties;
  const readAt = gen5 ? readParty5 : readParty;
  let addr: number | null = null;
  let lastSearch = -Infinity;
  let before: PartyMon[] = [];
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable(t.noMemory);
      let mons = addr === null ? null : readAt(view, addr, before);
      if (!mons?.length) {
        addr = null;
        const now = Date.now();
        if (now - lastSearch >= RETRY_MS) {
          lastSearch = now;
          addr = find(view)[0] ?? null;
          mons = addr === null ? null : readAt(view, addr);
        }
      }
      before = mons ?? [];
      return mons?.length ? { mons, source: 'scan' } : unavailable(t.noParty);
    },
  };
}

/**
 * Familia Pokémon. Ofrece, como respaldo genérico, el equipo buscándolo en la memoria. Un motor que sepa dónde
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
