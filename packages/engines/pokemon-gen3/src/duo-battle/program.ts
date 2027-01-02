// El código que mete un combate en pareja (ADR 0038) en Esmeralda. No usa el combate por cable del juego: ahí no hay experiencia, ni
// premio, ni nombres de la historia. El juego del retado lleva el combate entero, como el que se pelea junto a Máximo en Algaria, y el
// del compañero repite en su pantalla lo que aquel ordena.
//
// El juego separa quien calcula el combate de quien lo enseña: a cada combatiente le manda órdenes (`putBuffer`) y espera a que las
// acabe. Esas órdenes son lo que viaja:
// - en el del retado, `emit` las apunta en `OUT`, con lo que hace falta para repetirlas, y a las preguntas del compañero (qué hace,
//   con qué ataca, a quién saca) espera su respuesta (`wait`);
// - en el del compañero, `pump` ocupa el sitio de la cuenta del combate y da las de `IN` en el mismo orden. Su jugador manda sobre el
//   tercer combatiente, y lo que elige se deja en `answer`.
// La experiencia no se reparte durante el combate: se apunta quién ha caído y contra quiénes (`gains`), y cada juego hace al final
// la cuenta de los suyos.
//
// Entre jugadores (ADR 0058) es lo mismo, con el otro enfrente: los combatientes impares son los suyos. Solo ahí el juego cree que el
// combate es por cable, desde el primer fotograma (`launch`), y a lo que le habla al cable se le esconde.
//
// Hay dos clases de cambios. Los de siempre (`always`) están puestos mientras dure la sesión y, con todo a cero, hacen lo del juego.
// Los del combate (`during`) se ponen al empezarlo y se quitan al acabar.
import type { MemoryPiece } from '@ss-link/core';
import { assemble } from '@ss-link/system-nds';
import type { Prints } from '../patch';
import type { GameVersion } from '../versions';

/** En el hueco del final de la ROM, detrás de la experiencia (`exp/code.ts`). */
export const CODE_AT = 0x08f0_3000;
/** Los datos, en la RAM que el juego no usa, antes del buzón de los amigos. */
export const DATA_AT = 0x0203_d000;

/** En palabras, desde `DATA_AT`. Las que dicen «fotogramas» se gastan solas si la app no las renueva: así el juego nunca se queda parado. */
const WORDS = [
  /** Fotogramas que se puede retener el combate de un entrenador antes de que empiece. */
  'armed',
  /** Hay uno retenido: 1, el de un entrenador; 2, el que se pelea junto a Máximo; 3, uno salvaje. */
  'held',
  /** Que siga. */
  'release',
  /** Fotogramas que se puede retener con los equipos hechos y antes de que salga nadie; y si está ahí. */
  'stop',
  'stopped',
  /** El lado de este juego: 0, el retado; 1, el compañero. */
  'side',
  /** El retado apunta sus órdenes. */
  'record',
  /** Solo hay un entrenador enfrente. */
  'single',
  /** La clase de combate (`battleFlags`) como se le enseña a algunas funciones: al empezar, sin el compañero; sin nadie más; por cable. */
  'plain',
  'alone',
  'cable',
  'zero',
  /** Dos huecos que no son de nadie, como los de `slots`. */
  'nobody',
  'nobody1',
  /** La que ve el texto de ahora, y las que puede ver: el del principio y los del rival, los del jugador al salir, y los demás. */
  'shown',
  'shownIntro',
  'shownOurs',
  'shownRest',
  /** Un bit por cada combatiente del otro juego con una pregunta sin contestar. */
  'asking',
  /** Ya se ha apuntado la victoria. */
  'won',
  /** No cabía una orden: ya no se puede seguir. */
  'lost',
  /** Fotogramas que se puede retener el combate ya acabado, con la pantalla en negro; y si está ahí. */
  'keep',
  'kept',
  /** La respuesta del compañero: de qué combatiente es, más uno, y lo que dice. En el suyo sale por `answer` y en el del retado entra por `reply`. */
  'answer',
  'answer1',
  'answer2',
  'reply',
  'reply1',
  'reply2',
  /** Con la pantalla del compañero en negro, antes de preparar su combate: falta saber dónde es. */
  'curtain',
  /** Una función del juego que llamar mientras el combate está retenido, y sus ocho datos. A cero, ya está hecha. */
  'func',
  'arg0',
  'arg1',
  'arg2',
  'arg3',
  'arg4',
  'arg5',
  'arg6',
  'arg7',
  /** Lo mismo que `armed`, para los encuentros con salvajes. */
  'wild',
  /** Fotogramas que se puede retener el combate al capturar a uno, antes de apuntarlo; y si está ahí. */
  'catch',
  'caught',
  /** Por qué punto de su guion sigue después, si no es por el suyo. */
  'after',
  /** La música que suena al caer el último salvaje. */
  'song',
  /** En los textos de una Ball, los dos códigos que dicen quién la lanza y a quién. */
  'thrower',
  'prey',
  /** Entre jugadores, los bits que se suman a la clase de combate cuando ya está todo montado (`VERSUS`). */
  'versus',
  /** En el del compañero o el del otro jugador, un bit por cada combatiente que lleva él. */
  'mine',
  /** La función del juego que da por hecha la orden de quien contesta desde el otro. */
  'done',
  /** Los huecos de los que salen primero, de 16 bits. */
  'places',
  'places1',
] as const;
export type Word = (typeof WORDS)[number];
export const wordAt = (word: Word): number => DATA_AT + WORDS.indexOf(word) * 4;
export const DATA_SIZE = WORDS.length * 4;
export const ANSWER_SIZE = 8;

/** Las órdenes que salen y las que entran: cuántos bytes hay, y en las que entran, por cuál se va. Detrás, las órdenes. */
export const OUT = { at: 0x0203_d100, head: 4, size: 0xf00 };
export const IN = { at: 0x0203_e000, head: 8, size: 0xd00 };
/**
 * En el juego del compañero, lo que dicen los dos entrenadores al perder: en el del retado lo lleva el guion de cada uno. Con unos
 * salvajes, en los dos juegos, los textos de quien lanza una Ball y de lo capturado.
 */
export const SPEECH = { at: 0x0203_ee00, size: 0x100 };
/** Delante de cada una: qué es, de quién, quién ataca, a quién, quién falta, a quién le pasa algo, y su tamaño (16 bits). Van de cuatro en cuatro. */
export const RECORD = { head: 8, kind: 0, battler: 1, attacker: 2, target: 3, absent: 4, effect: 5, size: 6 };
export const KIND = {
  order: 1,
  /** El combate se ha ganado: falta la música. */
  won: 2,
  /** Ha caído un rival (`GAINS`). */
  gains: 3,
  /** Solo para el compañero: llamar a una función del juego, con tres datos. */
  call: 4,
  /** Sumado: en el juego del retado no quedaba ninguna orden sin acabar, y el otro tiene que esperar a lo mismo. */
  alone: 0x80,
  /** Sumado, y solo entre el juego del retado y su app: el juego ya le había ordenado otra cosa al mismo en este fotograma, y vale esta. */
  again: 0x40,
} as const;
/**
 * Lo que se apunta de un rival que ha caído: especie, nivel, qué huecos lucharon contra él, quiénes seguían en pie, si era el último y qué
 * combatiente era. Entre jugadores se apuntan los de los dos lados, y quién luchó contra quién lo lleva la app (`versus.ts`).
 */
export const GAINS = { size: 8, species: 0, level: 2, sent: 3, alive: 4, last: 5, battler: 6 };

/** Lo que nombran esas funciones de la RAM: lo comprueban sus huellas, que lo llevan dentro. */
export const RAM = {
  battleFlags: 0x0202_2fec,
  /** Lo que se ordena a cada combatiente, y lo que contesta: 0x200 bytes por combatiente. */
  orders: 0x0202_3064,
  answers: 0x0202_3864,
  /** De quién se habla, y cuántos son. */
  active: 0x0202_4064,
  count: 0x0202_406c,
  /** Un bit por cada combatiente con una orden sin acabar. */
  busy: 0x0202_4068,
  slots: 0x0202_406e,
  positions: 0x0202_4076,
  /** Por qué combatiente va el turno, y qué hace. */
  turn: 0x0202_4082,
  action: 0x0202_4083,
  battlers: 0x0202_4084,
  attacker: 0x0202_420b,
  target: 0x0202_420c,
  effect: 0x0202_420e,
  absent: 0x0202_4210,
  script: 0x0202_4214,
  outcome: 0x0202_433a,
  sent: 0x0202_43fe,
  party: 0x0202_44ec,
  foes: 0x0202_4744,
  partner: 0x0203_8bce,
  /** Los punteros a lo que dice cada uno al perder. */
  speeches: 0x0203_8bdc,
  /** Lo que hace el combate en cada fotograma, y quién lleva a cada combatiente. */
  routine: 0x0300_5d04,
  leveledUp: 0x0300_5d54,
  controllers: 0x0300_5d60,
  tasks: 0x0300_5e00,
  sprites: 0x0202_0630,
  battlerSprites: 0x0202_41e4,
  /** Hay una animación en marcha, y el puntero a lo que se dibuja de cada combatiente. */
  animating: 0x0202_44b9,
  drawn: 0x0202_44d0,
  /** El puntero a las cajas del PC. */
  storage: 0x0300_5d94,
  /** Los datos de los jugadores por cable: `LINKED`. */
  linked: 0x0202_29e8,
} as const;
export const LINKED = { size: 28, name: 8, gender: 0x13, id: 0x18, version: 0, language: 0x1a };

/** Los bits de la clase de combate. */
export const FLAG = {
  double: 1,
  cable: 2,
  master: 4,
  trainer: 8,
  multi: 0x40,
  twoTrainers: 0x8000,
  partner: 0x40_0000,
} as const;
/**
 * Un combate entre jugadores es, para el juego, uno por cable: nadie desobedece, no hay premio ni Pokédex, y huir es rendirse. Los bits se
 * ponen cuando ya ha empezado, porque lo de antes es hablar con el cable, y lo que queda de eso lo corta `during`.
 */
export const VERSUS = FLAG.cable | FLAG.master;
export const ORDER = { drawTrainer: 7, throwBall: 13, print: 16, ask: 18, lastAsk: 22 };
const TEXT = { intro: 0, sendOut: 1 };
/** En un guion: dar la experiencia, lanzar una Ball y apuntar lo capturado. */
const STEP = { getExp: 0x23, throwBall: 0xef, markCaught: 0xf1 };
/** Las Balls son los objetos del 1 al 12. */
export const LAST_BALL = 12;
const USABLE = 2;
/** Quién y a quién, en un texto del combate: el jugador, su compañero de cable, y el rival de cada lado. */
export const NAME = { escape: 0xfd, player: 0x23, partner: 0x1f, left: 0x06, right: 0x08 };
/** De lo que se dibuja: lo de cada combatiente, que ocupa `each`, y lo de la animación en marcha, con cómo acaba la Ball. */
const DRAWN = { boxes: 4, each: 12, special: 0x40, animation: 8, ball: 8 };
const BALL_ANIMATION = 3;
const TASK = { size: 0x28 };
const SPRITE = { size: 0x44, marks: 0x3e, hidden: 4 };
const MON = { size: 100, hp: 0x56 };
const BATTLER = { size: 0x58, hp: 0x28, level: 0x2a };

const at = (word: Word) => `#${WORDS.indexOf(word) * 4}`;
/** Desde `more`: las últimas no están al alcance de `box`. */
const MORE = WORDS.indexOf('wild');
const past = (word: Word) => `#${(WORDS.indexOf(word) - MORE) * 4}`;

const ALWAYS = `
hold: ; r0: la tarea que empieza el combate de un entrenador
  push {r4, r5, r6, lr}
  movs r4, r0
  ldr r5, =box
  ldr r6, =battleTask
  ldr r0, =battleFlags
  ldr r0, [r0]
  lsls r0, r0, #28
  bpl holdWild
  movs r1, #1
  b holdMaybe
holdWild:
  ldr r2, =more
  ldr r0, [r2, ${past('wild')}]
  cmp r0, #0
  beq holdGo
  ldr r1, [r5, ${at('release')}]
  cmp r1, #0
  bne holdGo
  subs r0, r0, #1
  str r0, [r2, ${past('wild')}]
  movs r1, #3
  str r1, [r5, ${at('held')}]
  pop {r4, r5, r6, pc}
holdPartner: ; la del que se pelea junto a Máximo
  push {r4, r5, r6, lr}
  movs r4, r0
  ldr r5, =box
  ldr r6, =specialTask
  movs r1, #2
holdMaybe:
  ldr r0, [r5, ${at('release')}]
  cmp r0, #0
  bne holdGo
  ldr r0, [r5, ${at('armed')}]
  cmp r0, #0
  beq holdGo
  subs r0, r0, #1
  str r0, [r5, ${at('armed')}]
  str r1, [r5, ${at('held')}]
  pop {r4, r5, r6, pc}
holdGo:
  movs r0, #0
  str r0, [r5, ${at('held')}]
  str r0, [r5, ${at('release')}]
  str r0, [r5, ${at('armed')}]
  ldr r1, =more
  str r0, [r1, ${past('wild')}]
  movs r0, #${TASK.size}
  muls r0, r4
  ldr r1, =tasks
  str r6, [r1, r0]
  movs r0, r4
  bl far
  pop {r4, r5, r6, pc}

gate: ; la pantalla entre hacer los equipos y sacar a los primeros
  push {r4, r5, r6, lr}
  ldr r5, =box
  ldr r0, [r5, ${at('stop')}]
  cmp r0, #0
  beq gateGo
  subs r0, r0, #1
  str r0, [r5, ${at('stop')}]
  movs r0, #1
  str r0, [r5, ${at('stopped')}]
  b serve
gateGo:
  str r0, [r5, ${at('stopped')}]
  ldr r0, =battleFlags
  ldr r0, [r0]
  lsls r0, r0, #25
  ldr r0, =startMulti
  bmi gateSet
  ldr r0, =startBattle
gateSet:
  ldr r6, =setScreen
  bl far
  pop {r4, r5, r6, pc}

settle: ; el combate ha acabado, y lo siguiente es soltar lo suyo y ver quién evoluciona
  push {r4, r5, r6, lr}
  ldr r5, =box
  ldr r0, [r5, ${at('keep')}]
  cmp r0, #0
  beq settleGo
  subs r0, r0, #1
  str r0, [r5, ${at('keep')}]
  movs r0, #1
  str r0, [r5, ${at('kept')}]
  b serve
settleGo:
  str r0, [r5, ${at('kept')}]
  ldr r1, =more
  ldr r2, [r1, ${past('versus')}]
  ldr r1, =battleFlags ; uno por cable no soltaría su memoria
  ldr r0, [r1]
  bics r0, r2
  str r0, [r1]
  ldr r1, =routine
  ldr r0, =freeBattle
  str r0, [r1]
  pop {r4, r5, r6, pc}

grab: ; se ha capturado a uno: falta apuntarlo en la Pokédex, ponerle mote y guardarlo
  push {r4, r5, r6, lr}
  ldr r0, =busy
  ldr r0, [r0]
  cmp r0, #0
  bne grabDone
  ldr r4, =more
  ldr r0, [r4, ${past('catch')}]
  cmp r0, #0
  beq grabGo
  subs r0, r0, #1
  str r0, [r4, ${past('catch')}]
  movs r0, #1
  str r0, [r4, ${past('caught')}]
  b serve
grabGo:
  str r0, [r4, ${past('caught')}]
  ldr r1, [r4, ${past('after')}]
  cmp r1, #0
  beq grabOwn
  str r0, [r4, ${past('after')}]
  ldr r0, =script
  str r1, [r0]
grabDone:
  pop {r4, r5, r6, pc}
grabOwn:
  ldr r6, =markCaught
  bl far
  pop {r4, r5, r6, pc}

serve: ; hace la llamada que haya pedida, y sale
  ldr r5, =served
  ldr r6, [r5, #0]
  cmp r6, #0
  beq serveDone
  sub sp, #16
  ldr r0, [r5, #20]
  str r0, [sp, #0]
  ldr r0, [r5, #24]
  str r0, [sp, #4]
  ldr r0, [r5, #28]
  str r0, [sp, #8]
  ldr r0, [r5, #32]
  str r0, [sp, #12]
  ldr r0, [r5, #4]
  ldr r1, [r5, #8]
  ldr r2, [r5, #12]
  ldr r3, [r5, #16]
  bl far
  add sp, #16
  movs r0, #0
  str r0, [r5, #0]
serveDone:
  pop {r4, r5, r6, pc}

far: ; la GBA no tiene blx: se llama con un bl a esto
  bx r6
.pool
`;

const DURING = `
enter: ; en el mapa del compañero: r0, la entrada; r1, la música
  push {r4, r5, r6, lr}
  movs r4, r0
  movs r5, r1
  ldr r6, =lockControls
  bl away
  ldr r6, =freezeObjects
  bl away
  ldr r6, =stopAvatar
  bl away
  ldr r0, =main
  ldr r1, =endWild
  str r1, [r0, #8]
  movs r0, r4
  movs r1, r5
  ldr r6, =createBattleTask
  bl away
  pop {r4, r5, r6, pc}

curtain: ; en el del compañero, entre la entrada y preparar el combate
  push {r4, r5, r6, lr}
  ldr r0, =curtainWord
  ldr r0, [r0]
  cmp r0, #0
  bne curtainDone
  ldr r0, =initBattle
  ldr r6, =setScreen
  bl away
curtainDone:
  pop {r4, r5, r6, pc}

init: ; quién lleva a cada combatiente
  push {r3, r4, r5, r6, r7, lr}
  ldr r5, =box
  ldr r4, =controllers
  ldr r7, =more
  ldr r7, [r7, ${past('versus')}]
  cmp r7, #0
  bne initVersus
  ldr r0, =asOpponent
  str r0, [r4, #4]
  str r0, [r4, #12]
  ldr r1, =asPlayer
  ldr r2, =asPartner
  ldr r3, =beginIntro
  ldr r0, [r5, ${at('side')}]
  cmp r0, #0
  beq initPut
  ldr r1, =asPartner
  ldr r2, =asPlayer
  ldr r3, =pumpAt
initPut:
  str r1, [r4, #0]
  str r2, [r4, #8]
  movs r4, #4
  movs r2, #0
initAll: ; r2: lo que se cambia en cada puesto; r3: lo que hace el combate; r4: cuántos son
  ldr r0, =routine
  str r3, [r0]
  ldr r1, =positions
  movs r0, #0
initPosition:
  movs r3, r0
  eors r3, r2
  strb r3, [r1, r0]
  adds r0, #1
  cmp r0, r4
  bne initPosition
  ldr r1, =count
  strb r0, [r1]
  ldr r1, =slots ; el orden del equipo sale de ellos
  ldr r2, =placesAt
  movs r0, #0
initSlot:
  ldrh r3, [r2, r0]
  strh r3, [r1, r0]
  adds r0, #2
  cmp r0, #8
  bne initSlot
  movs r5, r4
  ldr r6, =partyOrder
  movs r4, #0
initOrder:
  movs r0, r4
  lsrs r1, r4, #1
  cmp r7, #0
  beq initFlank
  movs r1, #0
initFlank:
  bl away
  adds r4, #1
  cmp r4, r5
  bne initOrder
  pop {r3, r4, r5, r6, r7, pc}
initVersus: ; los pares son del lado 0, y cada jugador ve los suyos abajo
  ldr r1, =asPlayer
  ldr r2, =asRival
  ldr r0, [r5, ${at('side')}]
  cmp r0, #0
  beq initTheirs
  ldr r1, =asRival
  ldr r2, =asPlayer
initTheirs:
  str r1, [r4, #0]
  str r2, [r4, #4]
  str r1, [r4, #8]
  str r2, [r4, #12]
  movs r2, r0
  ldr r3, =launchAt
  ldr r0, =battleFlags
  ldr r0, [r0]
  movs r4, #2
  lsls r0, r0, #31
  beq initAll
  movs r4, #4
  b initAll

launch: ; el primer fotograma de un combate entre jugadores, con todo ya montado
  push {r4, r5, r6, lr}
  ldr r0, =more
  ldr r0, [r0, ${past('versus')}]
  ldr r1, =battleFlags
  ldr r2, [r1]
  orrs r2, r0
  str r2, [r1]
  ldr r6, =beginIntro
  ldr r0, =box
  ldr r0, [r0, ${at('side')}]
  cmp r0, #0
  beq launchGo
  ldr r6, =pumpAt
launchGo:
  ldr r1, =routine
  str r6, [r1]
  bl away
  pop {r4, r5, r6, pc}

emit: ; r0: si es una orden (0) o una respuesta; r1: los datos; r2: cuántos
  push {r4, r5, r6, r7, lr}
  lsls r0, r0, #24
  lsls r6, r2, #16
  lsrs r6, r6, #16
  movs r4, r1
  ldr r3, =active
  ldrb r3, [r3]
  cmp r3, #3 ; el juego dibuja un entrenador en el cuarto puesto de todo combate con compañero, también si es un salvaje
  bne emitAt
  cmp r0, #0
  bne emitAt
  ldrb r1, [r4, #0]
  cmp r1, #${ORDER.drawTrainer}
  bne emitAt
  ldr r1, =battleFlags
  ldr r1, [r1]
  lsls r1, r1, #28
  bpl emitDone
emitAt:
  lsls r3, r3, #9
  ldr r2, =orders
  cmp r0, #0
  beq emitTo
  ldr r2, =answers
emitTo:
  adds r2, r2, r3
  movs r3, #0
emitByte:
  cmp r3, r6
  bhs emitCopied
  ldrb r1, [r4, r3]
  strb r1, [r2, r3]
  adds r3, #1
  b emitByte
emitCopied:
  cmp r0, #0
  bne emitDone
  movs r0, r4
  bl shade
  ldr r7, =box
  ldr r0, [r7, ${at('record')}]
  cmp r0, #0
  beq emitDone
  ldr r0, =outcome
  ldrb r0, [r0]
  cmp r0, #1
  bne emitOrder
  ldr r0, [r7, ${at('won')}]
  cmp r0, #0
  bne emitOrder
  movs r0, #1
  str r0, [r7, ${at('won')}]
  movs r0, #${KIND.won | KIND.alone}
  movs r1, #0
  bl note
emitOrder:
  movs r0, #${KIND.order}
  ldr r1, =busy
  ldr r1, [r1]
  cmp r1, #0
  bne emitKind
  movs r0, #${KIND.order | KIND.alone}
emitKind:
  ldr r2, =active
  ldrb r2, [r2]
  lsrs r1, r2
  lsls r1, r1, #31
  beq emitFirst
  adds r0, #${KIND.again}
emitFirst:
  movs r1, r6
  bl note
  cmp r0, #0
  beq emitDone
  movs r3, #0
emitNote:
  cmp r3, r6
  bhs emitDone
  ldrb r1, [r4, r3]
  strb r1, [r0, r3]
  adds r3, #1
  b emitNote
emitDone:
  pop {r4, r5, r6, r7, pc}

note: ; r0: qué es; r1: cuánto ocupa. Contesta dónde escribirlo, o 0 si no cabe
  push {r4, r5, r6, lr}
  ldr r4, =out
  ldr r5, [r4]
  adds r2, r1, #3
  lsrs r2, r2, #2
  lsls r2, r2, #2
  adds r2, r2, r5
  adds r2, #${RECORD.head}
  ldr r3, =outSize
  cmp r2, r3
  bhi noteFull
  str r2, [r4]
  adds r4, r4, r5
  adds r4, #${OUT.head}
  strb r0, [r4, #${RECORD.kind}]
  ldr r0, =active
  ldrb r0, [r0]
  strb r0, [r4, #${RECORD.battler}]
  ldr r0, =attacker
  ldrb r0, [r0]
  strb r0, [r4, #${RECORD.attacker}]
  ldr r0, =target
  ldrb r0, [r0]
  strb r0, [r4, #${RECORD.target}]
  ldr r0, =absent
  ldrb r0, [r0]
  strb r0, [r4, #${RECORD.absent}]
  ldr r0, =effect
  ldrb r0, [r0]
  strb r0, [r4, #${RECORD.effect}]
  strh r1, [r4, #${RECORD.size}]
  movs r0, r4
  adds r0, #${RECORD.head}
  pop {r4, r5, r6, pc}
noteFull:
  ldr r4, =box
  movs r0, #1
  str r0, [r4, ${at('lost')}]
  movs r0, #0
  pop {r4, r5, r6, pc}

shade: ; r0: una orden. Si es un texto, qué clase de combate ve
  ldrb r1, [r0, #0]
  cmp r1, #${ORDER.print}
  bne shadeDone
  ldrb r1, [r0, #2]
  ldrb r2, [r0, #3]
  lsls r2, r2, #8
  orrs r1, r2
  ldr r3, =box
  ldr r2, [r3, ${at('shownRest')}]
  cmp r1, #${TEXT.sendOut}
  bhi shadePut
  ldr r2, [r3, ${at('shownIntro')}]
  cmp r1, #${TEXT.intro}
  beq shadePut
  ldr r1, =active
  ldrb r1, [r1]
  lsls r1, r1, #31
  bne shadePut
  ldr r2, [r3, ${at('shownOurs')}]
shadePut:
  str r2, [r3, ${at('shown')}]
  ldr r0, [r3, ${at('side')}] ; en los de una Ball, quién la lanza y a quién
  ldr r3, =more
  ldr r2, [r3, ${past('thrower')}]
  cmp r2, #0
  beq shadeDone
  lsls r0, r0, #1
  ldr r1, =attacker
  ldrb r1, [r1]
  cmp r0, r1
  bne shadePartner
  movs r0, #${NAME.player}
  b shadeThrower
shadePartner:
  movs r0, #${NAME.partner}
shadeThrower:
  strb r0, [r2]
  ldr r1, =target
  ldrb r1, [r1]
  movs r0, #${NAME.left}
  cmp r1, #3
  bne shadePrey
  movs r0, #${NAME.right}
shadePrey:
  ldr r2, [r3, ${past('prey')}]
  strb r0, [r2]
shadeDone:
  bx lr
.pool

wait: ; en el del retado, las preguntas al compañero o al otro jugador
  ldr r0, =box
  ldr r2, [r0, ${at('reply')}]
  ldr r1, =active
  ldrb r1, [r1]
  adds r3, r1, #1
  cmp r2, r3
  bne waitMore
  push {r4, r5, r6, lr}
  lsls r1, r1, #9
  ldr r2, =answers
  adds r1, r1, r2
  ldr r2, [r0, ${at('reply1')}]
  str r2, [r1, #0]
  ldr r2, [r0, ${at('reply2')}]
  str r2, [r1, #4]
  movs r2, #0
  str r2, [r0, ${at('reply')}]
  ldr r6, =more
  ldr r6, [r6, ${past('done')}]
  bl away
  pop {r4, r5, r6, pc}
waitMore:
  bx lr

pump: ; en el del compañero, en cada fotograma
  push {r3, r4, r5, r6, r7, lr}
  ldr r7, =box
  ldr r0, [r7, ${at('asking')}] ; los que ya han contestado
  ldr r1, =busy
  ldr r1, [r1]
  bics r0, r1
  beq pumpNext
  ldr r1, [r7, ${at('answer')}]
  cmp r1, #0
  bne pumpNext
  movs r2, #0
pumpWhose:
  adds r2, #1
  lsrs r0, r0, #1
  blo pumpWhose
  subs r1, r2, #1
  movs r3, #1
  lsls r3, r1
  lsls r1, r1, #9
  ldr r0, =answers
  adds r1, r1, r0
  ldr r0, [r1, #0]
  str r0, [r7, ${at('answer1')}]
  ldr r0, [r1, #4]
  str r0, [r7, ${at('answer2')}]
  str r2, [r7, ${at('answer')}]
  ldr r0, [r7, ${at('asking')}]
  bics r0, r3
  str r0, [r7, ${at('asking')}]
pumpNext:
  ldr r5, =in
  ldr r0, [r5, #0]
  cmp r0, #0
  beq pumpDone
  ldr r1, [r5, #4]
  cmp r1, r0
  blo pumpOne
  movs r0, #0
  str r0, [r5, #4]
  str r0, [r5, #0]
pumpDone:
  pop {r3, r4, r5, r6, r7, pc}
pumpOne:
  movs r4, r5
  adds r4, r4, r1
  adds r4, #${IN.head}
  ldr r2, =busy
  ldr r2, [r2]
  ldrb r0, [r4, #${RECORD.kind}]
  cmp r0, #${KIND.alone}
  blo pumpOwn
  cmp r2, #0
  bne pumpDone
  subs r0, #${KIND.alone}
pumpOwn:
  ldrb r3, [r4, #${RECORD.battler}]
  lsrs r2, r3
  lsls r2, r2, #31
  bne pumpDone
  ldrh r6, [r4, #${RECORD.size}] ; y por la siguiente
  adds r2, r6, #3
  lsrs r2, r2, #2
  lsls r2, r2, #2
  adds r2, #${RECORD.head}
  adds r1, r1, r2
  str r1, [r5, #4]
  cmp r0, #${KIND.call}
  beq pumpCall
  cmp r0, #${KIND.order}
  bne pumpNext
  ldr r0, =active
  strb r3, [r0]
  ldrb r1, [r4, #${RECORD.attacker}]
  ldr r0, =attacker
  strb r1, [r0]
  ldrb r1, [r4, #${RECORD.target}]
  ldr r0, =target
  strb r1, [r0]
  ldrb r1, [r4, #${RECORD.absent}]
  ldr r0, =absent
  strb r1, [r0]
  ldrb r1, [r4, #${RECORD.effect}]
  ldr r0, =effect
  strb r1, [r0]
  adds r4, #${RECORD.head}
  lsls r0, r3, #9
  ldr r1, =orders
  adds r0, r0, r1
  movs r2, #0
pumpByte:
  cmp r2, r6
  bhs pumpCopied
  ldrb r1, [r4, r2]
  strb r1, [r0, r2]
  adds r2, #1
  b pumpByte
pumpCopied:
  ldrb r1, [r4, #0]
  subs r1, #${ORDER.ask}
  cmp r1, #${ORDER.lastAsk - ORDER.ask}
  bhi pumpMark
  movs r1, #1
  lsls r1, r3
  ldr r0, =more
  ldr r0, [r0, ${past('mine')}]
  ands r1, r0
  ldr r0, [r7, ${at('asking')}]
  orrs r0, r1
  str r0, [r7, ${at('asking')}]
pumpMark:
  movs r1, #1
  lsls r1, r3
  ldr r2, =busy
  ldr r0, [r2]
  orrs r0, r1
  str r0, [r2]
  movs r0, r4
  bl shade
  b pumpNext
pumpCall:
  ldr r6, [r4, #${RECORD.head}]
  ldr r0, [r4, #${RECORD.head + 4}]
  ldr r1, [r4, #${RECORD.head + 8}]
  ldr r2, [r4, #${RECORD.head + 12}]
  bl away
  ldr r0, =routine ; una de ellas lo cambia
  ldr r1, =pumpAt
  str r1, [r0]
  b pumpNext

away:
  bx r6
.pool

gains: ; en vez de repartir la experiencia
  push {r3, r4, r5, r6, r7, lr}
  ldr r7, =script
  ldr r0, [r7]
  ldrb r0, [r0, #1]
  ldr r6, =scriptBattler
  bl away
  lsls r4, r0, #24
  lsrs r4, r4, #24
  lsls r0, r4, #31
  bne gainsNote
  ldr r0, =more
  ldr r0, [r0, ${past('versus')}]
  cmp r0, #0
  beq gainsDone ; no es un rival
gainsNote:
  movs r0, #${KIND.gains}
  movs r1, #${GAINS.size}
  bl note
  cmp r0, #0
  beq gainsDone
  movs r5, r0
  movs r0, #${BATTLER.size}
  muls r0, r4
  ldr r1, =battlers
  adds r0, r0, r1
  ldrh r1, [r0, #0]
  strh r1, [r5, #${GAINS.species}]
  adds r0, #${BATTLER.level}
  ldrb r1, [r0]
  strb r1, [r5, #${GAINS.level}]
  lsrs r0, r4, #1
  ldr r1, =sent
  ldrb r1, [r1, r0]
  strb r1, [r5, #${GAINS.sent}]
  ldr r0, =lastHp ; quién sigue en pie enfrente
  lsls r1, r4, #31
  bne gainsAlive
  ldr r0, =lastFoeHp
gainsAlive:
  movs r1, #0
  movs r2, #6
gainsMon:
  lsls r1, r1, #1
  ldrh r3, [r0]
  cmp r3, #0
  beq gainsNext
  adds r1, #1
gainsNext:
  subs r0, #${MON.size}
  subs r2, #1
  bne gainsMon
  str r1, [r5, #${GAINS.alive}]
  strb r4, [r5, #${GAINS.battler}]
  ldr r0, =firstFoeHp ; y si no queda ninguno
  movs r1, #0
  movs r2, #6
gainsFoe:
  ldrh r3, [r0]
  orrs r1, r3
  adds r0, #${MON.size}
  subs r2, #1
  bne gainsFoe
  cmp r1, #0
  bne gainsDone
  movs r0, #1
  strb r0, [r5, #${GAINS.last}]
  ldr r0, =more
  ldr r0, [r0, ${past('song')}]
  cmp r0, #0
  beq gainsDone
  ldr r6, =playSong
  bl away
gainsDone:
  ldr r0, [r7]
  adds r0, #2
  str r0, [r7]
  pop {r3, r4, r5, r6, r7, pc}

none: ; r0: un combatiente. Contesta si ya no le queda a quién sacar
  push {r4, r5, r6, r7, lr}
  lsls r0, r0, #24
  lsrs r0, r0, #24
  movs r4, #0
  movs r6, #6
  movs r1, #1 ; cuántos hacen falta
  lsls r3, r0, #31
  bne noneFoe
  ldr r7, =party ; los nuestros: cada uno, su mitad
  ldr r5, =zeroSlots
  lsrs r0, r0, #1
  beq noneHalf
  movs r4, #3
noneHalf:
  adds r6, r4, #3
  b noneEach
noneFoe: ; el entrenador solo: cualquiera que no esté ya fuera
  ldr r7, =foes
  ldr r5, =slots
  cmp r0, #3
  bne noneEach
  ldrh r3, [r5, #2] ; si también ha caído el primero, a él ya le toca uno
  movs r0, #${MON.size}
  muls r0, r3
  adds r0, r0, r7
  movs r3, #${MON.hp}
  ldrh r3, [r0, r3]
  cmp r3, #0
  bne noneEach
  ldr r0, =absent
  ldrb r0, [r0]
  lsls r0, r0, #30
  bmi noneEach
  movs r1, #2
noneEach:
  movs r0, #${MON.size}
  muls r0, r4
  adds r0, r0, r7
  movs r3, #${MON.hp}
  ldrh r3, [r0, r3]
  cmp r3, #0
  beq noneNext
  ldrh r3, [r5, #2]
  cmp r3, r4
  beq noneNext
  ldrh r3, [r5, #6]
  cmp r3, r4
  beq noneNext
  subs r1, #1
  bne noneNext
  movs r0, #0
  pop {r4, r5, r6, r7, pc}
noneNext:
  adds r4, #1
  cmp r4, r6
  bne noneEach
  movs r0, #1
  pop {r4, r5, r6, r7, pc}

draw: ; al entrenador solo se le dibuja una vez: el del segundo puesto no se ve
  push {r4, r5, r6, lr}
  ldr r6, =drawOpponent
  bl away
  ldr r0, =active
  ldrb r0, [r0]
  cmp r0, #3
  bne drawDone
  ldr r1, =battlerSprites
  ldrb r0, [r1, r0]
  movs r1, #${SPRITE.size}
  muls r0, r1
  ldr r1, =sprites
  adds r0, r0, r1
  adds r0, #${SPRITE.marks}
  ldrb r1, [r0]
  movs r2, #${SPRITE.hidden}
  orrs r1, r2
  strb r1, [r0]
drawDone:
  pop {r4, r5, r6, pc}

pitch: ; una Ball va al salvaje de enfrente y, si ese ya ha caído, al otro
  push {r4, r5, r6, lr}
  ldr r4, =attacker
  ldrb r5, [r4]
  adds r0, r5, #1
  movs r1, #${BATTLER.size}
  muls r0, r1
  ldr r1, =battlers
  adds r0, r0, r1
  ldrh r0, [r0, #${BATTLER.hp}]
  cmp r0, #0
  bne pitchGo
  movs r0, #2
  subs r0, r0, r5
  strb r0, [r4] ; el juego le apunta al de enfrente de quien lanza
pitchGo:
  ldr r6, =throwBall
  bl away
  strb r5, [r4]
  pop {r4, r5, r6, pc}

toss: ; la animación: la del juego va siempre al primer salvaje, y el compañero no la tiene
  push {r4, r5, r6, lr}
  ldr r4, =active
  ldrb r4, [r4]
  ldr r0, =orders
  lsls r1, r4, #9
  adds r0, r0, r1
  ldrb r1, [r0, #1]
  ldr r0, =drawn
  ldr r0, [r0]
  ldr r0, [r0, #${DRAWN.animation}]
  strb r1, [r0, #${DRAWN.ball}]
  ldr r0, =animating
  movs r1, #1
  strb r1, [r0]
  ldr r2, =target
  ldrb r2, [r2]
  movs r0, r4
  movs r1, r4
  movs r3, #${BALL_ANIMATION}
  ldr r6, =launchAnim
  bl away
  ldr r0, =controllers
  lsls r1, r4, #2
  ldr r2, =tossWaitAt
  str r2, [r0, r1]
  pop {r4, r5, r6, pc}

tossWait:
  push {r4, r5, r6, lr}
  ldr r4, =active
  ldrb r4, [r4]
  ldr r0, =animating
  ldrb r0, [r0]
  cmp r0, #0
  beq tossOver
  ldr r0, =drawn
  ldr r0, [r0]
  ldr r0, [r0, #${DRAWN.boxes}]
  movs r1, #${DRAWN.each}
  muls r1, r4
  ldrb r0, [r0, r1]
  movs r1, #${DRAWN.special}
  tst r0, r1
  bne tossMore
tossOver:
  ldr r6, =playerDone
  ldr r0, =box
  ldr r0, [r0, ${at('side')}]
  lsls r0, r0, #1
  cmp r0, r4
  beq tossDone
  ldr r6, =partnerDone
tossDone:
  bl away
tossMore:
  pop {r4, r5, r6, pc}

usable: ; r0: un objeto. De la bolsa, con unos salvajes, solo las Balls: lo demás cambiaría solo un juego
  lsls r0, r0, #16
  lsrs r0, r0, #16
  beq usableNo
  cmp r0, #${LAST_BALL}
  bhi usableNo
  movs r0, #${USABLE}
  bx lr
usableNo:
  movs r0, #0
  bx lr
.pool
`;

/** Lo que ocupa cada función y su huella (`fingerprint`), iguales en las dos versiones. De `battleString`, solo el principio: el final cambia. */
export const PRINTS = {
  initBattle: [0x74, 0x4a76_a258],
  initBattleNow: [0x288, 0xb526_a274],
  startMulti: [0x5a0, 0xe21f_4a91],
  startBattle: [0x4ac, 0xb84f_c366],
  createBattleTask: [0x3c, 0x67fd_fb48],
  battleTask: [0x6c, 0x7075_db2c],
  finishBattle: [0x168, 0x9232_d3eb],
  battleWon: [0x200, 0xc846_0769],
  freeBattle: [0x74, 0x0a62_b766],
  trainerMoney: [0x140, 0x1ea0_cf8a],
  checkTeams: [0x260, 0x5bb4_0f70],
  chooseActions: [0xf44, 0x8b1f_1d4d],
  specialBattle: [0x3cc, 0xad55_fbd4],
  specialTask: [0x38, 0xd185_4f24],
  standbyText: [0x34, 0x2af4_365a],
  putBuffer: [0x8c, 0x8f48_36e6],
  initControllers: [0x49c, 0x4ac3_a5a5],
  partyOrder: [0x24, 0x813a_228c],
  noneToSwitch: [0x2c8, 0xa0aa_5d71],
  asPlayer: [0x30, 0x5694_326f],
  asOpponent: [0x1c, 0x2e39_911a],
  asPartner: [0x1c, 0x2e39_911a],
  partnerDone: [0x78, 0x02ae_e0d0],
  partnerRun: [0x50, 0x806f_3a82],
  opponentDone: [0x78, 0x02ae_e0d0],
  opponentRun: [0x50, 0x806f_3a82],
  drawOpponent: [0x248, 0xc2af_355e],
  beginIntro: [0x24, 0xac47_c48f],
  playerNumber: [0x28, 0x0e77_d1d4],
  environment: [0x152, 0x7540_f47e],
  mapScene: [0x28, 0x27b8_5ac1],
  lockControls: [0xc, 0x3581_c703],
  freezeObjects: [0x3c, 0x3013_7af0],
  stopAvatar: [0x48, 0xacce_b819],
  endWild: [0x74, 0xf201_b991],
  setScreen: [0x14, 0x1fc5_e3e0],
  runScript: [0x2c, 0x5f1a_a04f],
  scriptBattler: [0xb2, 0x6484_b517],
  battleString: [0x278, 0x34d5_c2ba],
  markSeen: [0x60, 0x776c_ec67],
  createMon: [0x70, 0x30a8_64e5],
  monStats: [0x2f8, 0x2286_29aa],
  loseTextA: [0x3c, 0x62b2_c813],
  loseTextB: [0x24, 0x896a_c2a5],
  playerRun: [0x50, 0x806f_3a82],
  playerDone: [0x78, 0x02ae_e0d0],
  throwBall: [0x3a8, 0x6be9_4a65],
  markCaught: [0x7c, 0x0982_8710],
  runAway: [0x228, 0x1c69_4ef7],
  itemUse: [0x24, 0xd30b_b25f],
  storageFull: [0x34, 0xc7bb_f677],
  addItem: [0x17a, 0xf3d0_5d3a],
  playSong: [0x2c, 0xde7d_ca53],
  launchAnim: [0x70, 0x3dff_960c],
  runTurn: [0xa8, 0xe042_a4f4],
  faintedActions: [0x2f4, 0x4817_de71],
  asRival: [0x1c, 0x2e39_911a],
  rivalDone: [0x78, 0x02ae_e0d0],
  rivalRun: [0x50, 0x806f_3a82],
  markBattler: [0x50, 0xdd8c_286b],
  introSlide: [0xb8, 0x6b20_a4f9],
  drawScene: [0x334, 0xe599_9fbc],
} as const satisfies Prints;

const halves = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);
export const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values, (v) => v >>> 0).buffer);
/** `ldr r3, [pc]; bx r3`, al principio de una función. */
const jump = (to: number) => halves(0x4b00, 0x4718, to & 0xffff, to >>> 16);
/** `movs r0, #valor; bx lr`. */
const answer = (value: number) => halves(0x2000 | value, 0x4770);

/** Dónde guarda cada función la constante que se cambia, desde su principio. */
const LITERALS = {
  initBattle: { flags: 0x34 },
  initBattleNow: { multi: 0x1bc, single: 0x258 },
  createBattleTask: { task: 0x34 },
  battleTask: { next: 0x68 },
  specialBattle: { task: 0x3c8 },
  finishBattle: { next: 0x12c },
  trainerMoney: { flags: 0x118 },
  checkTeams: { partner: 0x6c },
  /** En qué combates no se puede usar la bolsa. */
  chooseActions: { noBag: 0x3e4 },
  standbyText: { flags: 0x24 },
  battleString: { flags: [0x140, 0x210, 0x270] },
  runAway: { flags: 0x158 },
  markBattler: { flags: 0x28 },
  playerDone: { flags: 0x4c },
  rivalDone: { flags: 0x4c },
  introSlide: { flags: 0x24 },
  drawScene: { flags: 0x24 },
} as const;
/**
 * En los guiones del juego: el que saca a otro cuando cae uno, al que nombra `faintedActions`, y en él, la clase de combate en la que no
 * pregunta antes si se quiere huir. Y el de una captura, al que nombra `throwBall`: dónde se apunta y, tras guardarla, por dónde acaba.
 */
export const SCRIPTS = {
  fainted: { in: 0x44, flags: 22 },
  caught: { in: 0x2b4, mark: 17, end: 17 + 41 },
  /** El del final de uno por cable, al que nombra `battleWon`: dónde lo cierra, y la orden que acaba un guion. */
  over: { in: 0x5c, close: 34, closes: 0x57, ends: 0x3e },
};
/** Los dos textos de una Ball, por su número, y el del primero que hay en la tabla. */
const TEXTS = { used: 257, caught: 267, first: 12 };
/** El valor de `noBag` en el juego. */
const NO_BAG = 0x21f_0902;
/** Dónde nombran su tabla la función que da una orden a un combatiente y la que da un paso en un guion. */
const TABLE_IN = { run: 0x44, script: 0x24 };

export interface DuringOptions {
  side: 0 | 1;
  single: boolean;
  /** Entre jugadores. */
  versus?: boolean;
  /** Contra dos salvajes, y si aquí cabe otro Pokémon. */
  wild?: { room: boolean };
  /** En el del compañero, el fondo del combate del retado. */
  scene?: { environment: number; map: number };
}

/** Lo que se lee de la ROM de cada versión. */
export interface Tables {
  partner: number;
  opponent: number;
  script: number;
  player: number;
  /** El guion que saca a otro, y los textos. */
  fainted: number;
  texts: number;
  /** La de quien juega por cable, y el guion del final de esos combates. */
  rival: number;
  over: number;
}

/** Dónde está cada tabla: el puntero que hay en esas direcciones. */
export const tablesAt = ({ functions, namedAt }: GameVersion): Tables => ({
  partner: functions.partnerRun + TABLE_IN.run,
  opponent: functions.opponentRun + TABLE_IN.run,
  script: functions.runScript + TABLE_IN.script,
  player: functions.playerRun + TABLE_IN.run,
  fainted: functions.faintedActions + SCRIPTS.fainted.in,
  texts: 0x0800_0000 + namedAt.battleStrings,
  rival: functions.rivalRun + TABLE_IN.run,
  over: functions.battleWon + SCRIPTS.over.in,
});
/** Dónde está el puntero a cada uno de los textos de una Ball. */
export const ballTexts = ({ texts }: Tables) => [TEXTS.used, TEXTS.caught].map((id) => texts + (id - TEXTS.first) * 4);

export function buildDuo({ functions, main }: GameVersion, tables: Tables) {
  const game = Object.fromEntries(Object.entries(functions).map(([name, address]) => [name, address | 1]));
  const symbols = {
    ...game,
    ...RAM,
    main,
    zeroSlots: wordAt('nobody'),
    box: DATA_AT,
    more: wordAt('wild'),
    served: wordAt('func'),
    curtainWord: wordAt('curtain'),
    out: OUT.at,
    outSize: OUT.size - OUT.head,
    in: IN.at,
    placesAt: wordAt('places'),
    lastHp: RAM.party + 5 * MON.size + MON.hp,
    lastFoeHp: RAM.foes + 5 * MON.size + MON.hp,
    firstFoeHp: RAM.foes + MON.hp,
  };
  const first = assemble(ALWAYS, CODE_AT, symbols);
  const from = CODE_AT + first.bytes.length;
  const { pump, tossWait, launch } = assemble(DURING, from, { ...symbols, pumpAt: 0, tossWaitAt: 0, launchAt: 0 }).labels;
  const second = assemble(DURING, from, { ...symbols, pumpAt: pump | 1, tossWaitAt: tossWait | 1, launchAt: launch | 1 });
  const bytes = new Uint8Array(first.bytes.length + second.bytes.length);
  bytes.set(first.bytes);
  bytes.set(second.bytes, first.bytes.length);
  const labels = { ...first.labels, ...second.labels } as Record<
    | 'hold'
    | 'holdPartner'
    | 'gate'
    | 'settle'
    | 'grab'
    | 'curtain'
    | 'enter'
    | 'init'
    | 'launch'
    | 'emit'
    | 'wait'
    | 'pump'
    | 'gains'
    | 'none'
    | 'draw'
    | 'pitch'
    | 'toss'
    | 'tossWait'
    | 'usable',
    number
  >;
  const put = (address: number, value: number): MemoryPiece => ({ address, bytes: words(value) });
  const enter = (name: keyof typeof functions, label: number): MemoryPiece => ({ address: functions[name], bytes: jump(label | 1) });

  const always: MemoryPiece[] = [
    put(functions.createBattleTask + LITERALS.createBattleTask.task, labels.hold | 1),
    put(functions.specialBattle + LITERALS.specialBattle.task, labels.holdPartner | 1),
    put(functions.initBattleNow + LITERALS.initBattleNow.multi, labels.gate | 1),
    put(functions.initBattleNow + LITERALS.initBattleNow.single, labels.gate | 1),
    put(functions.finishBattle + LITERALS.finishBattle.next, labels.settle | 1),
  ];

  const during = ({ side, single, versus, wild, scene }: DuringOptions): MemoryPiece[] => {
    const questions = Array.from({ length: ORDER.lastAsk - ORDER.ask + 1 }, (_, i) => (ORDER.ask + i) * 4);
    const backdrop = scene
      ? [
          { address: functions.environment, bytes: answer(scene.environment) },
          { address: functions.mapScene, bytes: answer(scene.map) },
        ]
      : [];
    if (versus)
      return [
        enter('putBuffer', labels.emit),
        enter('initControllers', labels.init),
        { address: functions.playerNumber, bytes: answer(side) },
        // Lo que le habla al cable no ve que es por cable, y la entrada y el fondo son los de cualquier combate.
        ...(['markBattler', 'playerDone', 'rivalDone', 'introSlide', 'drawScene'] as const).map((name) =>
          put(functions[name] + LITERALS[name].flags, wordAt('zero')),
        ),
        { address: tables.over + SCRIPTS.over.close, bytes: Uint8Array.of(SCRIPTS.over.ends) },
        ...backdrop,
        ...(side === 0
          ? [put(tables.script + STEP.getExp * 4, labels.gains | 1), ...questions.map((order) => put(tables.rival + order, labels.wait | 1))]
          : []),
      ];
    const both = [
      put(functions.initBattle + LITERALS.initBattle.flags, wordAt('plain')),
      enter('putBuffer', labels.emit),
      enter('initControllers', labels.init),
      { address: functions.playerNumber, bytes: answer(side) },
      ...LITERALS.battleString.flags.map((literal) => put(functions.battleString + literal, wordAt('shown'))),
      put(functions.standbyText + LITERALS.standbyText.flags, wordAt('cable')),
      ...(single && !wild ? [put(tables.opponent + ORDER.drawTrainer * 4, labels.draw | 1)] : []),
      ...(wild
        ? [
            enter('itemUse', labels.usable),
            { address: functions.storageFull, bytes: answer(wild.room ? 0 : 1) },
            put(tables.player + ORDER.throwBall * 4, labels.toss | 1),
            put(tables.partner + ORDER.throwBall * 4, labels.toss | 1),
            ...ballTexts(tables).map((text, i) => put(text, SPEECH.at + i * SPEECH.size)),
          ]
        : []),
    ];
    if (side === 1)
      return [
        ...both,
        put(functions.battleTask + LITERALS.battleTask.next, labels.curtain | 1),
        ...backdrop,
        ...questions.map((order) => put(tables.opponent + order, functions.opponentDone | 1)),
      ];
    return [
      ...both,
      put(functions.checkTeams + LITERALS.checkTeams.partner, wordAt('zero')),
      ...(wild
        ? [
            put(functions.runAway + LITERALS.runAway.flags, wordAt('alone')), // en un doble no deja huir nunca
            put(tables.script + STEP.throwBall * 4, labels.pitch | 1),
            put(tables.script + STEP.markCaught * 4, labels.grab | 1),
            put(tables.fainted + SCRIPTS.fainted.flags, FLAG.double),
          ]
        : [put(functions.chooseActions + LITERALS.chooseActions.noBag, NO_BAG | FLAG.trainer)]),
      put(tables.script + STEP.getExp * 4, labels.gains | 1),
      ...questions.map((order) => put(tables.partner + order, labels.wait | 1)),
      ...(single ? [enter('noneToSwitch', labels.none)] : []),
      ...(single && !wild ? [put(functions.trainerMoney + LITERALS.trainerMoney.flags, wordAt('alone'))] : []),
    ];
  };
  return { bytes, labels, always, during };
}
export type DuoProgram = ReturnType<typeof buildDuo>;
