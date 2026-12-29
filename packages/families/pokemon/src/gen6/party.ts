import { decodePartyPk6, type PartyMon6 } from './pk6';

/** En `+4`, distinto de cero si el juego lo da por huevo malo. */
const SANITY = 4;

/**
 * El equipo de la 6.ª generación. En la memoria del juego sus Pokémon no van seguidos: quien lo lee da los 260 bytes de cada
 * uno (`null`, si no ha podido).
 */
export class Party6 {
  private seen = new Map<number, PartyMon6>();

  /**
   * Omite los que no se descifran, salvo los que estaban en la lectura anterior: el juego los tiene a medias, y siguen como
   * estaban en ella, igual que en las otras generaciones. Se reconocen por su clave, que no va cifrada (el PID, sí).
   */
  read(raws: readonly (Uint8Array | null)[]): PartyMon6[] {
    const now = new Map<number, PartyMon6>();
    const mons: PartyMon6[] = [];
    for (const raw of raws) {
      if (!raw) continue;
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      const key = view.getUint32(0, true);
      const mon = decodePartyPk6(raw) ?? (view.getUint16(SANITY, true) ? undefined : this.seen.get(key));
      if (!mon) continue;
      mons.push(mon);
      now.set(key, mon);
    }
    this.seen = now;
    return mons;
  }
}
