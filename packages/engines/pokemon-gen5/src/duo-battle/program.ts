// El código que va dentro del juego en un combate en pareja (ADR 0038): retiene los combates de entrenador hasta que se decide,
// lleva la conexión de las dos consolas por la app en vez de por la radio, y apunta la experiencia de los dos en vez de darla. Y lo mismo en un combate entre dos jugadores (ADR 0058).
import { assemble, callTo, type Overlay } from '@ss-link/system-nds';
import type { MemoryPiece } from '@ss-link/core';
import { program as game } from '../game';
import type { DuoCode } from './functions';

export const MARK = 0x4f554435; // "5DUO"
/** Cuánto cabe en cada cola: el mensaje más grande son 1336 bytes. */
export const QUEUE_SIZE = 0x2000;
export const LOG_MAX = 16;
/** Una tabla de lo que gana cada uno del equipo: seis filas de 12 bytes, y delante de quién es. */
export const ROW = 12;
export const TABLE_SIZE = 6 * ROW;
/** El último byte de cada fila, que el juego deja libre: el puesto en el equipo de quien la gana, contando seis por lado. */
export const ROW_SLOT = 11;
const LOG_ENTRY = 4 + TABLE_SIZE;

export const PHASE = { idle: 0, held: 1, alone: 2, fight: 3, over: 4, drop: 5 } as const;
/** Los fotogramas que el juego espera a la app antes de seguir él solo. La app los renueva. */
export const PATIENCE = 120;
/** El paso de un evento de combate en el que el juego mira las evoluciones. */
export const EVOLVE_STEP = 4;
/** El último paso del evento de un salvaje: solo recoge lo suyo y acaba. */
export const WILD_LAST_STEP = 3;
/** El puesto del segundo salvaje. */
const SECOND_FOE = 3;

/** El buzón, en palabras. */
const FIELDS = [
  'beats',
  'armed',
  'phase',
  'patience',
  'event',
  'setup',
  'data',
  /** El combate ha acabado y espera a que se reparta; y ya se ha repartido. */
  'settling',
  'settled',
  /** La llamada pedida: la función, sus ocho datos, y lo que contesta. */
  'func',
  'a0',
  'a1',
  'a2',
  'a3',
  'a4',
  'a5',
  'a6',
  'a7',
  'result',
  /** Los datos del reparto (`exp/`) de cada partida: la parte y el tope. */
  'share0',
  'cap0',
  'share2',
  'cap2',
  /** Cuántas tablas de experiencia hay apuntadas. */
  'logged',
  /** Hasta dónde ha leído la app la cola de salida. Solo la vacía el juego: la app puede mirar a mitad de un mensaje. */
  'read',
  /** Lo mismo que `armed`, para los salvajes; y el evento retenido es de uno. */
  'armedWild',
  'wild',
  /** Quién ha lanzado la última Ball, su puesto en el primer byte y cuál es en los otros, hasta que la app lo lee; y el puesto del capturado. 0, ninguno. */
  'thrower',
  'caught',
  /** El evento es de un reto entre jugadores: cada lado, uno, y quien gana la experiencia es quien ha tirado al caído. */
  'versus',
] as const;
export type Field = (typeof FIELDS)[number];
const word = (name: Field) => FIELDS.indexOf(name) * 4;
/** Dónde está un campo del buzón, contado desde el bloque. */
export const boxAt = (name: Field) => BOX_AT + word(name);
export const MAX_ARGS = 8;

/** El bloque: marca, buzón, lo que el juego toma por la conexión, tablas, colas y código. */
const STAMP_AT = 0x04;
const BOX_AT = 0x08;
const HANDLE_AT = 0x80;
const SLOTS_AT = 0x280;
export const LOG_AT = 0x300;
const OUT_AT = 0x800;
const IN_AT = OUT_AT + 4 + QUEUE_SIZE + 4;
const CODE_AT = 0x4820;
export const BLOCK_SIZE = 0x4e00;
/** En la conexión: el punto al que han llegado las dos consolas, y al que ha llegado esta. */
const SYNC = { reached: 0x44, asked: 0x46 };

/** De la preparación y del módulo del combate, lo que usa el código. */
const PROFILES = 0x34;
const MAIN_PROFILE = 0xc0;
const GAIN_TABLE = 0x1b08;
/** De un combatiente, su puesto (`battle.ts`). */
const FIGHTER_SLOT = 0x19;
/** Cabecera de un paquete en las colas: para quién o de quién, qué orden y cuántos bytes. */
export const HEADER = 8;
export const TO_ALL = 0xff;
export const FIRST_ORDER = 0x100;

const box = (name: Field) => `#${word(name)}`;

const SOURCE = `
; Las dos órdenes de mandar, en lugar de las del juego.
send_to:
  movs r0, r1
  movs r1, r2
  movs r2, r3
  ldr r3, [sp, #0]
  b queue
send:
  movs r0, #${TO_ALL}
queue:
  push {r4, r5, r6, r7, lr}
  ldr r4, =out
  ldr r5, [r4, #0]
  adds r6, r5, r2
  adds r6, #12
  ldr r7, =queueSize
  cmp r6, r7
  bhi full
  adds r6, r4, r5
  adds r6, #4
  strh r0, [r6, #0]
  strh r1, [r6, #2]
  strh r2, [r6, #4]
  adds r6, #${HEADER}
  movs r7, #0
copy:
  cmp r7, r2
  bhs copied
  ldrb r0, [r3, r7]
  strb r0, [r6, r7]
  adds r7, #1
  b copy
copied:
  adds r2, #3
  lsrs r2, r2, #2
  lsls r2, r2, #2
  adds r5, r5, r2
  adds r5, #${HEADER}
  str r5, [r4, #0]
  movs r0, #1
  pop {r4, r5, r6, r7, pc}
full:
  movs r0, #0
  pop {r4, r5, r6, r7, pc}
; En cada vuelta del bucle principal: lo del juego, la llamada pedida y los paquetes que han llegado.
pump:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  ldr r4, =netMain
  blx r4
  movs r4, r0
  ldr r5, =box
  ldr r0, [r5, ${box('beats')}]
  adds r0, r0, #1
  str r0, [r5, ${box('beats')}]
  ldr r1, =out
  ldr r0, [r1, #0]
  ldr r2, [r5, ${box('read')}]
  cmp r0, r2
  bne unread
  movs r0, #0
  str r0, [r1, #0]
  str r0, [r5, ${box('read')}]
unread:
  ldr r6, [r5, ${box('func')}]
  cmp r6, #0
  beq called
  sub sp, #16
  ldr r0, [r5, ${box('a4')}]
  str r0, [sp, #0]
  ldr r0, [r5, ${box('a5')}]
  str r0, [sp, #4]
  ldr r0, [r5, ${box('a6')}]
  str r0, [sp, #8]
  ldr r0, [r5, ${box('a7')}]
  str r0, [sp, #12]
  ldr r0, [r5, ${box('a0')}]
  ldr r1, [r5, ${box('a1')}]
  ldr r2, [r5, ${box('a2')}]
  ldr r3, [r5, ${box('a3')}]
  blx r6
  add sp, #16
  str r0, [r5, ${box('result')}]
  movs r0, #0
  str r0, [r5, ${box('func')}]
called:
  ldr r5, =in
  ldr r6, [r5, #0]
  adds r5, #4
  adds r6, r5, r6
next:
  cmp r5, r6
  bhs end
  ldrh r0, [r5, #2]
  ldr r1, =firstOrder
  subs r0, r0, r1
  lsls r0, r0, #3
  ldr r1, =orders
  adds r7, r1, r0
  ldr r3, [r7, #4]
  cmp r3, #0
  beq in_place
  ldrh r0, [r5, #0]
  movs r1, #0
  ldrh r2, [r5, #4]
  blx r3
  cmp r0, #0
  beq in_place
  movs r1, #0
  ldrh r2, [r5, #4]
  push {r4, r5}
  adds r5, #${HEADER}
fill:
  cmp r1, r2
  bhs filled
  ldrb r3, [r5, r1]
  strb r3, [r0, r1]
  adds r1, #1
  b fill
filled:
  pop {r4, r5}
  movs r2, r0
  b deliver
in_place:
  movs r2, r5
  adds r2, #${HEADER}
deliver:
  sub sp, #8
  ldr r0, =handle
  str r0, [sp, #0]
  ldrh r0, [r5, #0]
  ldrh r1, [r5, #4]
  movs r3, #0
  ldr r7, [r7, #0]
  blx r7
  add sp, #8
  ldrh r0, [r5, #4]
  adds r0, #${HEADER + 3}
  lsrs r0, r0, #2
  lsls r0, r0, #2
  adds r5, r5, r0
  b next
; La cola queda libre cuando se ha entregado entera: la app no escribe encima de lo que se está leyendo.
end:
  ldr r5, =in
  movs r0, #0
  str r0, [r5, #0]
  movs r0, r4
  add sp, #4
  pop {r4, r5, r6, r7, pc}
.pool
; La función de un evento de combate de entrenador, (evento, &paso, datos): 0, sigue; 1, ha acabado.
event:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r4, r0
  movs r5, r1
  movs r6, r2
  ldr r7, =box
  ldr r0, [r7, ${box('phase')}]
  cmp r0, #${PHASE.idle}
  beq begin
  ldr r1, [r7, ${box('event')}]
  cmp r1, r4
  bne let_go
  cmp r0, #${PHASE.fight}
  beq fight
  cmp r0, #${PHASE.held}
  bne release
  ldr r0, [r7, ${box('patience')}]
  cmp r0, #0
  beq release
  subs r0, #1
  str r0, [r7, ${box('patience')}]
  b wait
begin:
  ldr r0, [r7, ${box('armed')}]
  cmp r0, #0
  beq let_go
  ldr r0, [r5]
  cmp r0, #0
  bne let_go
  ldr r0, [r6, #8]
  movs r1, #0
hold:
  str r0, [r7, ${box('setup')}]
  str r1, [r7, ${box('wild')}]
  str r4, [r7, ${box('event')}]
  str r6, [r7, ${box('data')}]
  movs r0, #${PATIENCE}
  str r0, [r7, ${box('patience')}]
  movs r0, #${PHASE.held}
  str r0, [r7, ${box('phase')}]
wait:
  movs r0, #0
  add sp, #4
  pop {r4, r5, r6, r7, pc}
release:
  movs r0, #${PHASE.idle}
  str r0, [r7, ${box('phase')}]
  ldr r1, [r7, ${box('versus')}]
  cmp r1, #0
  beq let_go
; Un reto que se ha quedado sin la app: no hay combate del juego que seguir.
  str r0, [r7, ${box('versus')}]
  ldr r0, [r6, #8]
  ldr r3, =freeSetup
  blx r3
  movs r0, #1
  add sp, #4
  pop {r4, r5, r6, r7, pc}
let_go:
  ldr r3, =eventFunc
  str r3, [r4, #4]
  b go
; Antes de mirar las evoluciones se espera a que la app haya repartido lo ganado.
fight:
  ldr r0, [r5]
  cmp r0, #${EVOLVE_STEP}
  bne go
  ldr r0, [r7, ${box('settled')}]
  cmp r0, #0
  bne go
  movs r0, #1
  str r0, [r7, ${box('settling')}]
  ldr r0, [r7, ${box('patience')}]
  cmp r0, #0
  beq go
  subs r0, #1
  str r0, [r7, ${box('patience')}]
  b wait
go:
  movs r0, r4
  movs r1, r5
  movs r2, r6
  ldr r3, =eventFunc
  blx r3
; Ha acabado el combate en pareja: la escena puede seguir, y traer otro.
  cmp r0, #0
  beq goes_on
  ldr r1, [r7, ${box('event')}]
  cmp r1, r4
  bne goes_on
  ldr r1, [r7, ${box('phase')}]
  cmp r1, #${PHASE.fight}
  bne goes_on
  movs r1, #${PHASE.over}
  str r1, [r7, ${box('phase')}]
goes_on:
  add sp, #4
  pop {r4, r5, r6, r7, pc}
; La función del evento de un salvaje, (evento, &paso, datos). El combate va en otro evento, que abre este.
wild:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  movs r4, r0
  movs r5, r1
  movs r6, r2
  ldr r7, =box
  ldr r0, [r7, ${box('phase')}]
  cmp r0, #${PHASE.idle}
  beq wild_begin
  ldr r1, [r7, ${box('event')}]
  cmp r1, r4
  bne wild_go
  cmp r0, #${PHASE.fight}
  beq wild_fight
  cmp r0, #${PHASE.drop}
  beq wild_drop
  cmp r0, #${PHASE.held}
  bne wild_release
  ldr r0, [r7, ${box('patience')}]
  cmp r0, #0
  beq wild_release
  subs r0, #1
  str r0, [r7, ${box('patience')}]
  b wait
wild_begin:
  ldr r0, [r7, ${box('armedWild')}]
  cmp r0, #0
  beq wild_go
  ldr r0, [r5]
  cmp r0, #0
  bne wild_go
  ldr r0, [r6, #4]
  movs r1, #1
  b hold
; Anulado: sin combate, la preparación la libera este, y solo queda el último paso.
wild_drop:
  ldr r0, [r6, #4]
  ldr r3, =freeSetup
  blx r3
  movs r0, #${WILD_LAST_STEP}
  str r0, [r5]
wild_release:
  movs r0, #${PHASE.idle}
  str r0, [r7, ${box('phase')}]
wild_go:
  ldr r3, =wildFunc
  str r3, [r4, #4]
  movs r0, r4
  movs r1, r5
  movs r2, r6
  blx r3
  add sp, #4
  pop {r4, r5, r6, r7, pc}
; En pareja: el evento que acaba de abrir es el del combate, y pasa a ser el nuestro.
wild_fight:
  ldr r3, =wildFunc
  str r3, [r4, #4]
  movs r0, r4
  movs r1, r5
  movs r2, r6
  blx r3
  ldr r1, [r6, #0]
  ldr r1, [r1, #${game.map.event}]
  cmp r1, r4
  beq not_opened
  str r1, [r7, ${box('event')}]
  ldr r2, =event
  adds r2, #1
  str r2, [r1, #4]
  ldr r2, [r1, #12]
  str r2, [r7, ${box('data')}]
not_opened:
  add sp, #4
  pop {r4, r5, r6, r7, pc}
; Con salvajes, en el juego de quien decide: (combate, puesto, objeto), quién ha lanzado qué Ball.
thrown:
  push {r2}
  lsls r2, r2, #8
  orrs r2, r1
  ldr r3, =box
  str r2, [r3, ${box('thrower')}]
  pop {r2}
  ldr r3, =gameThrown
  bx r3
; En el del compañero no gasta nada: se lo dice quien decide.
unspent:
  bx lr
; (combate, su puesto): a quién se captura.
caught:
  ldr r3, =box
  str r1, [r3, ${box('caught')}]
  ldr r3, =gameCaught
  bx r3
; (combate, puesto propio, 0): de quién es el equipo de enfrente que se guarda. Tiene que ser el del capturado.
foe:
  ldr r3, =box
  ldr r3, [r3, ${box('caught')}]
  cmp r3, #${SECOND_FOE}
  bne first_foe
  movs r0, #${SECOND_FOE}
  bx lr
first_foe:
  ldr r3, =gameFoe
  bx r3
; Contra un entrenador solo: su participante se crea para mover los dos puestos, que es el sexto dato. Lo demás, como venía.
both_seats:
  push {r0, r1}
  movs r0, #2
  str r0, [sp, #12]
  ldr r0, =createFoe
  str r0, [sp, #4]
  pop {r0, pc}
.pool
; En lugar de dar la experiencia de un caído, (combate, caído): apunta lo que gana cada uno de los dos jugadores. En un reto, solo
; quien lo ha tirado: con el puesto 1 va la ficha de ese puesto.
gains:
  push {r4, r5, r6, r7, lr}
  sub sp, #12
  movs r4, r0
  movs r5, r1
  ldr r7, =box
  ldr r0, [r7, ${box('phase')}]
  cmp r0, #${PHASE.fight}
  beq ours
  movs r0, r4
  ldr r3, =giveExp
  blx r3
  add sp, #12
  pop {r4, r5, r6, r7, pc}
ours:
  movs r0, r5
  ldr r3, =idOfMon
  blx r3
  ldr r3, =sideOf
  blx r3
  ldr r1, [r4, #4]
  movs r2, #${MAIN_PROFILE}
  ldr r3, [r1, r2]
  str r3, [sp, #0]
  ldr r1, [r7, ${box('versus')}]
  cmp r1, #0
  beq pair
  movs r6, #1
  subs r6, r6, r0
  beq first
  ldr r3, [r7, ${box('setup')}]
  ldr r3, [r3, #${PROFILES + 4}]
  b other
pair:
  cmp r0, #1
  bne none
  movs r6, #0
first:
  ldr r0, [r7, ${box('share0')}]
  ldr r1, [r7, ${box('cap0')}]
each:
  ldr r2, =expData
  str r0, [r2, #0]
  str r1, [r2, #4]
  ldr r0, [r4, #8]
  movs r1, r6
  ldr r3, =teamOf
  blx r3
  str r0, [sp, #4]
  movs r1, r0
  movs r0, r4
  movs r2, r5
  ldr r3, =gainTable
  adds r3, r4, r3
  ldr r7, =count
  blx r7
  ldr r7, =box
  ldr r0, [r7, ${box('logged')}]
  cmp r0, #${LOG_MAX}
  bhs restore
  adds r1, r0, #1
  str r1, [r7, ${box('logged')}]
  movs r1, #${LOG_ENTRY}
  muls r0, r1
  ldr r1, =log
  adds r1, r1, r0
  str r6, [r1, #0]
  ldr r2, =gainTable
  adds r2, r4, r2
  movs r3, #0
keep:
  ldr r0, [r2, r3]
  adds r1, #4
  str r0, [r1, #0]
  adds r3, #4
  cmp r3, #${TABLE_SIZE}
  blo keep
; Las filas van como el equipo en el campo, que cambia de orden al salir otro: en cada una, el puesto de quien la gana.
  ldr r2, [sp, #4]
  movs r3, #20
whose:
  ldr r0, [r2, r3]
  cmp r0, #0
  beq nobody
  ldrb r0, [r0, #${FIGHTER_SLOT}]
  strb r0, [r1, #${ROW_SLOT - 8}]
nobody:
  subs r1, #${ROW}
  subs r3, #4
  bpl whose
restore:
  cmp r6, #0
  bne both
  ldr r0, [r7, ${box('versus')}]
  cmp r0, #0
  bne both
  movs r6, #2
  ldr r3, [r7, ${box('setup')}]
  ldr r3, [r3, #${PROFILES + 8}]
; El otro jugador: con su ficha, que dice cuáles son intercambiados, y con su reparto y su tope.
other:
  ldr r1, [r4, #4]
  movs r2, #${MAIN_PROFILE}
  cmp r3, #0
  beq known
  str r3, [r1, r2]
known:
  ldr r0, [r7, ${box('share2')}]
  ldr r1, [r7, ${box('cap2')}]
  b each
both:
  ldr r1, [r4, #4]
  movs r2, #${MAIN_PROFILE}
  ldr r3, [sp, #0]
  str r3, [r1, r2]
  ldr r2, =expData
  ldr r0, [r7, ${box('share0')}]
  str r0, [r2, #0]
  ldr r0, [r7, ${box('cap0')}]
  str r0, [r2, #4]
none:
  movs r0, #0
  add sp, #12
  pop {r4, r5, r6, r7, pc}
`;

export interface Program {
  base: number;
  /** Lo que distingue este código del de otra versión de la app, que puede venir en un estado guardado. */
  stamp: number;
  box: Record<Field, number>;
  handle: number;
  /** Sitio para los datos que se pasan por su dirección. */
  slots: number;
  log: number;
  out: number;
  in: number;
  /** Las envolturas del evento de un combate y del de un salvaje, con el bit de Thumb. */
  event: number;
  wild: number;
  /** El bloque sin lo que cambia: la marca y el código. */
  pieces: MemoryPiece[];
  /** Lo que está puesto siempre: la llamada del bucle principal. Y la función de los eventos, solo con el mapa en marcha. */
  loop: MemoryPiece;
  events: MemoryPiece[];
  /** Mientras dura un combate: las funciones de la conexión. */
  link(id: 0 | 1): MemoryPiece[];
  gains: MemoryPiece;
  /** En un reto con experiencia: el combate por conexión la da, y como contra un entrenador. */
  versusExp: MemoryPiece[];
  /** Con salvajes, en el juego de quien decide: lo que apunta quién captura a quién. */
  catches: MemoryPiece[];
  /** Contra un entrenador solo, en el juego de quien decide: mueve los dos puestos de enfrente, y no solo el primero. */
  bothSeats: MemoryPiece[];
  /** Y en el del compañero, que su copia del combate no gaste la Ball: puede no llegar a jugar ese turno. */
  unspent: MemoryPiece;
}

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values.map((v) => v >>> 0)).buffer);
/** Saltar a `to` desde una función en ARM: `ldr r12, [pc]; bx r12`, y la dirección. */
const farJump = (to: number) => words(0xe59fc000, 0xe12fff1c, to);
/** Contestar un número: `mov r0, #n; bx lr`. */
const answer = (n: number) => words(0xe3a00000 | n, 0xe12fff1e);

/** En Thumb, en el sitio de una llamada: `movs r0, #1; nop`. */
const YES = Uint8Array.of(0x01, 0x20, 0xc0, 0x46);

/** En Thumb: `movs r3, #2`. */
const TWO_SEATS = Uint8Array.of(0x02, 0x23);

/** El código para esta versión, colocado en `base` (múltiplo de 16). `expData`: donde lee sus datos el reparto (`exp/`). */
export function buildProgram(code: DuoCode, base: number, expData: number): Program {
  const at = { box: base + BOX_AT, handle: base + HANDLE_AT, log: base + LOG_AT, out: base + OUT_AT, in: base + IN_AT };
  const { bytes, labels } = assemble(SOURCE, base + CODE_AT, {
    ...at,
    expData,
    queueSize: QUEUE_SIZE,
    netMain: code.netCall.to | 1,
    firstOrder: FIRST_ORDER,
    orders: code.orders,
    eventFunc: code.event.func,
    giveExp: code.giveExp.to | 1,
    idOfMon: code.idOfMon | 1,
    sideOf: code.sideOf | 1,
    teamOf: code.teamOf | 1,
    count: code.count | 1,
    gainTable: GAIN_TABLE,
    wildFunc: code.wild.func,
    freeSetup: code.freeSetup | 1,
    gameThrown: code.catches.thrown.to | 1,
    gameCaught: code.catches.caught.to | 1,
    gameFoe: code.catches.foe.to | 1,
    createFoe: code.foeMaker.to | 1,
  });
  if (CODE_AT + bytes.length > BLOCK_SIZE) throw new Error(`El código de los combates en pareja no cabe en su sitio: ocupa ${bytes.length} bytes`);
  const stamp = bytes.reduce((sum, b) => (Math.imul(sum, 31) + b) >>> 0, 0);
  return {
    base,
    stamp,
    box: Object.fromEntries(FIELDS.map((name) => [name, at.box + word(name)])) as Record<Field, number>,
    handle: at.handle,
    slots: base + SLOTS_AT,
    log: at.log,
    out: at.out,
    in: at.in,
    event: labels.event | 1,
    wild: labels.wild | 1,
    pieces: [
      { address: base, bytes: words(MARK, stamp) },
      { address: base + CODE_AT, bytes },
    ],
    loop: { address: code.netCall.at, bytes: callTo(code.netCall.at, labels.pump) },
    events: [
      { address: code.event.at, bytes: words(labels.event | 1) },
      { address: code.wild.at, bytes: words(labels.wild | 1) },
    ],
    link: (id) => [
      { address: code.send, bytes: farJump(labels.send | 1) },
      { address: code.sendTo, bytes: farJump(labels.send_to | 1) },
      { address: code.idOf, bytes: answer(id) },
      { address: code.connected, bytes: answer(2) },
    ],
    gains: { address: code.giveExp.at, bytes: callTo(code.giveExp.at, labels.gains) },
    versusExp: [code.expChecks.allowed, code.expChecks.trainer].map((address) => ({ address, bytes: YES.slice() })),
    catches: (['thrown', 'caught', 'foe'] as const).map((name) => ({ address: code.catches[name].at, bytes: callTo(code.catches[name].at, labels[name]) })),
    bothSeats: [
      { address: code.foeMaker.at, bytes: callTo(code.foeMaker.at, labels.both_seats) },
      { address: code.foeMaker.seats, bytes: TWO_SEATS.slice() },
    ],
    unspent: { address: code.catches.thrown.at, bytes: callTo(code.catches.thrown.at, labels.unspent) },
  };
}

/** Lo que hay en el juego en esos sitios, para devolverlo. */
export function original(piece: MemoryPiece, { base, code }: Overlay): MemoryPiece {
  const from = piece.address - base;
  return { address: piece.address, bytes: code.slice(from, from + piece.bytes.length) };
}

export { LOG_ENTRY, STAMP_AT, SYNC };
