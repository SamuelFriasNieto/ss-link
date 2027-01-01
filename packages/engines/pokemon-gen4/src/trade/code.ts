// El intercambio del propio juego, sin su pantalla de elegir (ADR 0082). Una tarea nuestra sale del mapa, llama a la del
// intercambio por conexión en su paso de la escena, con los dos Pokémon ya puestos, y vuelve. Así la escena, la evolución
// y la partida guardada son las del juego. Las funciones se buscan por su huella; los nombres, de github.com/pret/pokeheartgold.
import type { MemoryView } from '@ss-link/core';
import { TRADE_ORDER, TRADED_FRIENDSHIP } from '@ss-link/family-pokemon';
import { assemble, CodeFinder, inRam, type Overlay } from '@ss-link/system-nds';
import { MemoryView as View } from '@ss-link/core';
import { PRINTS } from '../duo-battle/functions';
import { findAlternative } from '../patterns';
import type { TradeProgram } from '../game';

/** Las que hacen falta. */
export interface TradeCode {
  createFieldTask: number;
  /** `TaskManager_GetFieldSystem`. */
  getField: number;
  /** Dejar la pantalla en negro, quitar el mapa, volver a ponerlo y aclarar: las que usa un intercambio con un personaje. */
  fadeOut: number;
  leaveMap: number;
  restoreMap: number;
  fadeIn: number;
  alloc: number;
  /** `TaskManager_Call`. */
  call: number;
  /** `Task_WirelessTrade`, y la que prepara sus datos. */
  wireless: number;
  initArgs: number;
  getParty: number;
  getMon: number;
  copyMon: number;
  setMon: number;
  /** `UpdatePokedexWithReceivedSpecies`. */
  pokedex: number;
  /** `BoxMonSetTrainerMemo`: apunta en un huevo que ha llegado por intercambio. */
  memo: number;
  /** `Pokemon_RemoveCapsule`: los sellos de la Ball son del otro jugador. */
  removeCapsule: number;
}

/**
 * `calls`: qué función llama el salto que hay a tantos bytes del principio. Las tres primeras son largas, y casi todo lo que
 * hace falta sale de ellas. Donde hay dos huellas, la segunda es la de Platino, Diamante y Perla.
 */
type Calls = Partial<Record<keyof TradeCode, number>>;
const FROM: { self?: keyof TradeCode; prints: { print: string; reads: Calls }[] }[] = [
  {
    // Task_NPCTrade
    prints: [
      {
        print: 'b570 b082 1c05 .... .... 1c06 1c28 .... .... 1c04 6860 2806',
        reads: { getField: 0x06, fadeOut: 0x5e, leaveMap: 0x6c, restoreMap: 0x88, fadeIn: 0x96 },
      },
    ],
  },
  { prints: [{ print: 'b5f8 1c07 1c0d 1c18 212c 1c16 9300 .... .... 2100 222c 1c04', reads: { alloc: 0x0e, call: 0x3a } }] }, // CallTask_NPCTrade
  {
    self: 'wireless',
    prints: [
      { print: 'b5f0 b08b 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2807', reads: { initArgs: 0x52, getMon: 0x18c, copyMon: 0x194 } },
      { print: 'b5f0 b08d 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2807', reads: { initArgs: 0x52, getMon: 0x198, copyMon: 0x1a0 } },
    ],
  },
  {
    self: 'pokedex',
    prints: [
      { print: 'b5f8 1c0e 1c05 1c30 214c 2200 .... .... 2800 d11e 1c30 2105', reads: {} },
      { print: 'b5f8 1c0c 1c05 1c20 214c 2200 .... .... 2800 d11d 1c28 .... .... 1c06 1c28 .... .... 1c07 1c20 2105', reads: {} },
    ],
  },
  {
    self: 'memo',
    prints: [
      { print: 'b5f8 1c04 1c0f 1c1d 9e06 2a07 d900 .... 1892', reads: {} },
      { print: 'b5f8 1c04 1c0f 1c1d 9e06 2a06 d900 .... 1892 447a', reads: {} },
    ],
  },
  {
    // La segunda, solo de Diamante y Perla: sus datos de un Pokémon van uno menos.
    self: 'removeCapsule',
    prints: [
      { print: 'b518 b087 1c04 2000 a900 7008 a900 3101 2218 .... .... 1c20 21a2 aa00', reads: {} },
      { print: 'b518 b087 1c04 2000 a900 7008 a900 3101 2218 .... .... 1c20 21a1 aa00', reads: {} },
    ],
  },
  { self: 'createFieldTask', prints: [{ print: PRINTS.createFieldTask[0].print, reads: {} }] },
  { self: 'setMon', prints: [{ print: PRINTS.setMon[0].print, reads: {} }] },
];
/** En `initArgs`, dónde llama a `SaveArray_Party_Get`. */
const PARTY_CALL = 0x10;

/** Las funciones del código fijo, o null si falta alguna o no está donde se espera. */
export function findTradeCode(view: MemoryView): TradeCode | null {
  const code = new CodeFinder(view);
  const found: Partial<TradeCode> = {};
  for (const { prints, self } of FROM) {
    const which = findAlternative(code, prints);
    if (!which) return null;
    const { at, reads } = which;
    if (self) found[self] = at;
    for (const [name, offset] of Object.entries(reads)) {
      const to = code.callAt(at + offset);
      if (to === null || !inRam(to)) return null;
      found[name as keyof TradeCode] = to;
    }
  }
  const getParty = code.callAt(found.initArgs! + PARTY_CALL);
  return getParty === null || !inRam(getParty) ? null : { ...(found as Omit<TradeCode, 'getParty'>), getParty };
}

/** La segunda, la de Diamante y Perla. */
const SAVE = [
  { print: 'b510 1c04 .... .... 68e0 .... .... 2802 d101 2001 bd10 2000 bd10', reads: null },
  { print: 'b510 1c04 .... .... 1c20 2104 2200 .... .... 6ba0', reads: null },
];
const SAVE_HEAD = 4;

/** `Field_SaveGameNormal`, en uno de los trozos del mapa (`trade.overlay`), y sus primeros bytes, que dicen si está cargado. */
export function findSaveGame({ base, code }: Overlay): { at: number; head: Uint8Array } | null {
  const at = findAlternative(new CodeFinder(new View({ name: 'overlay', base, size: code.length }, code)), SAVE)?.at;
  return at === undefined ? null : { at, head: code.slice(at - base, at - base + SAVE_HEAD) };
}

/**
 * Desde el final de la memoria libre: debajo del bloque de la revancha (`rematch.ts`, 0x8100), que era el más bajo de los del motor.
 */
export const FROM_END = 0x8c00;
export const BLOCK_SIZE = 0xa00;
export const MARK = 0x31445254; // TRD1
/** Dónde va cada cosa en el bloque. El código, detrás de la marca. */
export const AT = { mark: 0, code: 0x10, friendship: 0x5f0, box: 0x600, profile: 0x660, received: 0x700, mine: 0x800 };

/** El buzón, en palabras. */
export const BOX = {
  step: 0,
  slot: 1,
  /** Los datos del intercambio del juego, mientras dura. */
  data: 2,
  /** Lo que pide la app. */
  order: 3,
  /** Cuántas vueltas del mapa más se espera parado: la app lo repone. A cero, la tarea se va sola. */
  left: 4,
  egg: 5,
  /** Cómo han acabado los dos guardados: 1, mal; 2, bien. */
  first: 6,
  last: 7,
} as const;
export const BOX_WORDS = BOX.last + 1;
/** Los pasos. Hasta `hold` no se ha tocado nada. */
export const STEP = { hold: 0, leaveMap: 1, scene: 2, restoreMap: 3, save: 4, end: 5, done: 6, left: 7 } as const;

const MON_SIZE = 236;
const PROFILE_SIZE = 32;
const [FRIENDSHIP, HEAP_FIELD, HEAP_SCENE, LINK_TRADE] = [9, 11, 32, 5];

const program = ({ trade, field }: TradeProgram) => `
trade:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r5, r0
  ldr r4, =box
  ldr r3, =getField
  blx r3
  movs r6, r0              ; r4 = buzón, r5 = tarea, r6 = mapa
  ldr r0, [r4, #0]
  cmp r0, #${STEP.hold}
  beq hold
  cmp r0, #${STEP.leaveMap}
  beq to_leave
  cmp r0, #${STEP.scene}
  beq to_scene
  cmp r0, #${STEP.restoreMap}
  beq to_restore
  cmp r0, #${STEP.save}
  beq to_save
  movs r0, #${STEP.done}
finish:
  str r0, [r4, #0]
  movs r0, #1
  b out
to_leave:
  b leave
to_scene:
  b scene
to_restore:
  b restore
to_save:
  b save
hold:
  ldr r0, [r4, #${BOX.order * 4}]
  cmp r0, #${TRADE_ORDER.go}
  beq swap
  cmp r0, #${TRADE_ORDER.leave}
  beq go_away
  ldr r0, [r4, #${BOX.left * 4}]
  cmp r0, #0
  beq go_away
  subs r0, #1
  str r0, [r4, #${BOX.left * 4}]
  movs r0, #0
  b out
go_away:
  movs r0, #${STEP.left}
  b finish
swap:                      ; el recibido ocupa el hueco, y se guarda
  ldr r0, [r6, #${field.save}]
  ldr r3, =getParty
  blx r3
  ldr r1, [r4, #${BOX.slot * 4}]
  ldr r3, =getMon
  blx r3
  movs r7, r0
  ldr r1, =mine
  ldr r3, =copyMon
  blx r3
  ldr r0, [r4, #${BOX.egg * 4}]
  cmp r0, #0
  bne swap_memo
  ldr r0, =received
  movs r1, #${FRIENDSHIP}
  ldr r2, =friendship
  ldr r3, =setMon
  blx r3
swap_memo:
  movs r0, #${HEAP_FIELD}
  str r0, [sp, #0]
  ldr r0, =received
  ldr r1, =profile
  movs r2, #${LINK_TRADE}
  movs r3, #0
  ldr r7, =memo
  blx r7
  ldr r0, =received
  ldr r3, =removeCapsule
  blx r3
  ldr r0, [r6, #${field.save}]
  ldr r3, =getParty
  blx r3
  ldr r1, [r4, #${BOX.slot * 4}]
  ldr r3, =getMon
  blx r3
  movs r1, r0
  ldr r0, =received
  ldr r3, =copyMon
  blx r3
  ldr r0, [r6, #${field.save}]
  ldr r1, =received
  ldr r3, =pokedex
  blx r3
  movs r0, r6
  ldr r3, =saveGame
  blx r3
  adds r0, #1
  str r0, [r4, #${BOX.first * 4}]
  movs r0, r5
  ldr r3, =fadeOut
  blx r3
  b next
leave:
  movs r0, r5
  ldr r3, =leaveMap
  blx r3
  b next
.pool
scene:                     ; los datos del intercambio, en el paso de la escena
  movs r0, #${HEAP_SCENE}
  movs r1, #${trade.size}
  ldr r3, =alloc
  blx r3
  movs r7, r0
  str r7, [r4, #${BOX.data * 4}]
  movs r1, #0
  movs r2, #0
scene_zero:
  str r1, [r7, r2]
  adds r2, #4
  cmp r2, #${trade.size}
  bne scene_zero
  movs r0, r7
  adds r0, #${trade.args}
  movs r1, r6
  ldr r3, =initArgs
  blx r3
  ldr r0, =mine
  ldr r1, [r7, #${trade.mine}]
  ldr r3, =copyMon
  blx r3
  ldr r0, =received
  ldr r1, [r7, #${trade.received}]
  ldr r3, =copyMon
  blx r3
  ldr r0, =profile
  ldr r1, [r7, #${trade.profile}]
  movs r2, #0
scene_profile:
  ldr r3, [r0, r2]
  str r3, [r1, r2]
  adds r2, #4
  cmp r2, #${PROFILE_SIZE}
  bne scene_profile
  ldr r0, [r4, #${BOX.slot * 4}]
  str r0, [r7, #${trade.slot}]
  movs r0, #1
  str r0, [r7, #${trade.agreed}]
  movs r0, #${trade.scene}
  str r0, [r7, #0]
  movs r0, r5
  ldr r1, =exchange
  movs r2, r7
  ldr r3, =call
  blx r3
  b next
restore:
  movs r0, #0
  str r0, [r4, #${BOX.data * 4}]
  movs r0, r5
  ldr r3, =restoreMap
  blx r3
  b next
save:
  movs r0, r6
  ldr r3, =saveGame
  blx r3
  adds r0, #1
  str r0, [r4, #${BOX.last * 4}]
  movs r0, r5
  ldr r3, =fadeIn
  blx r3
next:
  ldr r0, [r4, #0]
  adds r0, #1
  str r0, [r4, #0]
  movs r0, #0
out:
  add sp, #4
  pop {r4, r5, r6, r7, pc}
.pool
exchange_task:             ; la del juego; al acabar la escena, suelta lo suyo en vez de volver a elegir
  push {r4, lr}
  ldr r3, =wireless
  blx r3
  cmp r0, #0
  bne exchange_out
  ldr r4, =box
  ldr r4, [r4, #${BOX.data * 4}]
  ldr r1, [r4, #0]
  cmp r1, #${trade.after}
  bne exchange_out
  str r0, [r4, #${trade.agreed}]
  movs r1, #${trade.finish}
  str r1, [r4, #0]
exchange_out:
  pop {r4, pc}
`;

/** El bloque entero con todo lo demás a cero, y dónde empieza la tarea. */
export function tradeBlock(data: TradeProgram, code: TradeCode, saveGame: number, base: number): { bytes: Uint8Array; task: number } {
  const symbols: Record<string, number> = { exchange: 0 };
  for (const [name, at] of Object.entries({ ...code, saveGame })) symbols[name] = at | 1;
  for (const name of ['box', 'friendship', 'profile', 'received', 'mine'] as const) symbols[name] = base + AT[name];
  const source = program(data);
  symbols.exchange = assemble(source, base + AT.code, symbols).labels.exchange_task | 1;
  const { bytes, labels } = assemble(source, base + AT.code, symbols);
  if (AT.code + bytes.length > AT.friendship) throw new Error('el código del intercambio no cabe');
  const block = new Uint8Array(AT.box);
  new DataView(block.buffer).setUint32(AT.mark, MARK, true);
  new DataView(block.buffer).setUint32(AT.friendship, TRADED_FRIENDSHIP, true);
  block.set(bytes, AT.code);
  return { bytes: block, task: labels.trade };
}

export { MON_SIZE, PROFILE_SIZE };
