// Ayudas para los tests de quien usa la familia. No es parte de la API de la app: importa `@ss-link/family-pokemon/testing`.
import { encodeText5 } from './gen5/text5';
import type { PartyMon, StatSet } from './mon';

const flat = (n: number): StatSet => ({ hp: n, atk: n, def: n, spa: n, spd: n, spe: n });

/**
 * Un Pokémon del equipo con lo que se le pase y, en lo demás, valores coherentes con un PK4 de Gen 4: no es huevo, la
 * naturaleza sale del PID, sin IVs ni EVs, sin objeto y sin movimientos. Así sobrevive igual a `encodePartyPk4` y `decodePartyPk4`, salvo si se le
 * pasa una `nature` que no es la del PID (en Gen 4 se descodifica siempre del PID).
 */
export function partyMon(m: Pick<PartyMon, 'pid' | 'species' | 'nickname' | 'level' | 'hp' | 'maxHp'> & Partial<PartyMon>): PartyMon {
  return { egg: false, form: 0, nature: (m.pid >>> 0) % 25, stats: { ...flat(10), hp: m.maxHp }, ivs: flat(0), evs: flat(0), ability: 0, item: 0, moves: [], ...m };
}

/** Un archivo de textos de la 5.ª generación, cifrado como lo hace el juego. */
export function encodeMessages5(texts: readonly string[]): Uint8Array {
  const section = 16;
  const units = texts.map(encodeText5);
  let at = 4 + texts.length * 8;
  const size = at + units.reduce((n, u) => n + u.length * 2, 0);
  const dv = new DataView(new ArrayBuffer(section + size));
  dv.setUint16(0, 1, true);
  dv.setUint16(2, texts.length, true);
  dv.setUint32(4, size, true);
  dv.setUint32(12, section, true);
  dv.setUint32(section, size, true);
  units.forEach((u, i) => {
    dv.setUint32(section + 4 + i * 8, at, true);
    dv.setUint16(section + 8 + i * 8, u.length, true);
    let key = (0x7c89 + i * 0x2983) & 0xffff;
    u.forEach((c, j) => {
      dv.setUint16(section + at + j * 2, c ^ key, true);
      key = ((key << 3) | (key >>> 13)) & 0xffff;
    });
    at += u.length * 2;
  });
  return new Uint8Array(dv.buffer);
}
