// Lo que se mete en el juego para los combates en pareja (ADR 0038): lo que retiene el evento de un combate, lo que lo convierte en
// uno de dos consolas y lo que contesta por la conexión. Va en memoria nuestra, que se le pide a la consola (ADR 0074).
//
// El evento de un combate de entrenador va por pasos (`EVENT.step`). El 0 lo empieza, el 4 paga o cobra y hace evolucionar, y el 5
// apunta el resultado y copia el equipo. Aquí se para en dos: en el 0 hasta que se decide si es a solas, y en el 4 hasta que los dos juegos saben cómo ha
// acabado. Las esperas tienen límite, `PATIENCE`: si la app deja de contestar, el juego sigue solo.
import type { MemoryPiece } from '@ss-link/core';
import { assemble } from '@ss-link/system-3ds';
import type { ProgramData } from '../programs';
import { type DuoCode, GAIN_ROW, NET_FUNCTIONS, type NetFunction, type RollQuestion } from './functions';

/** Nuestra memoria: en direcciones que el juego no usa, y lejos de la de los amigos del mapa (`0x0F000000`). */
export const OWN = { at: 0x0f10_0000, size: 0x22000 } as const;
const at = (offset: number) => OWN.at + offset;
/** Los datos, lo que había en las funciones que se cambian, la conexión de mentira y la de una pantalla, el código, los datos del evento y los de un Pokémon nuevo, los Poderes O y las dos colas. */
export const PLACES = {
  box: at(0x10),
  originals: at(0x100),
  /** Lo que ha ganado cada uno de los de este jugador, por su sitio en el equipo: la experiencia y seis puntos de esfuerzo de 16 bits. */
  gains: at(0x1a0),
  net: at(0x200),
  screen: at(0x900),
  code: at(0xa00),
  event: at(0x1e00),
  mon: at(0x1f00),
  /** Los Poderes O que mira la cuenta de una captura en el juego del compañero: los del retado. */
  powers: at(0x1f40),
  out: at(0x2000),
  in: at(0x12000),
} as const;
/** Lo que ocupa cada uno en `gains`. */
export const GAIN = { size: 16, evs: 4 } as const;
/** Cada cola: cuánto lleva y, detrás, los paquetes. */
export const QUEUE = { size: 0x10000, head: 16 } as const;

/** En qué está el combate retenido. */
export const PHASE = { idle: 0, held: 1, alone: 2, fight: 3 } as const;
/** Cuántos fotogramas del evento se espera a la app: unos diez segundos. */
export const PATIENCE = 300;

const FIELDS = [
  'asked',
  'reached',
  'id',
  'ready',
  'event',
  'phase',
  'armed',
  'patience',
  'settling',
  'settled',
  'rollCaught',
  'rollSecond',
  'rollHadFirst',
  'rollHadSecond',
  'rollHour',
  'rollPower',
] as const;
/**
 * `asked` y `reached`: el punto en el que este juego espera al otro, y el último al que han llegado los dos. `roll…`: lo que contesta
 * el juego del compañero en la cuenta de una captura (`WildMet`); `rollSecond` es la especie del segundo salvaje, y `rollPower`, la
 * función del juego que mira el Poder O.
 */
export type Field = (typeof FIELDS)[number];
const OFFSETS = Object.fromEntries(FIELDS.map((name, i) => [name, i * 4])) as Record<Field, number>;
export const boxAt = (field: Field): number => PLACES.box + OFFSETS[field];
export const BOX_SIZE = FIELDS.length * 4;

/**
 * El evento de un combate, que es el mismo con un entrenador y con un salvaje de los que salen andando. `script`: quien lo ha abierto,
 * o 0 si nadie. `goesHome`: al perder, él mismo lleva a curarse. `wilds`: el equipo salvaje del que se hace la preparación, y que es
 * suyo; a 0 con un entrenador, y con el salvaje de un guion.
 *
 * Aquí, lo que está igual en los dos programas. Su preparación, el escenario y `wilds`, en los datos de cada uno (`program.battle.event`).
 */
export const EVENT = { script: 0x04, step: 0x18, goesHome: 0x29, canLose: 0x2b, end: 4, over: 8 } as const;
/** La preparación del combate. */
export const SETUP = {
  /** Contra quién (0, salvajes; 1, entrenadores) y la regla (0, individual; 1, doble; 4, una horda). */
  foe: 0x00,
  rule: 0x01,
  /** La hora, el tiempo y el terreno, hasta el escenario. */
  situation: 0x04,
  scene: 0x2c,
  net: 0x44,
  linked: 0x48,
  mode: 0x49,
  seat: 0x4a,
  /** Los equipos de los cuatro puestos: tú, un rival, tu compañero y el otro rival. */
  parties: 0x4c,
  partnerProfile: 0x64,
  trainers: 0x6c,
  marks: 0xa8,
  /** Lo que multiplica el premio al acabar, en coma flotante. */
  prizeTimes: 0xac,
  /**
   * A 1, un combate aéreo: en su equipo solo están los que vuelan, y el evento apunta de qué hueco es cada uno. Al acabar los devuelve
   * por esa lista, así que con el equipo entero duplicaría a uno y perdería a otro.
   */
  sky: 0xb0,
  /** Al principio de la aventura, a 1: la Ball no falla. */
  sure: 0xb2,
  /** El puntero a los Poderes O de la partida. */
  powers: 0xb8,
  /** El dinero que se gana o, negativo, que se pierde, y cómo ha acabado. Detrás, el número del equipo salvaje que se ha capturado, o 6. */
  money: 0x118,
  result: 0x11c,
  recording: 0x120,
} as const;
/** En los Poderes O de la partida, el que está puesto y ayuda a capturar. */
export const POWER_LEVEL = 0x4d;
/**
 * Los datos con los que se crea un Pokémon, como los rellena el juego para los de un entrenador (`0x4289F8`, #454). Uno con todos sus
 * bits a 1 se elige al azar (`0x14F324`). `key`, `owner` y `pid` son de 64 bits; de `owner`, los 32 de arriba dicen cómo elegirlo: 0, es
 * el de abajo; 1, uno con el que no sea variocolor. `tries` es cuántas veces se prueba a que lo sea.
 */
export const NEW_MON = {
  size: 0x38,
  key: 0x00,
  owner: 0x08,
  pid: 0x10,
  species: 0x18,
  form: 0x1a,
  level: 0x1c,
  sex: 0x1e,
  nature: 0x20,
  ability: 0x22,
  tries: 0x23,
  ivs: 0x24,
  friendship: 0x30,
} as const;
/** Lo que mide cada objeto que se crea. */
const SIZES = { mon: 0x10, party: 0x1c, profile: 0x180, recording: 0xc00 };
/** Dos consolas contra dos entrenadores. */
const TWO_CONSOLES = 2;
/** De un combatiente, su número en el combate: de seis en seis, y dentro de cada seis, su sitio en el equipo. */
const FIGHTER_ID = 0x19;
const DOUBLE = 1;

const SOURCE = `
; (evento, datos del juego): lo que hace en cada fotograma un combate de entrenador.
step:
  push {r4, lr}
  ldr r2, =box
  ldr r3, [r2, #event]
  cmp r3, r0
  bne new
  ldr r3, [r2, #phase]
  cmp r3, #HELD
  beq wait_app
  cmp r3, #FIGHT
  beq fighting
  cmp r3, #ALONE
  bne new
  mov r3, #0
  str r3, [r2, #phase]
  str r3, [r2, #event]
  b game
new:
  ldr r3, [r0, #STEP]
  cmp r3, #0
  bne game
  ldr r3, [r2, #armed]
  cmp r3, #0
  beq game
  mov r1, r0
  ldr r12, =hold
  blx r12
  mov r0, #0
  pop {r4, pc}
fighting:
  ldr r3, [r0, #STEP]
  cmp r3, #OVER
  beq over
  cmp r3, #END
  bne game
  ldr r3, [r2, #settled]
  cmp r3, #0
  bne game
  mov r3, #1
  str r3, [r2, #settling]
wait_app:
  ldr r3, [r2, #patience]
  subs r3, r3, #1
  str r3, [r2, #patience]
  movmi r3, #ALONE
  strmi r3, [r2, #phase]
  mov r0, #0
  pop {r4, pc}
over:
  mov r3, #0
  str r3, [r2, #phase]
  str r3, [r2, #event]
game:
  pop {r4, lr}
  ldr r12, =eventStep
  bx r12
; (_, evento): queda retenido.
hold:
  ldr r2, =box
  str r1, [r2, #event]
  mov r3, #HELD
  str r3, [r2, #phase]
  ldr r3, =PATIENCE
  str r3, [r2, #patience]
  mov r3, #0
  str r3, [r2, #settling]
  str r3, [r2, #settled]
  bx lr
; (gestor, datos): el evento de un combate de entrenador, retenido desde que nace.
make:
  push {r4, lr}
  ldr r12, =trainerEvent
  blx r12
  mov r4, r0
  mov r1, r0
  ldr r12, =hold
  blx r12
  mov r0, r4
  pop {r4, pc}
; (evento, gestor, entrenador, otro): vuelve a hacer su preparación, contra los dos, con el sitio, la música y las marcas que tenía.
refill:
  push {r4-r10, lr}
  sub sp, sp, #48
  mov r4, r0
  mov r5, r1
  mov r6, r2
  mov r7, r3
  add r8, r4, #SETUP
  ldr r0, [r8, #SCENE_0]
  str r0, [sp, #16]
  ldr r0, [r8, #SCENE_1]
  str r0, [sp, #20]
  ldr r0, [r8, #SCENE_2]
  str r0, [sp, #24]
  ldr r0, [r8, #SCENE_3]
  str r0, [sp, #28]
  ldr r0, [r8, #SCENE_4]
  str r0, [sp, #32]
  ldr r0, [r8, #SCENE_5]
  str r0, [sp, #36]
  ldr r9, [r8, #MARKS]
  ldr r10, [r8, #PRIZE_TIMES]
  mov r0, r8
  ldr r12, =emptySetup
  blx r12
  mov r0, #8
  ldr r12, =heap
  blx r12
  str r0, [sp, #8]
  mov r0, #DOUBLE
  str r0, [sp, #4]
  add r0, r4, #EVENT_SCENE
  str r0, [sp]
  mov r0, r8
  mov r1, r5
  mov r2, r6
  mov r3, r7
  ldr r12, =againstTwo
  blx r12
  ldr r0, [sp, #16]
  str r0, [r8, #SCENE_0]
  ldr r0, [sp, #20]
  str r0, [r8, #SCENE_1]
  ldr r0, [sp, #24]
  str r0, [r8, #SCENE_2]
  ldr r0, [sp, #28]
  str r0, [r8, #SCENE_3]
  ldr r0, [sp, #32]
  str r0, [r8, #SCENE_4]
  ldr r0, [sp, #36]
  str r0, [r8, #SCENE_5]
  str r9, [r8, #MARKS]
  str r10, [r8, #PRIZE_TIMES]
  add sp, sp, #48
  pop {r4-r10, pc}
; (evento, gestor): su preparación pasa a ser la de un encuentro con salvajes, sin ninguno todavía.
wild:
  push {r4-r6, lr}
  sub sp, sp, #16
  mov r4, r0
  mov r5, r1
  add r0, r4, #SETUP
  ldr r12, =emptySetup
  blx r12
  mov r0, #8
  ldr r12, =heap
  blx r12
  str r0, [sp, #8]
  mov r1, r0
  bl empty_party
  str r0, [r4, #WILDS]
  mov r2, r0
  mov r0, #0
  str r0, [sp]
  str r0, [sp, #4]
  add r0, r4, #SETUP
  mov r1, r5
  add r3, r4, #EVENT_SCENE
  ldr r12, =againstWild
  blx r12
  add sp, sp, #16
  pop {r4-r6, pc}
; (_, montón): un equipo nuevo, sin nadie.
empty_party:
  push {r4, lr}
  mov r4, r1
  mov r0, #PARTY_SIZE
  ldr r12, =reserve
  blx r12
  mov r1, r4
  ldr r12, =newParty
  blx r12
  pop {r4, pc}
; (preparación, puesto): de uno contra dos a dos consolas. Hacen falta el equipo y la ficha del otro, vacíos, y la grabación; y con
; salvajes, el equipo del cuarto puesto, que no lo hay.
convert:
  push {r4-r6, lr}
  mov r4, r0
  mov r5, r1
  mov r0, #8
  ldr r12, =heap
  blx r12
  mov r6, r0
  mov r1, r6
  bl empty_party
  str r0, [r4, #PARTNER_PARTY]
  ldr r0, [r4, #OTHER_PARTY]
  cmp r0, #0
  bne both
  mov r1, r6
  bl empty_party
  str r0, [r4, #OTHER_PARTY]
both:
  mov r1, r6
  mov r0, #PROFILE_SIZE
  ldr r12, =reserve
  blx r12
  mov r1, r6
  ldr r12, =newProfile
  blx r12
  str r0, [r4, #PARTNER_PROFILE]
  ldr r0, [r4, #RECORDING]
  cmp r0, #0
  bne recorded
  mov r1, r6
  mov r0, #RECORDING_SIZE
  ldr r12, =reserveBytes
  blx r12
  str r0, [r4, #RECORDING]
recorded:
  ldr r0, =net
  str r0, [r4, #NET]
  mov r0, #1
  strb r0, [r4, #RULE]
  strb r0, [r4, #LINKED]
  mov r0, #TWO_CONSOLES
  strb r0, [r4, #MODE]
  strb r5, [r4, #SEAT]
  pop {r4-r6, pc}
; (equipo, datos): crea un Pokémon, lo pone detrás del último y lo borra: el equipo se queda una copia.
grow:
  push {r4-r6, lr}
  mov r4, r0
  mov r5, r1
  mov r0, #8
  ldr r12, =heap
  blx r12
  mov r6, r0
  mov r1, r6
  mov r0, #MON_SIZE
  ldr r12, =reserve
  blx r12
  mov r1, r6
  mov r2, r5
  ldr r12, =newMon
  blx r12
  mov r6, r0
  mov r1, r6
  mov r0, r4
  ldr r12, =addMon
  blx r12
  mov r0, r6
  ldr r12, [r0]
  ldr r12, [r12, #8]
  blx r12
  pop {r4-r6, pc}
; En lugar de entregar la experiencia (combate, equipo, tabla), la suma en \`gains\`, y contesta que nadie ha ganado nada. Los dos
; juegos hacen la cuenta entera del combate, cada uno con la experiencia de los suyos: si la dieran, sus Pokémon dejarían de ser
; iguales en los dos, y la cuenta del compañero se pararía en el primer rival caído.
gains:
  push {r4-r7, lr}
  mov r3, #0
gainer:
  ldrb r0, [r1, #PARTY_COUNT]
  cmp r3, r0
  bhs gained
  ldr r4, [r1, r3, lsl #2]
  cmp r4, #0
  beq gained_one
  ldr r0, [r2]
  cmp r0, #0
  beq gained_one
  ldrb r4, [r4, #FIGHTER_ID]
place:
  cmp r4, #TEAM
  subhs r4, r4, #TEAM
  bhs place
  ldr r5, =gainsAt
  add r5, r5, r4, lsl #4
  ldr r6, [r5]
  add r6, r6, r0
  str r6, [r5]
  mov r4, #EVS
gain_ev:
  ldrh r6, [r2, r4]
  ldrh r7, [r5, r4]
  add r7, r7, r6
  strh r7, [r5, r4]
  add r4, r4, #2
  cmp r4, #GAIN_SIZE
  blo gain_ev
gained_one:
  add r2, r2, #GAIN_ROW
  add r3, r3, #1
  b gainer
gained:
  mov r0, #0
  pop {r4-r7, pc}
; ---- La cuenta de una captura, en el juego del compañero: contesta lo del retado
; (Pokédex): cuántas especies tiene.
roll_caught:
  ldr r0, =box
  ldr r0, [r0, #rollCaught]
  bx lr
; (Pokédex, especie): si la tiene.
roll_had:
  ldr r2, =box
  ldr r3, [r2, #rollSecond]
  cmp r1, r3
  ldrne r0, [r2, #rollHadFirst]
  ldreq r0, [r2, #rollHadSecond]
  bx lr
roll_hour:
  ldr r0, =box
  ldr r0, [r0, #rollHour]
  bx lr
; (Poderes O): la función del juego, con los otros.
roll_power:
  ldr r12, =box
  ldr r12, [r12, #rollPower]
  ldr r0, =powers
  bx r12
; ---- La conexión
; (red, datos, tamaño, orden): a los dos, y a quienes diga la máscara de la pila.
send:
  push {r4-r7, lr}
  mov r12, #0xff
  b queue
send_to:
  push {r4-r7, lr}
  ldr r12, [sp, #20]
queue:
  ldr r4, =out
  ldr r5, [r4]
  add r6, r4, r5
  add r6, r6, #16
  str r12, [r6]
  str r3, [r6, #4]
  str r2, [r6, #8]
  mov r0, #0
  str r0, [r6, #12]
  add r6, r6, #16
  mov r7, #0
copy_out:
  cmp r7, r2
  bhs copied_out
  ldrb r0, [r1, r7]
  strb r0, [r6, r7]
  add r7, r7, #1
  b copy_out
copied_out:
  add r2, r2, #19
  bic r2, r2, #3
  add r5, r5, r2
  str r5, [r4]
  mov r0, #1
  pop {r4-r7, pc}
; (red, de quién, dónde, cuánto cabe, orden, su tamaño): el primero de esa orden. La otra, el primero que haya, y dice cuál es.
receive_any:
  push {r4-r9, lr}
  mvn r8, #0
  b scan
receive:
  push {r4-r9, lr}
  ldr r8, [sp, #28]
scan:
  ldr r9, [sp, #32]
  ldr r4, =in
  ldr r5, [r4]
  add r4, r4, #16
  add r5, r4, r5
next:
  cmp r4, r5
  movhs r0, #0
  pophs {r4-r9, pc}
  ldr r6, [r4, #8]
  ldr r0, [r4, #12]
  cmp r0, #0
  bne skip
  cmn r8, #1
  beq found
  ldr r0, [r4, #4]
  cmp r0, r8
  beq found
skip:
  add r6, r6, #19
  bic r6, r6, #3
  add r4, r4, r6
  b next
found:
  mov r0, #1
  str r0, [r4, #12]
  ldr r0, [r4]
  str r0, [r1]
  cmp r9, #0
  strhne r6, [r9]
  cmn r8, #1
  bne take
  ldr r0, [sp, #28]
  ldr r1, [r4, #4]
  strb r1, [r0]
take:
  add r4, r4, #16
  cmp r6, r3
  movhi r6, r3
  mov r7, #0
copy_in:
  cmp r7, r6
  movhs r0, #1
  pophs {r4-r9, pc}
  ldrb r0, [r4, r7]
  strb r0, [r2, r7]
  add r7, r7, #1
  b copy_in
wait:
  ldr r2, =box
  str r1, [r2, #asked]
  bx lr
waited:
  ldr r2, =box
  ldr r0, [r2, #reached]
  cmp r0, r1
  moveq r0, #1
  movne r0, #0
  bx lr
; Hasta que la app no ha cambiado lo que haga falta de DllBattle, no está lista: el juego aún no ha repartido los puestos.
is_ready:
  ldr r0, =box
  ldr r0, [r0, #ready]
  bx lr
my_id:
  ldr r0, =box
  ldr r0, [r0, #id]
  bx lr
zero:
  mov r0, #0
  bx lr
one:
  mov r0, #1
  bx lr
two:
  mov r0, #2
  bx lr
create_screen:
  ldr r1, =screen
  str r1, [r0]
  bx lr`;

const namesFor = ({ battle: { event }, partyCount, partySize }: ProgramData['program']): Record<string, number> => ({
  HELD: PHASE.held,
  ALONE: PHASE.alone,
  FIGHT: PHASE.fight,
  PATIENCE,
  STEP: EVENT.step,
  END: EVENT.end,
  OVER: EVENT.over,
  SETUP: event.setup,
  EVENT_SCENE: event.scene,
  WILDS: event.wilds,
  ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`SCENE_${i}`, SETUP.scene + i * 4])),
  MARKS: SETUP.marks,
  PRIZE_TIMES: SETUP.prizeTimes,
  PARTNER_PARTY: SETUP.parties + 2 * 4,
  OTHER_PARTY: SETUP.parties + 3 * 4,
  PARTNER_PROFILE: SETUP.partnerProfile,
  RECORDING: SETUP.recording,
  NET: SETUP.net,
  RULE: SETUP.rule,
  LINKED: SETUP.linked,
  MODE: SETUP.mode,
  SEAT: SETUP.seat,
  DOUBLE,
  PARTY_COUNT: partyCount,
  TEAM: partySize,
  FIGHTER_ID,
  EVS: GAIN.evs,
  GAIN_SIZE: GAIN.size,
  GAIN_ROW,
  TWO_CONSOLES,
  MON_SIZE: SIZES.mon,
  PARTY_SIZE: SIZES.party,
  PROFILE_SIZE: SIZES.profile,
  RECORDING_SIZE: SIZES.recording,
});

/** Qué hace cada función de la conexión mientras dura el combate. */
const STAND_INS: Record<NetFunction, string> = {
  send: 'send',
  sendTo: 'send_to',
  receive: 'receive',
  receiveAny: 'receive_any',
  wait: 'wait',
  waited: 'waited',
  begin: 'zero',
  ready: 'is_ready',
  count: 'two',
  myId: 'my_id',
  close: 'zero',
  busy: 'zero',
  createScreen: 'create_screen',
  sendScreen: 'one',
  receiveScreen: 'zero',
  broken: 'zero',
  failed: 'zero',
};
const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values, (v) => v >>> 0).buffer);
/** `ldr pc, [pc, #-4]` y la dirección: cabe hasta en las funciones más cortas. */
const JUMP = 0xe51ff004;
export const isJump = (bytes: Uint8Array): boolean => new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === JUMP;

export interface Program {
  /** El código, que tiene que estar siempre ahí, y el salto a `step` desde la clase del evento. */
  pieces: MemoryPiece[];
  hook: MemoryPiece;
  /** Las funciones de la conexión, cambiadas por las nuestras. */
  link: MemoryPiece[];
  make: number;
  refill: number;
  convert: number;
  wild: number;
  /** Lo que contesta a cada pregunta de la cuenta de una captura (`rollLinks`). */
  roll: Record<RollQuestion, number>;
  /** Lo que se pone al principio de la función que entrega la experiencia (`findDeliver`). */
  gains: Uint8Array;
  grow: number;
}

export function buildProgram(code: DuoCode, program: ProgramData['program']): Program {
  const { net, ...functions } = code;
  const names = namesFor(program);
  const { bytes, labels } = assemble(
    SOURCE.replace(/([#=])([A-Z][A-Z_0-9]*)/g, (_, sign, name) => `${sign}${names[name]}`),
    PLACES.code,
    {
      ...OFFSETS,
      ...functions,
      box: PLACES.box,
      gainsAt: PLACES.gains,
      net: PLACES.net,
      screen: PLACES.screen,
      powers: PLACES.powers,
      out: PLACES.out,
      in: PLACES.in,
    },
  );
  if (PLACES.code + bytes.length > PLACES.event) throw new Error('el código de los combates en pareja no cabe');
  return {
    pieces: [
      { address: PLACES.code, bytes },
      { address: PLACES.screen, bytes: words(...Array<number>(16).fill(labels.zero)) },
    ],
    hook: { address: code.stepSlot, bytes: words(labels.step) },
    link: NET_FUNCTIONS.map((name) => ({ address: net[name], bytes: words(JUMP, labels[STAND_INS[name]]) })),
    make: labels.make,
    refill: labels.refill,
    convert: labels.convert,
    wild: labels.wild,
    roll: { caught: labels.roll_caught, had: labels.roll_had, power: labels.roll_power, hour: labels.roll_hour },
    gains: words(JUMP, labels.gains),
    grow: labels.grow,
  };
}
