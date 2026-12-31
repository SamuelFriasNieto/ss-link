// El intercambio de Blanco y Negro (ADR 0082). Un evento nuestro del mapa espera la orden, pone el Pokémon que llega en el
// equipo y usa el evento del juego para los intercambios con un personaje (`fld_trade.c`), con los dos Pokémon ya cambiados.
// Así la escena, la evolución y la partida guardada son las del juego. Las funciones se buscan por su huella en la ROM.
import { MemoryView } from '@ss-link/core';
import { TRADE_ORDER, TRADE_SAVED, TRADED_FRIENDSHIP } from '@ss-link/family-pokemon';
import { assemble, CodeFinder, fingerprint, inRam, type Overlay } from '@ss-link/system-nds';
import { FIXED, SET_MON } from '../duo-battle/functions';

/** `(evento, &paso, datos)`: el evento del juego. Sus pasos: cargar, la escena, dar el Pokémon, evolucionar y soltarlo todo. */
const TRADE_EVENT = 'b5f0 b089 1c14 9003 6820 1c0d 9004 6866 68a7 .... .... 9005 7b61 1c38';
/** Qué función llama el salto que hay en él a tantos bytes del principio. */
const EVENT_CALLS = {
  /** `(juego)`: el mapa en marcha. */
  getFieldmap: 0x12,
  /** `(equipo, hueco)`. */
  getMonAt: 0x1c,
  /** `(juego, mapa, trozo, funciones, datos)`: el evento de una pantalla. */
  screenEvent: 0x9c,
  /** `(evento, otro)`: lo abre dentro. */
  callEvent: 0xa4,
  /** `(equipo, hueco, Pokémon)`. */
  putMon: 0xb4,
  /** `(datos de la partida)`. Y `(Pokédex, Pokémon)`: lo apunta como capturado. */
  getPokedex: 0xba,
  pokedex: 0xce,
  getSeason: 0xda,
  /** `(equipo, Pokémon, 1 por intercambio, el que se da a cambio, estación, &cómo, montón)`: en qué especie evoluciona, o 0. */
  evolves: 0xf0,
} as const;
/** Donde lee qué trozo lleva la pantalla de evolucionar, y sus funciones. */
const EVOLUTION = { overlay: 0x116, functions: 0x118 };
/** `(juego, número, hueco)`: crea ese evento. */
const CREATE_TRADE = 'b5f8 b082 1c05 1c0c 1c16 .... .... 1c07 .... .... 9000 4a0a 1c28';
/** En ella, `(datos de la partida)` y `(juego, 0, función, tamaño)`. */
const CREATE_CALLS = { getParty: 0x10, createEvent: 0x1e } as const;

/** Del código fijo. */
const PRINTS = {
  /** `(Pokémon)`: PS y PP al máximo y sin estado, como hace el juego al recibirlo de otra consola. */
  refresh: 'b570 1c05 21a1 2200 2400 .... .... 1c02 1c28 21a0 .... .... 1c28 219d',
  /** `(Pokémon, 6, ficha, lugar, montón)`: apunta en un huevo de dónde ha llegado. */
  eggMemo: 'b578 b081 1c0d 1c14 1c1e .... .... a906 8809 1c22 1c33 9100',
  /** `(Shaymin, forma)`. */
  landForm: 'b570 1c05 1c0e .... .... 0600 0e04 1c28 1c31 .... .... 1c06 2e01 d102',
  /** `(datos de la partida)`: empieza a guardar. Y el resto, un poco en cada fotograma: al acabar contesta 2, bien, o 3, mal. */
  saveStart: 'b510 1c04 .... .... .... .... 4804 2101 5421',
  saveStep: 'b538 1c05 .... .... 2801 d101 2000 bd38 6828',
  getMon: FIXED.getMon,
  startEvent: FIXED.startEvent,
} as const;

export interface TradeCode extends Record<keyof typeof EVENT_CALLS | keyof typeof CREATE_CALLS | Exclude<keyof typeof PRINTS, 'getMon'>, number> {
  tradeEvent: number;
  setMon: number;
  /** La pantalla de evolucionar. */
  evolution: number;
  evolutionOverlay: number;
}

/** Todas, o null si falta alguna, si hay más de una que podría ser o si no llama a nada donde debe. */
export function findTradeCode(fixed: Overlay, overlay: Overlay): TradeCode | null {
  const [mainView, mapView] = [fixed, overlay].map(({ base, code }) => new MemoryView({ name: 'code', base, size: code.length }, code));
  const [main, map] = [new CodeFinder(mainView), new CodeFinder(mapView)];
  const tradeEvent = map.only(fingerprint(TRADE_EVENT));
  const create = map.only(fingerprint(CREATE_TRADE));
  if (tradeEvent === null || create === null) return null;
  const calls = (from: number, offsets: Record<string, number>) => Object.entries(offsets).map(([name, at]) => [name, map.callAt(from + at)] as const);
  const prints = Object.entries(PRINTS).map(([name, print]) => [name, main.only(fingerprint(print))] as const);
  const found = [...calls(tradeEvent, EVENT_CALLS), ...calls(create, CREATE_CALLS), ...prints];
  const evolution = map.pointerAt(tradeEvent + EVOLUTION.functions);
  const literal = map.literalAt(tradeEvent + EVOLUTION.overlay);
  const evolutionOverlay = literal === null ? null : mapView.u32(literal);
  if (evolution === null || evolutionOverlay === null || found.some(([, at]) => at === null || !inRam(at))) return null;
  const { getMon, ...rest } = Object.fromEntries(found) as Record<keyof TradeCode | 'getMon', number>;
  return { ...rest, tradeEvent, setMon: getMon + SET_MON, evolution, evolutionOverlay };
}

export const MARK = 0x35445254; // TRD5
export const BLOCK_SIZE = 0xa00;
export const [MON_SIZE, PROFILE_SIZE] = [220, 32];
/** Dónde va cada cosa en el bloque. El código, detrás de la marca. */
export const AT = { mark: 0, code: 0x10, box: 0x600, profile: 0x660, received: 0x700, mine: 0x800 };
/** El buzón, en palabras. */
export const BOX = {
  step: 0,
  slot: 1,
  order: 2,
  /** Cuántas vueltas más se espera parado: la app lo repone. A cero, el evento se va solo. */
  left: 3,
  egg: 4,
  /** Es un Shaymin en su forma del cielo. */
  sky: 5,
  /** Cómo han acabado los dos guardados. */
  first: 6,
  last: 7,
  /** El paso del evento del juego. */
  scene: 8,
  /** Cómo evoluciona. */
  how: 9,
  /** Lo que recibe la pantalla de evolucionar: cinco palabras. */
  evolution: 10,
} as const;
export const BOX_WORDS = BOX.evolution + 5;
/** Los pasos. Hasta `hold` no se ha tocado nada. */
export const STEP = { hold: 0, firstSave: 1, scene: 2, evolve: 3, close: 4, lastSave: 5, done: 6, left: 7 } as const;

/** Los datos del evento del juego. En los de la escena, los dos Pokémon; y lo que carga: el que se recibe y la ficha del otro. */
const WORK = { game: 0x00, save: 0x04, party: 0x08, slot: 0x0c, loaded: 0x10, mine: 0x48, size: 0x5c };
const LOADED = { mon: 0x0c, profile: 0x10 };
const SCENE = { load: 0, close: 4 };
const EVENT_GAME = 0x10;
/** De `saveStep`: guardado. */
const SAVED = 2;
const [HEAP, FRIENDSHIP, TRADED_EGG, LINK_TRADE] = [4, 9, 6, 0x7533];

/** `gameData`: en el juego, dónde está el puntero a los datos de la partida. */
const source = (gameData: number) => `
start:                     ; (juego): crea nuestro evento y lo pone en marcha
  push {r4, r5, r6, lr}
  movs r4, r0
  movs r1, #0
  ldr r2, =event
  movs r3, #${WORK.size}
  ldr r5, =createEvent
  blx r5
  movs r1, r0
  movs r0, r4
  ldr r3, =startEvent
  blx r3
  pop {r4, r5, r6, pc}
event_code:                ; (evento, &paso, datos)
  push {r4, r5, r6, r7, lr}
  sub sp, #12
  ldr r4, =box
  movs r5, r0
  movs r6, r2              ; r4 = buzón, r5 = evento, r6 = datos
  ldr r0, [r5, #${EVENT_GAME}]
  ldr r7, [r0, #${gameData}]         ; r7 = datos de la partida
  ldr r0, [r4, #${BOX.step * 4}]
  cmp r0, #${STEP.hold}
  beq hold
  cmp r0, #${STEP.firstSave}
  beq to_first
  cmp r0, #${STEP.scene}
  beq to_scene
  cmp r0, #${STEP.evolve}
  beq to_evolve
  cmp r0, #${STEP.close}
  beq to_close
  b last_save
to_first:
  b first_save
to_scene:
  b scene
to_evolve:
  b evolve
to_close:
  b close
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
  b again
go_away:
  movs r0, #${STEP.left}
finish:
  str r0, [r4, #${BOX.step * 4}]
  movs r0, #1
  b out
swap:                      ; el recibido ocupa el hueco, y se guarda
  ldr r0, [r5, #${EVENT_GAME}]
  str r0, [r6, #${WORK.game}]
  str r7, [r6, #${WORK.save}]
  movs r0, r7
  ldr r3, =getParty
  blx r3
  str r0, [r6, #${WORK.party}]
  ldr r1, [r4, #${BOX.slot * 4}]
  lsls r2, r1, #8
  str r2, [r6, #${WORK.slot}]
  ldr r3, =getMonAt
  blx r3
  ldr r1, =mine
  movs r2, #${MON_SIZE}
  bl copy
  ldr r0, =received
  ldr r3, =refresh
  blx r3
  ldr r0, [r4, #${BOX.egg * 4}]
  cmp r0, #0
  bne swap_egg
  ldr r0, =received
  movs r1, #${FRIENDSHIP}
  movs r2, #${TRADED_FRIENDSHIP}
  ldr r3, =setMon
  blx r3
  b swap_form
swap_egg:
  movs r0, #${HEAP}
  str r0, [sp, #0]
  ldr r0, =received
  movs r1, #${TRADED_EGG}
  ldr r2, =profile
  ldr r3, =${LINK_TRADE}
  ldr r7, =eggMemo
  blx r7
  ldr r7, [r6, #${WORK.save}]
swap_form:
  ldr r0, [r4, #${BOX.sky * 4}]
  cmp r0, #0
  beq swap_put
  ldr r0, =received
  movs r1, #0
  ldr r3, =landForm
  blx r3
swap_put:
  ldr r0, [r6, #${WORK.party}]
  ldr r1, [r4, #${BOX.slot * 4}]
  ldr r2, =received
  ldr r3, =putMon
  blx r3
  movs r0, r7
  ldr r3, =getPokedex
  blx r3
  ldr r1, =received
  ldr r3, =pokedex
  blx r3
  movs r0, r7
  ldr r3, =saveStart
  blx r3
  b next
.pool
first_save:
  movs r0, r7
  ldr r3, =saveStep
  blx r3
  cmp r0, #${SAVED}
  blt again
  movs r1, #${SAVED + TRADE_SAVED}
  subs r0, r1, r0
  str r0, [r4, #${BOX.first * 4}]
  b next
scene:                     ; el evento del juego carga lo suyo, se le cambian los dos Pokémon y la ficha, y abre la escena
  movs r0, #${SCENE.load}
  str r0, [r4, #${BOX.scene * 4}]
  bl game_event
  ldr r7, [r6, #${WORK.loaded}]
  ldr r0, =received
  ldr r1, [r7, #${LOADED.mon}]
  movs r2, #${MON_SIZE}
  bl copy
  ldr r0, =profile
  ldr r1, [r7, #${LOADED.profile}]
  movs r2, #${PROFILE_SIZE}
  bl copy
  bl game_event
  ldr r0, =mine
  str r0, [r6, #${WORK.mine}]
  b next
evolve:                    ; lo que el juego mira al volver de un intercambio por conexión
  movs r0, r7
  ldr r3, =getSeason
  blx r3
  str r0, [sp, #0]
  movs r0, r4
  adds r0, #${BOX.how * 4}
  str r0, [sp, #4]
  movs r0, #${HEAP}
  str r0, [sp, #8]
  ldr r0, [r6, #${WORK.party}]
  ldr r1, [r4, #${BOX.slot * 4}]
  ldr r3, =getMonAt
  blx r3
  movs r1, r0
  ldr r0, [r6, #${WORK.party}]
  movs r2, #1
  ldr r3, =mine
  ldr r7, =evolves
  blx r7
  cmp r0, #0
  beq next
  movs r7, r4
  adds r7, #${BOX.evolution * 4}
  ldr r1, [r4, #${BOX.slot * 4}]
  lsls r1, r1, #16
  orrs r0, r1
  ldr r1, [r4, #${BOX.how * 4}]
  lsls r1, r1, #24
  orrs r0, r1
  str r0, [r7, #8]
  ldr r0, [r6, #${WORK.save}]
  str r0, [r7, #0]
  ldr r0, [r6, #${WORK.party}]
  str r0, [r7, #4]
  movs r0, #1
  str r0, [r7, #12]
  movs r0, #0
  str r0, [r7, #16]
  str r7, [sp, #0]
  ldr r0, [r6, #${WORK.game}]
  ldr r3, =getFieldmap
  blx r3
  movs r1, r0
  ldr r0, [r6, #${WORK.game}]
  ldr r2, =evolutionOverlay
  ldr r3, =evolution
  ldr r7, =screenEvent
  blx r7
  movs r1, r0
  movs r0, r5
  ldr r3, =callEvent
  blx r3
next:
  ldr r0, [r4, #${BOX.step * 4}]
  adds r0, #1
  str r0, [r4, #${BOX.step * 4}]
again:
  movs r0, #0
out:
  add sp, #12
  pop {r4, r5, r6, r7, pc}
close:                     ; el del juego suelta lo que cargó, y se guarda otra vez
  movs r0, #${SCENE.close}
  str r0, [r4, #${BOX.scene * 4}]
  bl game_event
  movs r0, r7
  ldr r3, =saveStart
  blx r3
  b next
last_save:
  movs r0, r7
  ldr r3, =saveStep
  blx r3
  cmp r0, #${SAVED}
  blt again
  movs r1, #${SAVED + TRADE_SAVED}
  subs r0, r1, r0          ; 2, bien; 1, mal
  str r0, [r4, #${BOX.last * 4}]
  movs r0, #${STEP.done}
  b finish
game_event:                ; una vuelta del evento del juego, con nuestros datos
  push {r4, lr}
  movs r0, r5
  movs r1, r4
  adds r1, #${BOX.scene * 4}
  movs r2, r6
  ldr r3, =tradeEvent
  blx r3
  pop {r4, pc}
copy:                      ; (de, a, bytes)
  subs r2, #4
  ldr r3, [r0, r2]
  str r3, [r1, r2]
  cmp r2, #0
  bne copy
  bx lr
.pool
`;

/** El bloque hasta el buzón, y dónde empieza la función que lo pone en marcha. */
export function tradeBlock(code: TradeCode, gameData: number, base: number): { bytes: Uint8Array; start: number } {
  const { evolution, evolutionOverlay, ...functions } = code;
  const symbols: Record<string, number> = { evolution, evolutionOverlay, event: 0 };
  for (const [name, at] of Object.entries(functions)) symbols[name] = at | 1;
  for (const name of ['box', 'profile', 'received', 'mine'] as const) symbols[name] = base + AT[name];
  const text = source(gameData);
  symbols.event = assemble(text, base + AT.code, symbols).labels.event_code | 1;
  const { bytes, labels } = assemble(text, base + AT.code, symbols);
  if (AT.code + bytes.length > AT.box) throw new Error('el código del intercambio no cabe');
  const block = new Uint8Array(AT.box);
  new DataView(block.buffer).setUint32(AT.mark, MARK, true);
  block.set(bytes, AT.code);
  return { bytes: block, start: labels.start };
}
