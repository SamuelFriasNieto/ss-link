// Lo que captura el compañero: el salvaje lo ha creado el juego del retado, así que llega como si fuera suyo.
import { decodePartyPk3, editPk3, PK3 } from '@ss-link/family-pokemon';

export interface Owner {
  /** El número visible y el secreto, juntos como en el juego. */
  id: number;
  /** El idioma de su juego, con el número del juego. */
  language: number;
}
const halves = (n: number) => (n >>> 16) ^ (n & 0xffff);
export const isShiny3 = (pid: number, owner: number): boolean => (halves(pid) ^ halves(owner)) < 8;

/**
 * El mismo Pokémon, de ese jugador. Que brille depende de quién es: si brillaba en el combate, se le busca otro PID con el que también
 * brille para él, con la misma naturaleza, sexo, habilidad y forma.
 */
export function ownedBy(raw: Uint8Array, { id, language }: Owner): Uint8Array {
  const mon = decodePartyPk3(raw);
  const withPid = (pid: number) =>
    editPk3(raw, (plain) => {
      plain.setUint32(PK3.pid, pid, true);
      plain.setUint32(PK3.trainerId, id, true);
      plain.setUint8(PK3.language, language);
    }) ?? raw;
  if (!mon) return raw;
  const before = new DataView(raw.buffer, raw.byteOffset).getUint32(PK3.trainerId, true);
  if (!isShiny3(mon.pid, before) || isShiny3(mon.pid, id)) return withPid(mon.pid);
  // El sexo y la habilidad salen del último byte: no cambia.
  for (let i = 0; i < 0x100 * 8; i++) {
    const low = (mon.pid & 0xff) | ((i >> 3) << 8);
    const pid = (((halves(id) ^ low ^ (i & 7)) << 16) | low) >>> 0;
    if (pid % 25 !== mon.nature) continue;
    const made = withPid(pid);
    if (decodePartyPk3(made)?.form === mon.form) return made;
  }
  return withPid(mon.pid);
}
