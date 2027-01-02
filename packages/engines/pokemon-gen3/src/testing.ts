// Ayudas para las herramientas de `tools/`: no son parte de la API de la app. Importa `@ss-link/engine-pokemon-gen3/testing`.
import type { Memory } from '@ss-link/core';
import { encodePartyPk3, type PartyMon, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { hex } from './num';
import { BOX, BOX_AT } from './overworld/code';
import { loadVersions } from './versions';
import warps from '../versions/testing/warp.json';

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

/** Para comprobar `INSTANT_TEXT`: los textos que se escriben, y en cada uno, si está en marcha y por dónde va (0, pintando letras; 2 y 3, a que se pulse un botón). */
export const emeraldText = { printers: 0x020201b0, count: 32, size: 0x24, active: 0x1b, state: 0x1c, waiting: [2, 3] } as const;

/** Para comprobar `BATTLE` con lo que el juego usa para otra cosa: los datos de cada combatiente y el texto que enseña. */
export const emeraldBattle = {
  /** Cuántos combatientes hay: los datos de los demás son de un combate anterior. */
  count: 0x0202406c,
  /** Los cuatro combatientes, con lo que ocupa cada uno, sus PS y su PID. */
  battlers: 0x02024084,
  battler: { size: 0x58, hp: 0x28, pid: 0x48 },
  /** El último texto del combate. */
  text: { at: 0x02022e2c, size: 300 },
  /** En el primer bloque de la partida, los personajes del mapa: lo que ocupa cada uno, su número, su casilla, cómo se mueve y hasta dónde ve. */
  people: { at: 0xc70, size: 24, count: 64, id: 0, x: 4, y: 6, movement: 9, sight: 14 },
  /** En el mismo bloque, la octava medalla: con ella obedece cualquiera. */
  lastBadge: { at: 0x137d, bit: 0x40 },
  /** Cómo se mueve el que se queda quieto mirando arriba o abajo. */
  looking: { UP: 7, DOWN: 8 },
} as const;

/** Para luchar con los menús y comprobar una captura. */
export const emeraldCatch = {
  /** Un bit por cada combatiente con una orden sin acabar, lo que se le ha ordenado a cada uno, y dónde está el cursor de su menú y el de sus ataques. */
  busy: 0x02024068,
  orders: { at: 0x02023064, size: 0x200, action: 18, move: 20 },
  /** De qué lado está cada combatiente en esta pantalla: los pares, los del jugador. */
  positions: 0x02024076,
  cursors: { action: 0x020244ac, move: 0x020244b0 },
  /** El bolsillo que enseña la bolsa, y el de las Balls. */
  pocket: { at: 0x0203ce5d, balls: 1 },
  /** En el segundo bloque, los capturados; y en el primero, las Balls de la bolsa y cuántos se han capturado. */
  owned: { at: 0x28, size: 52 },
  balls: { at: 0x650, slots: 16 },
  captures: 0x15c8,
  /** El puntero a las cajas: los huecos, tras cuatro bytes. */
  storage: 0x03005d94,
  boxes: { at: 4, slots: 14 * 30, size: 80 },
  /** El identificador del jugador. */
  trainer: 0x0a,
} as const;

/** En la ROM, donde el código nombra la tabla de entrenadores, y lo que ocupa cada uno. */
const TRAINERS = { namedAt: 0x03587c, row: 0x28 };

/** Pone los datos de un entrenador (nombre, equipo y si lucha en doble) en el lugar de otro. Cambia `rom`. */
export function swapEmeraldTrainer(rom: Uint8Array, id: number, by: number): void {
  const table = new DataView(rom.buffer, rom.byteOffset).getUint32(TRAINERS.namedAt, true) - 0x0800_0000;
  rom.copyWithin(table + id * TRAINERS.row, table + by * TRAINERS.row, table + (by + 1) * TRAINERS.row);
}

/** Hace que los guiones que retan con un entrenador reten con otro: no solo su equipo, también quién es. Cambia `rom`. */
export function replaceEmeraldTrainer(rom: Uint8Array, id: number, by: number): void {
  const [trainerBattle, unused] = [0x5c, 0];
  let changed = 0;
  for (let at = 0; at + 6 <= rom.length; at++) {
    if (rom[at] !== trainerBattle || rom[at + 2] !== (id & 0xff) || rom[at + 3] !== id >> 8 || rom[at + 4] !== unused || rom[at + 5] !== unused) continue;
    rom.set([by & 0xff, by >> 8], at + 2);
    changed++;
  }
  if (!changed) throw new Error(`Ningún guion reta con el entrenador ${id}`);
}

/** Para comprobar a los amigos en el mapa sin preguntar al motor que los pone. */
export const emeraldFriends = {
  /** Los números de los amigos, y el del protagonista. */
  ids: { from: 200, to: 206 },
  player: 0xff,
  object: { size: 0x24, count: 16, graphic: 0x05, id: 0x08, x: 0x10, y: 0x12 },
  /** Un guion o un menú tienen parado al jugador. */
  locked: 0x03000f2c,
  /** Cuántas veces ha dibujado la pantalla el juego. */
  frames: 0x030022e0,
  sprites: 0x02020630,
  sprite: { size: 0x44, count: 64, routine: 0x1c, marks: 0x3e },
} as const;

/** La rutina que mueve al Pokémon de Surf en esa versión. */
export function emeraldMount(versionId: string): number {
  const version = loadVersions().find((v) => v.id === versionId);
  if (!version) throw new Error(`No hay datos de ${versionId}`);
  return version.functions.updateSurfMount;
}

/** Lleva al jugador a esa casilla con la función de bucear del juego: en el agua, haciendo Surf. Con el código de los amigos puesto y el mapa en marcha. */
export function warpEmerald(emu: Memory, versionId: string, { map, x, y }: { map: number; x: number; y: number }, run: (frames: number) => void): void {
  const at = (warps as Record<string, { setPlace: string; dive: string } | undefined>)[versionId];
  if (!at) throw new Error(`Falta ${versionId} en versions/testing/warp.json`);
  const [setPlace, dive] = [hex(at.setPlace, versionId), hex(at.dive, versionId)];
  for (const [func, args] of [
    [setPlace, [map >> 8, map & 0xff, -1, x, y]],
    [dive, []],
  ] as const) {
    const box = new Uint32Array(11);
    box[BOX.func] = func | 1;
    args.forEach((v, i) => (box[BOX.args + i] = v));
    box[BOX.state] = 1;
    emu.write('main', BOX_AT, new Uint8Array(box.buffer));
    run(3);
  }
}

/** Para comprobar `WILD_ENCOUNTERS`: con qué se lleva el juego a otro sitio y se provoca lo que casi nunca pasa. */
export const emeraldWild = {
  /** El puntero al segundo bloque, y en él, el bit que hace que al continuar se siga en otro mapa, y la clave de las cantidades de la bolsa. */
  block2: 0x03005d90,
  elsewhere: { at: 0x09, bit: 0x01 },
  key: 0xac,
  /** En el primero, ese mapa (grupo, número, ninguna puerta y la casilla), el objeto de Select y los objetos clave. */
  destination: 0x0c,
  registered: 0x496,
  keyItems: 0x5d8,
  /** La variable de la Cueva Cambiante, el brote, y el errante con dónde está. */
  cave: 0x1418,
  outbreak: 0x2b90,
  roamer: 0x31dc,
  roamerMap: 0x0203bc86,
  /** Lo que hace el juego a la vez: dieciséis, con su rutina, si está en marcha y, en `step`, por dónde va. */
  tasks: { at: 0x03005e00, size: 0x28, count: 16, active: 4, step: 8 },
  /** Con la caña, el paso en el que hay que tirar. */
  bite: 7,
  oldRod: 262,
} as const;

export { compareEmeraldSaves } from './testing/save-diff';
export { bossesEmerald, type Moment as EmeraldMoment, progressEmerald, savedMapEmerald } from './testing/story-test';
export { battleChangesEmerald, findFoeEmerald, type RematchFoe as EmeraldFoe, rematchEmerald, waitRematchEmerald } from './testing/rematch-test';

/** En la ROM, el puntero a los datos de las especies, lo que ocupa cada una y, en ella, la experiencia que da. */
export const emeraldTables = { species: 0x1bc, speciesRow: 28, yield: 9 } as const;
