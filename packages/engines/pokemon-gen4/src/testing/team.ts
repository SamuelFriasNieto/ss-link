import type { Emulator, Memory } from '@ss-link/core';
import { type PartyMon, encodePartyPk4, isSoundPk4, PK4_PARTY_SIZE, readParty } from '@ss-link/family-pokemon';
import { findBlockPointer } from '../save-block';
import { SAVE_LAYOUT, type SaveLayout } from '../versions';

/** Dónde está el equipo, cuando ningún hueco está a medio descifrar: escribir encima de uno lo rompería. */
function partyAt(emu: Emulator & Memory, layout: SaveLayout): number {
  for (let tries = 0; tries < 600; tries++, emu.runFrame()) {
    const view = emu.read('main');
    const pointer = view && findBlockPointer(view, layout);
    const block = pointer && view?.u32(pointer);
    if (!view || !block) continue;
    const at = block + layout.party;
    if (readParty(view, at)?.length === view.u32(at + 4)) return at;
  }
  throw new Error('No se encuentra el equipo: la partida no ha llegado al mapa');
}

/**
 * En una partida con un solo Pokémon, le pone de compañero el segundo de estos. El que hay se queda, salvo que no se pueda
 * dar a nadie (el de `ADAS.sav` lo escribió una prueba, sin entrenador ni Ball): entonces es el primero de estos. Con más de uno, no toca nada.
 */
export function fillTeam(emu: Emulator & Memory, layout: SaveLayout, [first, second]: [Uint8Array, Uint8Array]) {
  const at = partyAt(emu, layout);
  const party = emu.read('main', { address: at, length: 8 + PK4_PARTY_SIZE });
  if (party?.u32(at + 4) !== 1) return;
  if (!isSoundPk4(party.raw.slice(8))) emu.write('main', at + 8, first);
  emu.write('main', at + 8 + PK4_PARTY_SIZE, second);
  emu.write('main', at + 4, Uint8Array.of(2, 0, 0, 0));
}

/** `layout`: dónde está el equipo en la partida de su programa. */
export function setTeam(emu: Emulator & Memory, team: PartyMon[], layout: SaveLayout = SAVE_LAYOUT) {
  const party = new Uint8Array(8 + 6 * PK4_PARTY_SIZE);
  new DataView(party.buffer).setUint32(0, 6, true);
  new DataView(party.buffer).setUint32(4, team.length, true);
  team.forEach((m, i) => party.set(encodePartyPk4(m), 8 + i * PK4_PARTY_SIZE));
  emu.write('main', partyAt(emu, layout), party);
}

/** Equipo de prueba independiente de la partida. Se completan dueño y experiencia con las funciones del juego. */
export function battleTeam(evolution: boolean, solo = false): PartyMon[] {
  const mon = (species: number, level: number, moves: number[]): PartyMon => ({
    pid: 0x12000000 + species,
    species,
    level,
    nickname: 'PRUEBA',
    hp: 32,
    maxHp: 32,
    nature: (0x12000000 + species) % 25,
    form: 0,
    egg: false,
    item: 0,
    ability: 1,
    moves: moves.map((id) => ({ id, pp: 20 })),
    stats: { hp: 32, atk: 22, def: 20, spa: 18, spd: 20, spe: 20 },
    ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
  });
  return [evolution ? mon(152, 16, [332, 45, 75, 77]) : mon(74, 11, [solo ? 332 : 33, 111, 88, 397]), mon(158, 14, [44, 43, 55, 99])];
}

/** El margen hasta el nivel 41 evita diálogos de movimientos en mitad de la serie. */
export function sharingTeam() {
  const pair = battleTeam(false);
  return Array.from({ length: 6 }, (_, index) => {
    const mon = pair[index % 2];
    const pid = mon.pid + 256 * index;
    return { ...mon, pid, nature: pid % 25, level: 40, exp: 56660, moves: [{ id: 332, pp: 20 }] };
  });
}
