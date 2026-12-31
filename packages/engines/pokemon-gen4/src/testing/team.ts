import type { Emulator, Memory } from '@ss-link/core';
import { decodePartyPk4, type PartyMon, encodePartyPk4, PK4_PARTY_SIZE } from '@ss-link/family-pokemon';
import { findBlockPointer } from '../save-block';
import { SAVE_LAYOUT, type SaveLayout } from '../versions';

/** `layout`: dónde está el equipo en la partida de su programa. */
export function setTeam(emu: Emulator & Memory, team: PartyMon[], layout: SaveLayout = SAVE_LAYOUT) {
  /** Dónde está el equipo, cuando ningún hueco está a medio descifrar: escribir encima de uno lo rompería. */
  const partyAt = (): number => {
    for (let tries = 0; tries < 600; tries++, emu.runFrame()) {
      const view = emu.read('main');
      const pointer = view && findBlockPointer(view, layout);
      const block = pointer && view?.u32(pointer);
      if (!view || !block) continue;
      const at = block + layout.party;
      const slots = Array.from({ length: view.u32(at + 4)! }, (_, i) => view.bytes(at + 8 + i * PK4_PARTY_SIZE, PK4_PARTY_SIZE));
      if (slots.length && slots.every((raw) => raw && decodePartyPk4(raw))) return at;
    }
    throw new Error('No se encuentra el equipo: la partida no ha llegado al mapa');
  };

  const party = new Uint8Array(8 + 6 * PK4_PARTY_SIZE);
  new DataView(party.buffer).setUint32(0, 6, true);
  new DataView(party.buffer).setUint32(4, team.length, true);
  team.forEach((m, i) => party.set(encodePartyPk4(m), 8 + i * PK4_PARTY_SIZE));
  emu.write('main', partyAt(), party);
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
