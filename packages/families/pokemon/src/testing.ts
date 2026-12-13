// Ayudas para los tests de quien usa la familia. No es parte de la API de la app: importa `@ss-link/family-pokemon/testing`.
import type { PartyMon, StatSet } from './gen4/pk4';

const flat = (n: number): StatSet => ({ hp: n, atk: n, def: n, spa: n, spd: n, spe: n });

/**
 * Un Pokémon del equipo con lo que se le pase y, en lo demás, valores coherentes con un PK4 de Gen 4: no es huevo, la
 * naturaleza sale del PID, sin IVs ni EVs, ni variocolor ni hembra, y sin objeto. Así sobrevive igual a `encodePartyPk4` y `decodePartyPk4`, salvo si se le
 * pasa una `nature` que no es la del PID (en Gen 4 se descodifica siempre del PID).
 */
export function partyMon(m: Pick<PartyMon, 'pid' | 'species' | 'nickname' | 'level' | 'hp' | 'maxHp'> & Partial<PartyMon>): PartyMon {
  return { egg: false, form: 0, nature: (m.pid >>> 0) % 25, stats: { ...flat(10), hp: m.maxHp }, ivs: flat(0), evs: flat(0), ability: 0, shiny: false, female: false, item: 0, ...m };
}
