import type { PartyMon } from '../mon';
import { careOf, type MonCare } from '../party-care';
import { closeMon, isSoundMon, openMon, sealMon } from '../pk45';
import { decodeText5, encodeText5 } from './text5';

/** Tamaño de un Pokémon del equipo en Gen 5: 136 bytes de datos + 84 de combate (en Gen 4, 100). */
export const PK5_PARTY_SIZE = 220;
/** La última especie de Gen 5 (Genesect). */
export const MAX_SPECIES_GEN5 = 649;

/** Lo que no hay en un PK4. */
const OFF = {
  /** En Gen 4 sale del PID. */
  nature: 0x41,
  /** Bit 0: su habilidad es la oculta. Bit 1: es de N. */
  flags: 0x42,
};
const HIDDEN_ABILITY = 1;
const NATURES = 25;

/** Descodifica un Pokémon del equipo de Gen 5, o null si no lo es o si el juego lo tiene a medias (ver `openMon`). */
export function decodePartyPk5(raw: Uint8Array): PartyMon | null {
  const open = openMon(raw, PK5_PARTY_SIZE, MAX_SPECIES_GEN5);
  if (!open) return null;
  const nature = open.data.getUint8(OFF.nature);
  if (nature >= NATURES) return null;
  const hidden = (open.data.getUint8(OFF.flags) & HIDDEN_ABILITY) !== 0;
  return { generation: 5, ...open.mon, nickname: decodeText5(open.nickname), nature, ...(hidden ? { hiddenAbility: true } : {}) };
}

/** Lo que necesita curarse de un Pokémon del equipo de Gen 5, como `monCare`. */
export const monCare5 = (raw: Uint8Array): MonCare | null => careOf(openMon(raw, PK5_PARTY_SIZE, MAX_SPECIES_GEN5));

const BALL = { at: 0x83, max: 25 };
const MAX_MOVE = 559;

/** Si un Pokémon que llega de otro jugador se puede quedar en la partida, como `isSoundPk4`. */
export function isSoundPk5(raw: Uint8Array): boolean {
  const open = openMon(raw, PK5_PARTY_SIZE, MAX_SPECIES_GEN5);
  return !!open && isSoundMon(raw, open, BALL) && open.data.getUint8(OFF.nature) < NATURES && open.mon.moves.every(({ id }) => id <= MAX_MOVE);
}

/** Los sitios de los datos en un Pokémon del equipo ya descifrado. */
export { OFF as MON_AT } from '../pk45';

/** Cambia datos sueltos de un Pokémon del equipo de Gen 5, sin tocar los demás. `change` recibe sus bytes descifrados, con los sitios de `MON_AT`. Null como en `decodePartyPk5`. */
export function editPartyPk5(raw: Uint8Array, change: (data: DataView) => void): Uint8Array | null {
  const open = openMon(raw, PK5_PARTY_SIZE, MAX_SPECIES_GEN5);
  if (!open) return null;
  const { data } = open;
  change(data);
  return closeMon(new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, PK5_PARTY_SIZE).slice());
}

/** Codifica un Pokémon del equipo de Gen 5. `maxHp` manda sobre `stats.hp`. */
export function encodePartyPk5(mon: PartyMon): Uint8Array {
  return sealMon(mon, PK5_PARTY_SIZE, encodeText5(mon.nickname), (data) => {
    data.setUint8(OFF.nature, mon.nature);
    data.setUint8(OFF.flags, mon.hiddenAbility ? HIDDEN_ABILITY : 0);
  });
}
