// Ayudas para las herramientas de `tools/`: no son parte de la API de la app. Importa `@ss-link/engine-pokemon-gen3/testing`.
import type { Memory } from '@ss-link/core';
import { encodePartyPk3, type PartyMon, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';

/**
 * Dónde está lo que hace falta para jugar solo (`tools/emerald`): las direcciones de pokeemerald, iguales en español y en
 * inglés (#481). Van aparte de las de `versions/*.json`, aunque alguna se repita, para que una errata en ellas se note.
 */
export const emeraldPlay = {
  /** El puntero al bloque de la partida con el mapa y la casilla. */
  block: 0x03005d8c,
  /** La rutina que dibuja la pantalla de ahora, y la de cada VBlank. */
  screen: 0x030022c4,
  vblank: 0x030022cc,
  /** La cabecera del mapa cargado, sus casillas y los personajes. */
  header: 0x02037318,
  layout: 0x03005dc0,
  objects: 0x02037350,
  /** El menú de Start: en qué opción está el cursor y, en el byte siguiente, cuántas hay. */
  menu: 0x0203760e,
  /** El equipo, y cuántos hay. */
  party: 0x020244ec,
  partyCount: 0x020244e9,
} as const;

/** Cambia el equipo en la memoria. */
export function setEmeraldTeam(emu: Memory, team: readonly PartyMon[]): void {
  const bytes = new Uint8Array(6 * PK3_PARTY_SIZE);
  team.forEach((m, i) => bytes.set(encodePartyPk3(m), i * PK3_PARTY_SIZE));
  emu.write('main', emeraldPlay.party, bytes);
  emu.write('main', emeraldPlay.partyCount, Uint8Array.of(team.length));
}
