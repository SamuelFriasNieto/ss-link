// El código que se mete en el juego para los combates en pareja (ADR 0038). Va en la memoria que el juego declara libre,
// junto al de los amigos del mapa. Hace tres cosas:
// - El conector: lo que el juego quiere mandar a otra consola va a una cola, y lo que llega se lo entrega el juego a sí mismo.
// - La espera: un combate de la historia no empieza hasta que se decide si es a solas o en pareja.
// - El cierre: antes de que el juego copie nada a la partida, le pone delante lo que esa partida ya tenía, con los
//   Pokémon que han luchado al día. Así una partida no puede acabar con datos de la otra.
import type { Game } from '../game';
import type { MemoryPiece } from '@ss-link/core';
import { type BattleCode, type BattleFunction, PACKED_WORDS, packCode, packWild, WILD_WORDS, type WildCode } from './functions';
import { assemble } from '@ss-link/system-nds';

/** Lo que ocupa todo, y dónde va cada parte. */
export const BLOCK_SIZE = 0x7000;
/** Detrás de la marca, la huella de lo que va hasta el buzón: cambia sola con el código. Antes de existir, un cero. */
export const STAMP_AT = 4;
const CODE_AT = 0x10;
/** Las direcciones encontradas en esta versión, para cuando el código venga ya puesto en un estado guardado. */
const FOUND_AT = 0x900;
export const BOX_AT = 0xa00;
const SLOTS_AT = 0xac0;
const OUT_AT = 0xb00;
const IN_AT = 0x2b00;
/** Lo que le toca a cada uno: puntos de experiencia y los de esfuerzo, ya sumados (12 bytes cada uno, hasta seis). */
const GAINS_AT = 0x6b00;
/** Los que no han entrado en el combate y ganan algo (ADR 0044): en cada byte, su hueco en la partida más 1. Acaba en 0. */
const JOINS_AT = 0x6b48;
/** Los movimientos para los que no había hueco: cuántos y, en cada palabra, de quién (arriba) y cuál. */
const MISSED_AT = 0x6b80;
export const MAX_MISSED = 12;
/**
 * Capturar en los salvajes en pareja (ADR 0050): las funciones del código de combate a las que llama nuestro código, que
 * escribe `Duel` al cargarse cada combate (cambian de sitio con cada versión); las Balls lanzadas y lo capturado.
 */
const OV_AT = 0x6bc0;
const CATCHES_AT = 0x6c00;
const THROWS_AT = 0x6df0;
export const OV = { targetMenu: 0, randomTarget: 1, freeTail: 2, exit: 3, deleteBall: 4, memoInBattle: 5, act: 6, pickTarget: 7 } as const;
export const CATCH_DATA = { ov: OV_AT, throws: THROWS_AT, catches: CATCHES_AT } as const;
/** Cada Ball lanzada: el objeto, quién (arriba) y, en el bit más alto, si se ha devuelto. Cada capturado: quién, la Ball y él. */
export const MAX_THROWS = 128;
export const MAX_CATCHES = 2;
export const CATCH = { size: 240, thrower: 0, ball: 1, mon: 4, sideShift: 16, returnedShift: 24 } as const;
/** En el combate (`BattleContext`) y en la tarea que captura (`GetterWork`). */
/** `BTLPOCKETLIST_BALLS`, y el alcance con el que el menú de blanco solo deja elegir a un rival (`RANGE_FRONT`). */
const BALLS_PAGE = 2;
const FOES_ONLY = 0x400;
/** Lo que cabe en cada cola, detrás de la palabra que dice cuánto hay. */
export const OUT_ROOM = 0x1ff0;
export const IN_ROOM = 0x3ff0;
const MARK = 0x42445353; // "SSDB"

/** El buzón, en palabras: lo que hablan la app y el código. Si cambia, cambia el código. */
export const BOX = {
  /** 1 durante un combate en pareja: el juego cree que hay conexión. */
  active: 0,
  /** Qué jugador soy en él: 0, el retado; 1, el compañero. */
  side: 1,
  /** 1: retener el próximo combate de entrenador. */
  armed: 2,
  phase: 3,
  /** La tarea del combate retenido o en marcha, y su `BattleSetup`. */
  task: 4,
  setup: 5,
  /** Cómo acabó: lo que dejó el juego en `winFlag`. */
  result: 6,
  /** Dónde están el equipo y la ficha en la partida. */
  party: 7,
  profile: 8,
  /** Sube en cada fotograma: dice que el código sigue vivo. */
  beats: 9,
  /** Una llamada a una función del juego: 1, pedida; 2, en marcha; 0, hecha; 3, no se cumplía la condición. */
  call: 10,
  func: 11,
  args: 12,
  returned: 19,
  ifAddress: 20,
  ifValue: 21,
  /** 2 si el reto no da EXP. 1 cuando ya se ha repartido la experiencia. Desde entonces, el equipo propio está en el primer sitio. */
  settled: 22,
  /** Quién ha subido de nivel: un bit por cada uno de los que cobran, en su orden. */
  levelUps: 23,
  /** 1: retener el próximo encuentro de andar con un salvaje (ADR 0050). */
  armedWild: 24,
  /** Cuántos encuentros de andar han llegado armados: de cada dos, uno se suelta. */
  wildCount: 25,
  /** La Ball que está saliendo, en la lista de las lanzadas más 1; 0 si no cabía en ella. */
  lastThrow: 26,
  /** 1: el compañero lucha desde su propio combate retenido, que lanzó un guion (ADR 0057): al perder, lo lleva su guion. 2: reto sin guion, siempre vuelve al mapa. */
  scripted: 27,
  size: 28,
} as const;
export const MAX_ARGS = 7;
export const CALL = { done: 0, asked: 1, running: 2, refused: 3 } as const;

export const PHASE = {
  idle: 0,
  /** El combate espera. */
  held: 1,
  /** Que siga, como si no hubiéramos estado. */
  alone: 2,
  fight: 3,
  /** Acabado y cerrado. */
  done: 4,
  /** Unos salvajes que esperan: que se suelten enteros, sin combate (la pareja ya está en el suyo, ADR 0050). */
  drop: 5,
} as const;

/** Campos de las estructuras del juego. */
export const TASK = { func: 4, state: 8, env: 12 } as const;
export const ENCOUNTER = { setup: 0x10 } as const;
export const PARTY = { capacity: 0, count: 4, mons: 8, mon: 236, max: 6 } as const;
export const TRAINER_SIZE = 0x34;

/** Tipos de combate (`BATTLE_TYPE_*`). */
export const TYPE = { trainer: 1, doubles: 2, link: 4, multi: 8, tag: 0x10, ai: 0x40, frontier: 0x80 } as const;
/** El combate en pareja: dos conectados contra dos entrenadores. Lo trae el juego, para la Casa de los Entrenadores. */
export const DUO_TYPE = TYPE.trainer | TYPE.doubles | TYPE.link | TYPE.multi | TYPE.frontier;
/**
 * Dos entrenadores con un acompañante de la historia a tu lado (`MultiBattle`): Lance en la guarida Rocket y el rival en
 * la Guarida del Dragón. Se retiene para que el compañero ocupe su sitio. Se compara el tipo entero, sin añadir bits a
 * `NOT_OURS`: la Torre Batalla con acompañante es este mismo tipo con `frontier`, y tiene que seguir fuera.
 */
export const COMPANION_TYPE = TYPE.trainer | TYPE.doubles | TYPE.multi | TYPE.ai;
/** Con cualquier otra cosa (una derrota permitida, la Torre Batalla…), no se retiene. */
const NOT_OURS = ~(TYPE.trainer | TYPE.doubles | TYPE.tag) >>> 0;

/** Los que luchan de cada equipo. */
export const TEAM = 3;
export const GAIN = { size: 12, exp: 0, evs: 4 } as const;
/** Los datos de un Pokémon (`MON_DATA_*`) que son iguales en todos los juegos. Los demás, en los datos de cada programa (`monData`). */
export const MON = { exp: 8, firstEv: 13, firstPpUp: 62, isEgg: 76 } as const;
const NO_ROOM = 0xffff;

/** Lo que el juego no cuenta como ganar (`IsBattleResultWin`): capturar y huir sí lo son. */
const LOST = 2;
const DRAW = 3;
const FLED = 5;
/** Tareas del juego: en este paso, el combate ha acabado y va a copiarse a la partida. */
const STATE_AFTER = 3;
/** Lo que contesta `sendRoom` cuando está todo libre: el juego espera a ver justo este número. */
const ALL_FREE = 264;
/** Por detrás de las tareas del propio juego. */
export const TICK_PRIORITY = 1000;

/** Los números del juego que van escritos en el código: los de su programa. */
export type ProgramData = Pick<Game, 'setup' | 'battleCtx' | 'getter' | 'profile' | 'monData'>;

const word = (field: number) => `#${field * 4}`;

const source = ({ setup, battleCtx, getter, profile, monData }: ProgramData) => `
; ---- Mandar un paquete (tipo, datos, tamaño): a la cola. Devuelve 1, o 0 si no cabe o no hay combate.
send:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r4, r0
  movs r5, r1
  movs r6, r2
  ldr r0, =box
  ldr r0, [r0, ${word(BOX.active)}]
  cmp r0, #0
  beq send_no
  movs r0, r4
  ldr r3, =packetSize
  blx r3
  ldr r1, =0xFFFF
  cmp r0, r1
  beq send_sized          ; este tipo no tiene un tamaño fijo: vale el que dicen
  movs r6, r0
send_sized:
  ldr r7, =out
  ldr r0, [r7]
  adds r1, r0, r6
  adds r1, #8
  ldr r2, =outRoom
  cmp r1, r2
  bhi send_no
  adds r3, r7, r0
  adds r3, #4
  strh r4, [r3]
  strh r6, [r3, #2]
  adds r3, #4
  movs r2, #0
send_copy:
  cmp r2, r6
  bhs send_copied
  ldrb r1, [r5, r2]
  strb r1, [r3, r2]
  adds r2, #1
  b send_copy
send_copied:
  adds r6, #7
  lsrs r6, r6, #2
  lsls r6, r6, #2
  adds r0, r0, r6
  str r0, [r7]
  movs r0, #1
  b send_out
send_no:
  movs r0, #0
send_out:
  add sp, #4
  pop {r4, r5, r6, r7, pc}

.pool
; ---- Quién soy, cuántos hay, si está uno, y si se puede mandar. Sin combate, lo que dice el juego sin conexión.
net_id:
  ldr r1, =box
  ldr r0, [r1, ${word(BOX.active)}]
  cmp r0, #0
  beq net_id_out
  ldr r0, [r1, ${word(BOX.side)}]
net_id_out:
  bx lr
connected_count:
  ldr r1, =box
  ldr r0, [r1, ${word(BOX.active)}]
  lsls r0, r0, #1
  bx lr
is_connected:
  ldr r1, =box
  ldr r1, [r1, ${word(BOX.active)}]
  cmp r1, #0
  beq is_connected_no
  cmp r0, #1
  bhi is_connected_no
  movs r0, #1
  bx lr
is_connected_no:
  movs r0, #0
  bx lr
send_room:
  ldr r0, =allFree
  bx lr

; ---- Una vez por fotograma: entrega lo que ha llegado y hace la llamada pedida.
tick:
  push {r4, r5, r6, r7, lr}
  sub sp, #12
  ldr r5, =box
  ldr r0, [r5, ${word(BOX.beats)}]
  adds r0, #1
  str r0, [r5, ${word(BOX.beats)}]
  ldr r0, [r5, ${word(BOX.active)}]
  cmp r0, #0
  beq tick_call
  ldr r3, =syncUpdate
  blx r3
  movs r5, #0
tick_packet:              ; r5: por dónde va en la cola. Cada paquete: quién, tipo, tamaño, hueco y los datos.
  ldr r4, =in
  ldr r0, [r4]
  cmp r5, r0
  bhs tick_delivered
  adds r6, r4, r5
  adds r6, #4
  movs r7, r6
  adds r7, #8
  ldrh r0, [r6, #2]
  ldr r3, =hasBuffer
  blx r3
  cmp r0, #0
  beq tick_dispatch
  ldrh r0, [r6, #2]
  ldrh r1, [r6]
  ldrh r2, [r6, #4]
  ldr r3, =buffer
  blx r3
  cmp r0, #0
  beq tick_dispatch
  movs r1, #0
  ldrh r2, [r6, #4]
tick_copy:
  cmp r1, r2
  bhs tick_copied
  ldrb r3, [r7, r1]
  strb r3, [r0, r1]
  adds r1, #1
  b tick_copy
tick_copied:
  movs r7, r0
tick_dispatch:
  ldrh r0, [r6]
  ldrh r1, [r6, #2]
  ldrh r2, [r6, #4]
  movs r3, r7
  ldr r4, =dispatch
  blx r4
  ldrh r0, [r6, #4]
  adds r0, #11
  lsrs r0, r0, #2
  lsls r0, r0, #2
  adds r5, r5, r0
  b tick_packet
tick_delivered:
  movs r0, #0
  str r0, [r4]
; El combate ha acabado, y el juego va a mirar si alguien evoluciona: antes, la experiencia.
  ldr r5, =box
  ldr r0, [r5, ${word(BOX.settled)}]
  cmp r0, #0
  bne tick_call
  ldr r0, [r5, ${word(BOX.phase)}]
  cmp r0, #${PHASE.fight}
  bne tick_call
  ldr r0, [r5, ${word(BOX.setup)}]
  ldr r0, [r0, #${setup.result}]
  cmp r0, #0
  beq tick_call
  ldr r3, =settle
  adds r3, #1
  blx r3
tick_call:
  ldr r5, =box
  ldr r0, [r5, ${word(BOX.call)}]
  cmp r0, #${CALL.asked}
  bne tick_out
  ldr r0, [r5, ${word(BOX.ifAddress)}]
  cmp r0, #0
  beq tick_go
  ldr r0, [r0]
  ldr r1, [r5, ${word(BOX.ifValue)}]
  cmp r0, r1
  beq tick_go
  movs r0, #${CALL.refused}
  str r0, [r5, ${word(BOX.call)}]
  b tick_out
tick_go:
  movs r0, #${CALL.running}
  str r0, [r5, ${word(BOX.call)}]
  ldr r0, [r5, ${word(BOX.args + 4)}]
  str r0, [sp]
  ldr r0, [r5, ${word(BOX.args + 5)}]
  str r0, [sp, #4]
  ldr r0, [r5, ${word(BOX.args + 6)}]
  str r0, [sp, #8]
  ldr r0, [r5, ${word(BOX.args)}]
  ldr r1, [r5, ${word(BOX.args + 1)}]
  ldr r2, [r5, ${word(BOX.args + 2)}]
  ldr r3, [r5, ${word(BOX.args + 3)}]
  ldr r4, [r5, ${word(BOX.func)}]
  blx r4
  str r0, [r5, ${word(BOX.returned)}]
  movs r0, #${CALL.done}
  str r0, [r5, ${word(BOX.call)}]
tick_out:
  add sp, #12
  pop {r4, r5, r6, r7, pc}

.pool
; ---- Reparte la experiencia como lo haría el juego, que en este modo de combate no la da. Además pone el equipo propio
; en el primer sitio, que es donde el juego busca quién evoluciona. Detrás de los que lucharon van los que se quedaron
; fuera y también cobran: al cerrar, cada uno vuelve a su hueco, como los demás.
; r4: lo que le toca; r5: contador; r6: el Pokémon; r7: cuál es. Pila: por dónde va, movimiento, valor, quién sube, su bit.
settle:
  push {r4, r5, r6, r7, lr}
  sub sp, #20
  ldr r5, =box
  movs r0, #1
  str r0, [r5, ${word(BOX.settled)}]
  str r0, [sp, #16]
  movs r0, #0
  str r0, [sp, #12]
  ldr r1, [r5, ${word(BOX.setup)}]
  ldr r0, [r5, ${word(BOX.scripted)}]
  cmp r0, #2
  bne settle_duo
; Al volver al punto de retorno ya no hay combate. Se reparte en el equipo restaurado.
  cmp r1, #0
  bne settle_contest
  ldr r6, [r5, ${word(BOX.party)}]
  b settle_joined
settle_contest:
; El reto reparte sobre el equipo intacto, antes del estado 13.
  ldr r6, [r1, #${setup.parties}]
  movs r1, r6
  ldr r0, [r5, ${word(BOX.party)}]
  ldr r3, =copyParty
  blx r3
  b settle_joined
settle_duo:
  ldr r0, [r5, ${word(BOX.side)}]
  lsls r0, r0, #3
  adds r0, r0, r1
  ldr r6, [r0, #${setup.parties}]
  ldr r2, [r1, #${setup.parties}]
  str r2, [r0, #${setup.parties}]
  str r6, [r1, #${setup.parties}]
  ldr r4, =joins
settle_join:
  ldrb r7, [r4]
  cmp r7, #0
  beq settle_joined
  adds r4, #1
  ldr r1, [r6, #${PARTY.count}]
  cmp r1, #${PARTY.max}
  bhs settle_joined
  adds r0, r1, #1
  str r0, [r6, #${PARTY.count}]
  movs r0, #${PARTY.mon}
  muls r1, r0
  adds r1, r1, r6
  adds r1, #${PARTY.mons}
  subs r7, #1
  muls r7, r0
  ldr r0, [r5, ${word(BOX.party)}]
  adds r0, r0, r7
  adds r0, #${PARTY.mons}
  movs r2, #${PARTY.mon / 4}
settle_join_copy:
  ldr r3, [r0]
  str r3, [r1]
  adds r0, #4
  adds r1, #4
  subs r2, #1
  bne settle_join_copy
  b settle_join
settle_joined:
  adds r6, #${PARTY.mons}
  ldr r4, =gains
  movs r7, #0
settle_mon:
  ldr r0, [r4, #${GAIN.exp}]
  cmp r0, #0
  beq settle_next
  movs r5, #0
settle_ev:
  adds r0, r4, #${GAIN.evs}
  ldrb r0, [r0, r5]
  str r0, [sp, #8]
  movs r0, r6
  movs r1, #${MON.firstEv}
  adds r1, r1, r5
  add r2, sp, #8
  ldr r3, =setMon
  blx r3
  adds r5, #1
  cmp r5, #6
  bne settle_ev
  movs r0, r6
  movs r1, #${MON.exp}
  movs r2, #0
  ldr r3, =getMon
  blx r3
  ldr r1, [r4, #${GAIN.exp}]
  adds r0, r0, r1
  str r0, [sp, #8]
  movs r0, r6
  movs r1, #${MON.exp}
  add r2, sp, #8
  ldr r3, =setMon
  blx r3
settle_level:
  movs r0, r6
  ldr r3, =tryLevelUp
  blx r3
  cmp r0, #0
  beq settle_stats
  ldr r0, [sp, #12]
  ldr r1, [sp, #16]
  orrs r0, r1
  str r0, [sp, #12]
  movs r0, #0
  str r0, [sp]
  str r0, [sp, #4]
settle_learn:
  movs r0, r6
  add r1, sp, #0
  add r2, sp, #4
  ldr r3, =learnMove
  blx r3
  cmp r0, #0
  beq settle_level
  ldr r1, =${NO_ROOM}
  cmp r0, r1
  bne settle_learn
  ldr r1, =missed         ; no hay hueco: lo pregunta después la app
  ldr r0, [r1]
  cmp r0, #${MAX_MISSED}
  bhs settle_learn
  adds r2, r0, #1
  str r2, [r1]
  lsls r0, r0, #2
  adds r1, r1, r0
  ldr r2, [sp, #4]
  lsls r3, r7, #16
  orrs r2, r3
  str r2, [r1, #4]
  b settle_learn
settle_stats:             ; al final: calcStats pone de golpe el último nivel, y se saltaría los movimientos de los de en medio
  ldr r0, [sp, #12]
  ldr r1, [sp, #16]
  tst r0, r1
  beq settle_next
  movs r0, r6
  ldr r3, =calcStats
  blx r3
settle_next:
  ldr r0, [sp, #16]
  lsls r0, r0, #1
  str r0, [sp, #16]
  adds r4, #${GAIN.size}
  adds r6, #${PARTY.mon}
  adds r7, #1
  cmp r7, #${PARTY.max}
  bne settle_mon
  ldr r5, =box
  ldr r0, [sp, #12]
  str r0, [r5, ${word(BOX.levelUps)}]
  ldr r1, [r5, ${word(BOX.setup)}]
  ldr r2, [r5, ${word(BOX.scripted)}]
  cmp r2, #2
  bne settle_marks
  cmp r1, #0
  beq settle_done
  ldr r2, [r1, #${setup.result}]
  cmp r2, #1
  beq settle_marks
  movs r0, #0
settle_marks:
  ldr r2, =${setup.levelUps}
  str r0, [r1, r2]
settle_done:
  add sp, #20
  pop {r4, r5, r6, r7, pc}

.pool
; ---- La tarea que deja quieto al compañero en su mapa hasta que empieza el combate. Acaba si se suelta.
wait:
  ldr r1, =box
  ldr r0, [r1, ${word(BOX.phase)}]
  cmp r0, #${PHASE.held}
  beq wait_more
  movs r0, #1
  bx lr
wait_more:
  movs r0, #0
  bx lr

; ---- Lo que el juego ejecuta en vez de su tarea de combate. r4: la tarea; r5: el buzón; r6: el encuentro; r7: el combate.
encounter:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r4, r0
  ldr r5, =box
  ldr r6, [r4, #${TASK.env}]
  ldr r7, [r6, #${ENCOUNTER.setup}]
  ldr r0, [r4, #${TASK.state}]
  cmp r0, #0
  beq enc_start
  cmp r0, #${STATE_AFTER}
  bne enc_game
  ldr r0, [r5, ${word(BOX.task)}]
  cmp r0, r4
  bne enc_game
  movs r0, r7
  ldr r3, =close
  adds r3, #1
  blx r3
; Al retado, si pierde, lo lleva su guion al Centro Pokémon. Al compañero, nosotros: no tiene guion. Salvo al compañero
; retenido ante el mismo miembro de la Liga, que sí lo tiene.
  ldr r0, [r5, ${word(BOX.side)}]
  cmp r0, #0
  beq enc_game
  ldr r0, [r5, ${word(BOX.scripted)}]
  cmp r0, #0
  bne enc_game
  ldr r0, [r7, #${setup.result}]
  cmp r0, #${LOST}
  beq enc_lost
  cmp r0, #${DRAW}
  bne enc_game
enc_lost:
  movs r0, r6
  ldr r3, =freeEncounter
  blx r3
  movs r0, r4
  ldr r1, =blackout
  movs r2, #0
  ldr r3, =jumpTask
  blx r3
  b enc_wait
enc_start:
  ldr r0, [r5, ${word(BOX.task)}]
  cmp r0, r4
  beq enc_known
  ldr r0, [r5, ${word(BOX.armed)}]
  cmp r0, #0
  beq enc_game
  ldr r0, [r7]
  cmp r0, #${COMPANION_TYPE}
  beq enc_hold
  ldr r1, =notOurs
  tst r0, r1
  bne enc_game
  movs r1, #${TYPE.trainer}
  tst r0, r1
  beq enc_game
enc_hold:
  str r4, [r5, ${word(BOX.task)}]
  str r7, [r5, ${word(BOX.setup)}]
  movs r0, #${PHASE.held}
  str r0, [r5, ${word(BOX.phase)}]
enc_wait:
  movs r0, #0
  b enc_out
enc_known:
  ldr r0, [r5, ${word(BOX.phase)}]
  cmp r0, #${PHASE.held}
  beq enc_wait
  cmp r0, #${PHASE.alone}
  bne enc_game
  movs r0, #0
  str r0, [r5, ${word(BOX.task)}]
  str r0, [r5, ${word(BOX.phase)}]
enc_game:
  movs r0, r4
  ldr r3, =encounterTask
  blx r3
enc_out:
  add sp, #4
  pop {r4, r5, r6, r7, pc}

; ---- El combate (r0) ha acabado, y el juego va a copiar a la partida el equipo y la ficha del primer jugador: antes, se le
; pone delante lo que esa partida ya tenía, con los que han luchado al día. r5: el buzón; r7: el combate.
close:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r7, r0
  ldr r5, =box
; Contra salvajes, el modo por conexión da por perdido abandonar. Pero con MULTI solo se pierde si no queda nadie en pie
; en nuestro lado: si queda alguien, alguien ha huido.
  ldr r0, [r7, #${setup.result}]
  cmp r0, #${LOST}
  bne close_result
  ldr r0, [r7, #${setup.type}]
  movs r1, #${TYPE.trainer}
  tst r0, r1
  bne close_result
  movs r6, #0
close_side:
  adds r0, r7, r6
  ldr r4, [r0, #${setup.parties}]
  ldr r0, [r4, #${PARTY.count}]
  cmp r0, #${PARTY.max}
  bhi close_next_side
  str r0, [sp]
  adds r4, #${PARTY.mons}
close_mon:
  ldr r0, [sp]
  cmp r0, #0
  beq close_next_side
  subs r0, #1
  str r0, [sp]
  movs r0, r4
  movs r1, #${monData.hp}
  movs r2, #0
  ldr r3, =getMon
  blx r3
  adds r4, #${PARTY.mon}
  cmp r0, #0
  beq close_mon
  movs r0, #${FLED}
  str r0, [r7, #${setup.result}]
  b close_result
close_next_side:
  adds r6, #8
  cmp r6, #16
  blo close_side
close_result:
; El retado, contra salvajes: lo que ha capturado el juego (la última captura, con su mote) está en su equipo del combate y
; no en la partida. Pasa a la lista de capturados, como los demás, para meterlo en la partida con el mapa libre.
  ldr r0, [r5, ${word(BOX.side)}]
  cmp r0, #0
  bne close_kept
  ldr r0, [r7, #${setup.type}]
  movs r1, #${TYPE.trainer}
  tst r0, r1
  bne close_kept
  ldr r4, [r7, #${setup.parties}]
  ldr r6, [r4, #${PARTY.count}]
  cmp r6, #${PARTY.max}
  bhi close_kept
close_new:
  cmp r6, #0
  beq close_kept
  subs r6, #1
  movs r0, #${PARTY.mon}
  muls r0, r6
  adds r0, r0, r4
  adds r0, #${PARTY.mons}
  str r0, [sp]
  ldr r1, [r0]
  ldr r2, [r5, ${word(BOX.party)}]
  ldr r3, [r2, #${PARTY.count}]
close_search:
  cmp r3, #0
  beq close_add
  subs r3, #1
  movs r0, #${PARTY.mon}
  muls r0, r3
  adds r0, r0, r2
  ldr r0, [r0, #${PARTY.mons}]
  cmp r0, r1
  bne close_search
  b close_new
close_add:
  ldr r1, =catches
  ldr r0, [r1]
  cmp r0, #${MAX_CATCHES}
  bhs close_kept
  adds r2, r0, #1
  str r2, [r1]
  movs r2, #${CATCH.size}
  muls r0, r2
  adds r0, r0, r1
  adds r0, #4
  movs r2, #0
  str r2, [r0]
  adds r0, #${CATCH.mon}
  ldr r1, [sp]
  movs r2, #${PARTY.mon / 4}
close_add_copy:
  ldr r3, [r1]
  str r3, [r0]
  adds r0, #4
  adds r1, #4
  subs r2, #1
  bne close_add_copy
  b close_new
close_kept:
  ldr r0, [r7, #${setup.result}]
  str r0, [r5, ${word(BOX.result)}]
; En un reto se devuelve el equipo anterior sin mezclar PS, PP ni objetos del combate.
  ldr r0, [r5, ${word(BOX.scripted)}]
  cmp r0, #2
  bne close_duo
; El récord y el resultado ya están guardados. La tarea de historia solo
; vuelve al mapa por sí sola si IsBattleResultWin da verdadero.
  movs r0, #1
  str r0, [r7, #${setup.result}]
  ldr r0, [r5, ${word(BOX.settled)}]
  cmp r0, #1
  bne close_restore
  ldr r0, [r7, #${setup.parties}]
  ldr r1, [r5, ${word(BOX.party)}]
  ldr r3, =copyParty
  blx r3
  b close_restore
close_duo:
  ldr r0, [r5, ${word(BOX.settled)}]
  cmp r0, #0
  bne close_first           ; al repartir, el equipo propio ha pasado al primer sitio
  ldr r0, [r5, ${word(BOX.side)}]
  lsls r0, r0, #3
  b close_merge
close_first:
  movs r0, #0
close_merge:
  adds r0, r0, r7
  ldr r0, [r0, #${setup.parties}]
  ldr r1, [r5, ${word(BOX.party)}]
  ldr r3, =merge
  adds r3, #1
  blx r3
; Si se gana sin nadie en pie, el primero que no sea un huevo se queda con 1 PS: no hay quien lo lleve al Centro Pokémon.
; Tiene que ser aquí: HG/SS se cuelga al volver al mapa si no encuentra a nadie en pie que siga al jugador.
; r4: el Pokémon; r6: los que quedan por mirar. Pila: el primero que no es un huevo.
  ldr r0, [r7, #${setup.result}]
  cmp r0, #${LOST}
  beq close_restore
  cmp r0, #${DRAW}
  beq close_restore
  ldr r4, [r5, ${word(BOX.party)}]
  ldr r6, [r4, #${PARTY.count}]
  cmp r6, #${PARTY.max}
  bhi close_restore
  adds r4, #${PARTY.mons}
  movs r0, #0
  str r0, [sp]
close_up:
  cmp r6, #0
  beq close_up_first
  subs r6, #1
  movs r0, r4
  movs r1, #${MON.isEgg}
  movs r2, #0
  ldr r3, =getMon
  blx r3
  cmp r0, #0
  bne close_up_next
  movs r0, r4
  movs r1, #${monData.hp}
  movs r2, #0
  ldr r3, =getMon
  blx r3
  cmp r0, #0
  bne close_restore
  ldr r0, [sp]
  cmp r0, #0
  bne close_up_next
  str r4, [sp]
close_up_next:
  adds r4, #${PARTY.mon}
  b close_up
close_up_first:
  ldr r0, [sp]
  cmp r0, #0
  beq close_restore
  movs r1, #1
  str r1, [sp]
  movs r1, #${monData.hp}
  add r2, sp, #0
  ldr r3, =setMon
  blx r3
close_restore:
  ldr r0, [r5, ${word(BOX.party)}]
  ldr r1, [r7, #${setup.parties}]
  ldr r3, =copyParty
  blx r3
  movs r0, r7
  adds r0, #${setup.profiles}
  ldr r1, [r0]
  ldr r0, [r5, ${word(BOX.profile)}]
  movs r2, #${profile.size / 4}
close_profile:
  ldr r3, [r0]
  str r3, [r1]
  adds r0, #4
  adds r1, #4
  subs r2, #1
  bne close_profile
  movs r0, #0
  str r0, [r5, ${word(BOX.task)}]
  movs r0, #${PHASE.done}
  str r0, [r5, ${word(BOX.phase)}]
  add sp, #4
  pop {r4, r5, r6, r7, pc}

.pool
; ---- Lo que el juego ejecuta en vez de su tarea de salvaje, en los encuentros de andar (ADR 0050). Su paso va en el
; entorno. r4: la tarea; r5: el buzón; r6: el encuentro; r7: el combate.
wild:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r4, r0
  ldr r5, =box
  ldr r6, [r4, #${TASK.env}]
  ldr r7, [r6, #${ENCOUNTER.setup}]
  ldr r0, [r6]
  cmp r0, #0
  beq wild_start
  cmp r0, #${STATE_AFTER}
  bne wild_game
  ldr r0, [r5, ${word(BOX.task)}]
  cmp r0, r4
  bne wild_game
  movs r0, r7
  ldr r3, =close
  adds r3, #1
  blx r3
  b wild_game
wild_start:
  ldr r0, [r5, ${word(BOX.task)}]
  cmp r0, r4
  beq wild_known
  ldr r0, [r5, ${word(BOX.armedWild)}]
  cmp r0, #0
  beq wild_game
  ldr r0, [r7]
  cmp r0, #0
  bne wild_game           ; un errante, o algo que no es un salvaje corriente
  ldr r0, [r5, ${word(BOX.wildCount)}]
  adds r0, #1
  str r0, [r5, ${word(BOX.wildCount)}]
  lsrs r0, r0, #1
  bhs wild_hold           ; el primero, el tercero…: se retienen
  movs r0, r6             ; el segundo, el cuarto…: se sueltan enteros, como si no hubiera salido nada
  ldr r3, =freeEncounter
  blx r3
  movs r0, #1
  b wild_out
wild_drop_held:
  movs r0, #0
  str r0, [r5, ${word(BOX.task)}]
  str r0, [r5, ${word(BOX.phase)}]
  movs r0, r6
  ldr r3, =freeEncounter
  blx r3
  movs r0, #1
  b wild_out
wild_hold:
  str r4, [r5, ${word(BOX.task)}]
  str r7, [r5, ${word(BOX.setup)}]
  movs r0, #${PHASE.held}
  str r0, [r5, ${word(BOX.phase)}]
wild_wait:
  movs r0, #0
  b wild_out
wild_known:
  ldr r0, [r5, ${word(BOX.phase)}]
  cmp r0, #${PHASE.held}
  beq wild_wait
  cmp r0, #${PHASE.drop}
  beq wild_drop_held
  cmp r0, #${PHASE.alone}
  bne wild_game
  movs r0, #0
  str r0, [r5, ${word(BOX.task)}]
  str r0, [r5, ${word(BOX.phase)}]
wild_game:
  movs r0, r4
  ldr r3, =wildTask
  blx r3
wild_out:
  add sp, #4
  pop {r4, r5, r6, r7, pc}

.pool
; ---- Capturar (ADR 0050). Se llega con bl desde el código de combate, sin sitio propio en la pila.
; Lo elegido en la mochila (r2), de quién (r4), su paso (r5, que es ctx + quién), el combate (r7).
catch_target:
  push {r4, r6, r7, lr}
  subs r6, r5, r4
  lsrs r0, r2, #16
  lsls r0, r0, #24
  lsrs r0, r0, #24
  cmp r0, #${BALLS_PAGE}
  bne catch_target_act
  lsls r2, r4, #4
  adds r2, r2, r6
  ldr r0, =actionTarget
  adds r2, r2, r0
  ldr r0, =hpOne
  ldr r1, [r6, r0]
  ldr r0, =hpThree
  ldr r3, [r6, r0]
  cmp r1, #0
  beq catch_target_three
  cmp r3, #0
  beq catch_target_one
  movs r0, r7
  movs r1, r6
  ldr r2, =foesOnly
  movs r3, r4
  ldr r6, =ov
  ldr r6, [r6, #${OV.targetMenu * 4}]
  blx r6
  ldr r0, =ov
  ldr r0, [r0, #${OV.pickTarget * 4}]
  strb r0, [r5]
  b catch_target_out
catch_target_one:
  movs r0, #1
  str r0, [r2]
  b catch_target_act
catch_target_three:
  movs r0, #3
  str r0, [r2]
catch_target_act:
  ldr r0, =ov
  ldr r0, [r0, #${OV.act * 4}]
  strb r0, [r5]
catch_target_out:
  pop {r4, r6, r7, pc}

; El blanco de quien usa un objeto (r0: el combate; r1: ctx; r2: quién). Con una Ball, el elegido, y se apunta.
catch_aim:
  push {r4, r5, r6, lr}
  movs r4, r1
  movs r5, r2
  lsls r6, r5, #4
  adds r6, r6, r4
  ldr r3, =actionItem
  ldr r3, [r6, r3]
  lsrs r3, r3, #16
  lsls r3, r3, #24
  lsrs r3, r3, #24
  cmp r3, #${BALLS_PAGE}
  bne catch_aim_game
  ldr r3, =actionTarget
  ldr r6, [r6, r3]
  cmp r6, #1
  beq catch_aim_ball
  cmp r6, #3
  bne catch_aim_game
catch_aim_ball:
  ldr r1, =throws
  ldr r0, [r1]
  ldr r3, =box
  movs r2, #0
  str r2, [r3, ${word(BOX.lastThrow)}]
  cmp r0, #${MAX_THROWS}
  bhs catch_aim_done
  adds r2, r0, #1
  str r2, [r1]
  str r2, [r3, ${word(BOX.lastThrow)}]
  lsls r0, r0, #2
  adds r0, r0, r1
  lsls r2, r5, #4
  adds r2, r2, r4
  ldr r3, =actionItem
  ldr r3, [r2, r3]
  lsls r3, r3, #16
  lsrs r3, r3, #16
  lsls r2, r5, #${CATCH.sideShift}
  orrs r3, r2
  str r3, [r0, #4]
catch_aim_done:
  movs r0, r6
  pop {r4, r5, r6, pc}
catch_aim_game:
  ldr r3, =ov
  ldr r3, [r3, #${OV.randomTarget * 4}]
  blx r3
  pop {r4, r5, r6, pc}

; El primer paso de la captura (r4: la tarea; r6: ctx; r7: el blanco). Si ya no está, la Ball se devuelve sin lanzarla.
catch_start:
  movs r0, #${battleCtx.battleMon}
  muls r0, r7
  adds r0, r0, r6
  ldr r1, =hp
  ldr r0, [r0, r1]
  cmp r0, #0
  bne catch_start_game
  ldr r1, =throws
  ldr r0, =box
  ldr r0, [r0, ${word(BOX.lastThrow)}]
  cmp r0, #0
  beq catch_start_free     ; no cabía en la lista: no se marca ninguna
  lsls r0, r0, #2
  adds r0, r0, r1
  ldr r2, [r0]
  movs r3, #1
  lsls r3, r3, #${CATCH.returnedShift}
  orrs r2, r3
  str r2, [r0]
catch_start_free:
  ldr r3, =ov
  ldr r3, [r3, #${OV.freeTail * 4}]
  bx r3
catch_start_game:
  ldr r0, [r4, #${getter.captureType}]
  cmp r0, #0
  bx lr

; Capturado (r0: él; r4: la tarea; r7: dónde estaba). Si queda el otro salvaje, o si lo ha capturado el compañero, se guarda
; aquí, deja el campo y el combate sigue o acaba; si no, como el juego, con su ficha de la Pokédex y su mote.
catch_caught:
  movs r6, r0
  ldr r1, [r4, #${getter.ctx}]
  movs r2, #4
  subs r2, r2, r7
  movs r3, #${battleCtx.battleMon}
  muls r2, r3
  adds r2, r2, r1
  ldr r3, =hp
  ldr r2, [r2, r3]
  ldr r3, [r1, #${battleCtx.attacker}]
  cmp r2, #0
  bne catch_caught_keep
  cmp r3, #0
  bne catch_caught_keep
  ldr r0, [r4]
  bx lr
catch_caught_keep:
  sub sp, #16
  str r2, [sp]
  str r3, [sp, #8]
  ldr r0, [r4]
  ldr r1, [r4, #${getter.ctx}]
  movs r2, r6
  ldr r3, =ov
  ldr r3, [r3, #${OV.memoInBattle * 4}]
  blx r3
  ldr r3, [sp, #8]
  ldr r1, =catches
  ldr r0, [r1]
  cmp r0, #${MAX_CATCHES}
  bhs catch_caught_stored
  adds r2, r0, #1
  str r2, [r1]
  movs r2, #${CATCH.size}
  muls r0, r2
  adds r0, r0, r1
  adds r0, #4
  strb r3, [r0, #${CATCH.thrower}]
  ldr r2, [r4, #${getter.ballId}]
  strb r2, [r0, #${CATCH.ball}]
  adds r0, #${CATCH.mon}
  movs r1, r6
  movs r2, #${PARTY.mon / 4}
catch_caught_copy:
  ldr r3, [r1]
  str r3, [r0]
  adds r0, #4
  adds r1, #4
  subs r2, #1
  bne catch_caught_copy
catch_caught_stored:
  ldr r1, [r4, #${getter.ctx}]
  movs r2, #${battleCtx.battleMon}
  movs r0, r7
  muls r0, r2
  adds r0, r0, r1
  ldr r3, =hp
  adds r0, r0, r3
  movs r2, #0
  str r2, [r0]
  str r2, [sp, #4]
  movs r0, r6
  movs r1, #${monData.hp}
  add r2, sp, #4
  ldr r3, =setMon
  blx r3
  ldr r0, [r4, #${getter.ballData}]
  ldr r3, =ov
  ldr r3, [r3, #${OV.deleteBall * 4}]
  blx r3
  ldr r2, [sp]
  add sp, #16
  cmp r2, #0
  beq catch_caught_last
  movs r0, #${getter.goesOn}
  str r0, [r4, #${getter.state}]
  movs r0, #1
  str r0, [r4, #${getter.counter}]
  b catch_caught_out
catch_caught_last:
  movs r0, #${getter.caught}
  str r0, [r4, #${getter.state}]
catch_caught_out:
  ldr r3, =ov
  ldr r3, [r3, #${OV.exit * 4}]
  bx r3

.pool
; Cuántos lleva en la partida (no en el combate), para saber si hay sitio para capturar.
catch_count:
  ldr r0, =box
  ldr r0, [r0, ${word(BOX.party)}]
  ldr r0, [r0, #${PARTY.count}]
  bx lr

.pool
; ---- Pone al día en la partida (r1) a los Pokémon que han luchado (r0), reconocidos por su PID. No añade ni quita.
merge:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r4, r0
  movs r5, r1
  ldr r6, [r4, #${PARTY.count}]
  cmp r6, #${PARTY.max}
  bhi merge_out
merge_next:
  cmp r6, #0
  beq merge_out
  subs r6, #1
  movs r0, #${PARTY.mon}
  muls r0, r6
  adds r0, r0, r4
  adds r0, #${PARTY.mons}
  ldr r7, [r5, #${PARTY.count}]
merge_search:
  cmp r7, #0
  beq merge_next
  subs r7, #1
  movs r1, #${PARTY.mon}
  muls r1, r7
  adds r1, r1, r5
  adds r1, #${PARTY.mons}
  ldr r2, [r0]
  ldr r3, [r1]
  cmp r2, r3
  bne merge_search
  movs r2, #${PARTY.mon / 4}
merge_copy:
  ldr r3, [r0]
  str r3, [r1]
  adds r0, #4
  adds r1, #4
  subs r2, #1
  bne merge_copy
  b merge_next
merge_out:
  add sp, #4
  pop {r4, r5, r6, r7, pc}
`;

/** Las funciones a las que llama el código, en Thumb. */
const CALLED = [
  'packetSize',
  'hasBuffer',
  'buffer',
  'dispatch',
  'syncUpdate',
  'copyParty',
  'freeEncounter',
  'jumpTask',
  'blackout',
  'encounterTask',
  'getMon',
  'setMon',
  'tryLevelUp',
  'calcStats',
  'learnMove',
] as const satisfies BattleFunction[];
/** Las del juego que se sustituyen, y por qué parte del código. */
const REPLACED = [
  ['sendData', 'send'],
  ['sendHuge', 'send'],
  ['sendDataServer', 'send'],
  ['sendHugeServer', 'send'],
  ['netId', 'net_id'],
  ['connectedCount', 'connected_count'],
  ['isConnected', 'is_connected'],
  ['sendRoom', 'send_room'],
] as const satisfies [BattleFunction, string][];

export const REPLACED_FUNCTIONS: ReadonlySet<BattleFunction> = new Set(REPLACED.map(([name]) => name));
export const FOUND = { at: FOUND_AT, words: PACKED_WORDS, wild: FOUND_AT + PACKED_WORDS * 4, wildWords: WILD_WORDS } as const;

export interface Program {
  base: number;
  /** La huella de este código, la que hay en `STAMP_AT`. */
  stamp: number;
  /** Dónde está cada cosa. Las funciones, ya en Thumb. */
  box: number;
  slots: number;
  gains: number;
  joins: number;
  missed: number;
  out: number;
  in: number;
  tick: number;
  settle: number;
  wait: number;
  encounter: number;
  /** Lo que sustituye a la tarea del salvaje en los encuentros de andar, o null si en esta versión no hay salvajes en pareja. */
  wild: number | null;
  /** Capturar (ADR 0050): dónde van las funciones del código de combate, las Balls lanzadas, lo capturado y nuestro código. */
  ov: number;
  throws: number;
  catches: number;
  catchTarget: number;
  catchAim: number;
  catchStart: number;
  catchCaught: number;
  catchCount: number;
  /** El código, y lo que se cambia en el del juego. */
  pieces: MemoryPiece[];
}

const bytesOf = (...halves: number[]) => new Uint8Array(Uint16Array.from(halves).buffer);

/** Salta a `to` (Thumb) desde el principio de una función, gastando solo r3: `ldr r3, [pc, …]; bx r3; dirección`. */
const jump = (address: number, to: number): MemoryPiece => ({
  address,
  bytes: address % 4 === 0 ? bytesOf(0x4b00, 0x4718, to & 0xffff, to >>> 16) : bytesOf(0x4b01, 0x4718, 0x46c0, to & 0xffff, to >>> 16),
});

/** El código para esta versión del juego, con los números de su programa (`data`), colocado en `base` (múltiplo de 4). */
export function buildProgram(code: BattleCode, base: number, data: ProgramData, wild: WildCode | null = null): Program {
  const { battleCtx } = data;
  const thumb = Object.fromEntries(CALLED.map((name) => [name, code.fn[name] | 1]));
  const { bytes, labels } = assemble(source(data), base + CODE_AT, {
    ...thumb,
    box: base + BOX_AT,
    out: base + OUT_AT,
    in: base + IN_AT,
    gains: base + GAINS_AT,
    joins: base + JOINS_AT,
    missed: base + MISSED_AT,
    outRoom: OUT_ROOM,
    allFree: ALL_FREE,
    notOurs: NOT_OURS,
    wildTask: (wild?.fn.wildTask ?? 0) | 1,
    ov: base + OV_AT,
    throws: base + THROWS_AT,
    catches: base + CATCHES_AT,
    hp: battleCtx.hp,
    hpOne: battleCtx.hp + battleCtx.battleMon,
    hpThree: battleCtx.hp + 3 * battleCtx.battleMon,
    actionTarget: battleCtx.actions + 4,
    actionItem: battleCtx.actions + 8,
    foesOnly: FOES_ONLY,
  });
  if (CODE_AT + bytes.length > FOUND_AT || FOUND_AT + (PACKED_WORDS + WILD_WORDS) * 4 > BOX_AT)
    throw new Error(`El código del combate en pareja no cabe en su sitio: ocupa 0x${(CODE_AT + bytes.length).toString(16)}`);
  const whole = new Uint8Array(BOX_AT);
  const dv = new DataView(whole.buffer);
  dv.setUint32(0, MARK, true);
  whole.set(bytes, CODE_AT);
  [...packCode(code), ...packWild(wild)].forEach((v, i) => dv.setUint32(FOUND_AT + i * 4, v, true));
  const stamp = whole.reduce((h, b) => Math.imul(h ^ b, 0x01000193), 0x811c9dc5) >>> 0; // FNV-1a
  dv.setUint32(STAMP_AT, stamp, true);
  const encounter = labels.encounter | 1;
  const wildAt = wild ? labels.wild | 1 : null;
  return {
    base,
    stamp,
    box: base + BOX_AT,
    slots: base + SLOTS_AT,
    gains: base + GAINS_AT,
    joins: base + JOINS_AT,
    missed: base + MISSED_AT,
    out: base + OUT_AT,
    in: base + IN_AT,
    tick: labels.tick | 1,
    settle: labels.settle | 1,
    wait: labels.wait | 1,
    encounter,
    wild: wildAt,
    ov: base + OV_AT,
    throws: base + THROWS_AT,
    catches: base + CATCHES_AT,
    catchTarget: labels.catch_target | 1,
    catchAim: labels.catch_aim | 1,
    catchStart: labels.catch_start | 1,
    catchCaught: labels.catch_caught | 1,
    catchCount: labels.catch_count | 1,
    pieces: [
      { address: base, bytes: whole },
      ...REPLACED.map(([name, label]) => jump(code.fn[name], labels[label] | 1)),
      { address: code.encounterTaskAt, bytes: bytesOf(encounter & 0xffff, encounter >>> 16) },
      ...(wild && wildAt ? [{ address: wild.wildTaskAt, bytes: bytesOf(wildAt & 0xffff, wildAt >>> 16) }] : []),
    ],
  };
}

/** Si lo que hay en la base es nuestro, de esta versión de la app o de otra (dentro de un estado de guardado): de cuál, lo dice `stamp`. */
export const isOurs = (firstWord: number) => firstWord === MARK;
