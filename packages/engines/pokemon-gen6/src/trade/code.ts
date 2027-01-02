// El intercambio de X e Y (ADR 0082). Un evento nuestro del mapa espera la orden, pone el Pokémon que llega en el equipo, guarda y
// abre la escena de los intercambios con un personaje; si evoluciona, su pantalla va detrás, sin pasar por el mapa. Los pasos son
// los del intercambio por conexión del juego (`0x3C0D70` en las ROMs europeas 1.0), y sus funciones se buscan por su huella.
import { TRADE_ORDER, TRADE_SAVED } from '@ss-link/family-pokemon';
import { type ArmFinder, assemble, controlMemory, fingerprint } from '@ss-link/system-3ds';
import type { Program } from '../programs';

/** Lo que hace el juego al volver de cada pantalla de un intercambio por conexión: `(evento, juego)`. */
const LINK_TRADE = fingerprint('e92d4ff0 e1a05001 e1a04000 e3a06001 e3a09018 e3a07022');
/** A cuánto de su principio llama a cada función. */
const LINK_CALLS = {
  /** `(música)`, y volver a la de antes. */
  playMusic: 0x268,
  endMusic: 0x548,
  /** `(memoria, letras, montón)`: un texto vacío. Y `(ficha, texto)`: su nombre. */
  newText: 0x2b0,
  nameOf: 0x2c0,
  /** `(el que llega, el que se da, &especie, &cómo)`: si evoluciona al cambiarlo. */
  evolves: 0x428,
  /** `(memoria, montón)`, y `(equipo, Pokémon)`: lo copia detrás del último. */
  newParty: 0x464,
  addMon: 0x474,
  /** `(Pokédex, Pokémon)`. */
  seen: 0x4f4,
  caught: 0x500,
  /** `(Pokémon, ficha)`: lo que el juego apunta en uno que llega, también en un huevo; lo cura, y a Shaymin lo deja en su forma de tierra. */
  receive: 0x520,
  /** `(equipo, hueco)`. Y `(Pokémon, otro)`: copia el otro encima. */
  monAt: 0x564,
  copyMon: 0x574,
  /** `(equipo)`, y `(memoria)`. */
  clearParty: 0x590,
  free: 0x59c,
};
/** `(evento, juego)`: abre la pantalla que toque. Acaba saltando a una u otra: `(_, gestor de pantallas, datos)`. */
const OPEN_SCREEN = fingerprint('e92d4ff8 e1a05000 e2856004 e1a09001 e3a0b001 e5911014');
const SCREEN_CALLS = { evolutionScreen: 0x32c };
/** Un evento que abre una pantalla: lo que hace en cada fotograma. */
const SCREEN_EVENT = fingerprint('e92d4070 e1a04000 e590004c e1a05001 e3500007 379ff100');
const EVENT_CALLS = {
  /** `(gestor de eventos)`: su montón. */
  heapOf: 0x100,
  /** `(tamaño, montón)`. */
  reserve: 0x10c,
  /** `(memoria, montón)`: lo común a todos los eventos. */
  newEvent: 0x130,
  /** `(gestor de eventos, evento)`: lo pone delante del que hay. */
  pushEvent: 0x144,
};
/** Donde lee la clase del evento que espera a que se cierre la pantalla. */
const WAIT_CLASS = 0x134;

const PRINTS = {
  /** `(memoria, montón)`: un evento que abre una pantalla. Y `(evento, pantalla, tamaño de sus datos, al volver al mapa, al cerrarse)`: cuál. */
  newScreenEvent: fingerprint('e92d4010 e1a04001 eb...... e3a01000 e5801050 e5804018'),
  setScreen: fingerprint('e92d41f0 e1a04000 e1a06001 e1a05003 ed2d8b02 e1a01002 e5d00024'),
  /** `(equipo, hueco, Pokémon)`: lo copia en ese hueco, que ya tiene otro. */
  putMon: fingerprint('e92d41f0 e3510006 e1a05000 e1a04001 e1a07002 2a......'),
  /** `(memoria, montón, Pokémon)`: una copia, con sus datos de combate (la de los de la caja es otra). */
  cloneMon: fingerprint('e92d4070 e1a05001 e1a06002 eb...... e1a04000 e59f004c'),
  /** `(juego en marcha, montón)`: empieza a guardar la partida. Y `(juego en marcha)`: 1, aún está; 0, guardada; otra cosa, no se ha podido. */
  saveStart: fingerprint('e92d4010 e1a04000 e58011c4 eb...... e5940000 eb...... e5940004 e59411c4 e5942000 eb...... e3a00001'),
  saveStep: fingerprint('e92d4038 e1a04000 e5900004 e1a0100d eb...... e3500000 03a00001 0a000007'),
};
type Functions = Record<keyof typeof LINK_CALLS | keyof typeof SCREEN_CALLS | keyof typeof EVENT_CALLS | keyof typeof PRINTS, number>;
export interface TradeCode extends Functions {
  waitClass: number;
  /** La función con la que se pide memoria a la consola. */
  reserveMemory: number;
}

/** Todas, o null si falta alguna, si hay más de una que podría ser o si no llama a nada donde debe. */
export function findTradeCode(finder: ArmFinder): TradeCode | null {
  const [link, open, screen, reserveMemory] = [finder.only(LINK_TRADE), finder.only(OPEN_SCREEN), finder.only(SCREEN_EVENT), controlMemory(finder)];
  if (link === null || open === null || screen === null || reserveMemory === null) return null;
  const calls = (from: number, offsets: Record<string, number>) => Object.entries(offsets).map(([name, at]) => [name, finder.callAt(from + at)] as const);
  const found = [
    ...calls(link, LINK_CALLS),
    ...calls(open, SCREEN_CALLS),
    ...calls(screen, EVENT_CALLS),
    ...Object.entries(PRINTS).map(([name, print]) => [name, finder.only(print)] as const),
    ['waitClass', finder.constantAt(screen + WAIT_CLASS)] as const,
  ];
  return found.every(([, at]) => at !== null) ? ({ ...Object.fromEntries(found), reserveMemory } as TradeCode) : null;
}

/** En direcciones que el juego no usa, lejos de la de los amigos del mapa (`0x0F000000`), los combates en pareja (`0x0F100000`) y la revancha (`0x0F200000`). */
export const OWN = { at: 0x0f30_0000, size: 0x1000 } as const;
/** El bloque va detrás de la marca de `OwnMemory`. */
export const BLOCK = { at: OWN.at + 0x10, size: 0xf00 } as const;
export const MARK = 0x36445254; // TRD6
/** La ficha del jugador, hasta el final de su nombre. */
export const PROFILE_SIZE = 0x6c;
/** Dónde va cada cosa en el bloque. El código y la tabla de funciones del evento, detrás de la marca. */
export const AT = { mark: 0, functions: 0x10, code: 0x30, box: 0x900, event: 0x980, profile: 0xa00, received: 0xb00 } as const;
/** El buzón, en palabras. */
export const BOX = {
  step: 0,
  slot: 1,
  order: 2,
  /** Cuántas vueltas más se espera parado: la app lo repone. A cero, el evento se va solo. */
  left: 3,
  /** Cómo han acabado los dos guardados. */
  first: 4,
  last: 5,
  /** Lo que se usa entre un paso y otro: el juego, el montón, los dos Pokémon, el nombre del otro y el equipo en el que evoluciona. */
  game: 6,
  heap: 7,
  mine: 8,
  theirs: 9,
  name: 10,
  team: 11,
  /** Cómo evoluciona: la especie y por qué. */
  species: 12,
  how: 13,
  /** Lo que recibe la pantalla de evolucionar: el equipo, el hueco, la especie, cómo, y lo demás a cero. */
  evolution: 14,
} as const;
const EVOLUTION_WORDS = 10;
export const BOX_WORDS = BOX.evolution + EVOLUTION_WORDS;
/** Los pasos. Hasta `hold` no se ha tocado nada. */
export const STEP = { hold: 0, firstSave: 1, scene: 2, close: 3, lastSave: 4, done: 5, left: 6 } as const;

/** En el juego que reciben los eventos, los gestores de las pantallas y de los eventos. */
const GAME = { screens: 0x14, events: 0x18 };
/** Un objeto de cada clase, y la función que lo borra en su tabla. */
const SIZES = { mon: 0x10, text: 0x10, party: 0x1c, screenEvent: 0x6c, waitEvent: 0x18 };
const [DELETE_MON, DELETE_TEXT] = [0x08, 0x04];
/** La escena (`DllTradeDemo`) y lo que recibe: el que se da, el que llega, tu ficha, el nombre del otro y su número. */
const SCENE = { screen: 0x19, size: 0x20, data: 0x20, mine: 0x04, theirs: 0x08, profile: 0x0c, name: 0x10, id: 0x14, music: 0x10002 };
/** Lo que contesta `saveStep`. */
const SAVING = 1;

/** El evento recibe (evento, juego) en cada vuelta, y devuelve 1 al acabar. */
const CODE = `
start:
  mov r0, #1
  bx lr
nothing:
  bx lr
step:
  push {r4, r5, r6, r7, r8, lr}
  ldr r4, =box
  mov r5, r1                  ; r4 = buzón, r5 = juego, r6 = montón, r7 = juego en marcha
  str r5, [r4, #game]
  ldr r6, [r4, #heap]
  ldr r7, [r5, #running]
  ldr r0, [r4, #stepAt]
  cmp r0, #${STEP.hold}
  beq hold
  cmp r0, #${STEP.firstSave}
  beq first_save
  cmp r0, #${STEP.scene}
  beq scene
  cmp r0, #${STEP.close}
  beq close
  b last_save
hold:
  ldr r0, [r4, #order]
  cmp r0, #${TRADE_ORDER.go}
  beq swap
  cmp r0, #${TRADE_ORDER.leave}
  beq go_away
  ldr r0, [r4, #left]
  cmp r0, #0
  beq go_away
  sub r0, r0, #1
  str r0, [r4, #left]
  b again
go_away:
  mov r0, #${STEP.left}
finish:
  str r0, [r4, #stepAt]
  mov r0, #1
  pop {r4, r5, r6, r7, r8, pc}
swap:                         ; el que llega ocupa el hueco, y se guarda
  ldr r0, [r5, #events]
  ldr r12, =heapOf
  blx r12
  mov r6, r0
  str r6, [r4, #heap]
  ldr r0, [r7, #party]
  ldr r1, [r4, #slot]
  ldr r12, =monAt
  blx r12
  mov r8, r0
  bl clone
  str r0, [r4, #mine]
  mov r0, r8
  bl clone
  str r0, [r4, #theirs]
  mov r8, r0
  ldr r0, =received
  ldr r1, [r8, #monData]
  mov r2, #dataSize
  bl copy
  ldr r0, =receivedBattle
  ldr r1, [r8, #monBattle]
  mov r2, #battleSize
  bl copy
  mov r0, r8
  ldr r1, [r7, #gameData]
  ldr r2, =profileAt
  add r1, r1, r2
  ldr r12, =receive
  blx r12
  bl put
  b save
first_save:
  mov r0, r7
  ldr r12, =saveStep
  blx r12
  cmp r0, #${SAVING}
  beq again
  cmp r0, #0
  moveq r0, #${TRADE_SAVED}
  movne r0, #1
  str r0, [r4, #first]
  b next
scene:
  ldr r0, =music
  ldr r12, =playMusic
  blx r12
  mov r0, #textSize
  bl new
  mov r8, r0
  mov r1, #nameChars
  mov r2, r6
  ldr r12, =newText
  blx r12
  str r8, [r4, #name]
  ldr r0, =profile
  mov r1, r8
  ldr r12, =nameOf
  blx r12
  mov r0, #screenEventSize
  bl new
  mov r8, r0
  mov r1, r6
  ldr r12, =newScreenEvent
  blx r12
  ldr r0, [r5, #events]
  mov r1, r8
  ldr r12, =pushEvent
  blx r12
  ldr r0, =after_scene
  push {r0, r1}
  mov r0, r8
  mov r1, #${SCENE.screen}
  mov r2, #${SCENE.size}
  mov r3, #0
  ldr r12, =setScreen
  blx r12
  add sp, sp, #8
  ldr r2, [r8, #${SCENE.data}]
  mov r0, #0
  str r0, [r2]
  str r0, [r2, #0x18]
  str r0, [r2, #0x1c]
  ldr r0, [r4, #mine]
  str r0, [r2, #${SCENE.mine}]
  ldr r0, [r4, #theirs]
  str r0, [r2, #${SCENE.theirs}]
  ldr r0, [r7, #gameData]
  ldr r1, =profileAt
  add r0, r0, r1
  str r0, [r2, #${SCENE.profile}]
  ldr r0, [r4, #name]
  str r0, [r2, #${SCENE.name}]
  ldr r0, =profileId
  ldr r0, [r0]
  str r0, [r2, #${SCENE.id}]
next:
  ldr r0, [r4, #stepAt]
  add r0, r0, #1
  str r0, [r4, #stepAt]
again:
  mov r0, #0
  pop {r4, r5, r6, r7, r8, pc}
close:                        ; de vuelta en el mapa: el que ha evolucionado pasa al equipo, se suelta todo y se guarda otra vez
  ldr r8, [r4, #team]
  cmp r8, #0
  beq closed
  mov r0, r8
  mov r1, #0
  ldr r12, =monAt
  blx r12
  mov r1, r0
  ldr r0, [r4, #theirs]
  ldr r12, =copyMon
  blx r12
  bl put
  mov r0, r8
  ldr r12, =clearParty
  blx r12
  mov r0, r8
  ldr r12, =free
  blx r12
  mov r0, #0
  str r0, [r4, #team]
closed:
  ldr r0, [r4, #mine]
  ldr r1, [r0]
  ldr r1, [r1, #deleteMon]
  blx r1
  ldr r0, [r4, #theirs]
  ldr r1, [r0]
  ldr r1, [r1, #deleteMon]
  blx r1
  ldr r0, [r4, #name]
  ldr r1, [r0]
  ldr r1, [r1, #deleteText]
  blx r1
  ldr r12, =endMusic
  blx r12
save:
  mov r0, r7
  mov r1, r6
  ldr r12, =saveStart
  blx r12
  b next
last_save:
  mov r0, r7
  ldr r12, =saveStep
  blx r12
  cmp r0, #${SAVING}
  beq again
  cmp r0, #0
  moveq r0, #${TRADE_SAVED}
  movne r0, #1
  str r0, [r4, #last]
  mov r0, #${STEP.done}
  b finish

after_scene:                  ; al cerrarse la escena, aún sin mapa: lo que el juego mira al volver de ella
  push {r4, r5, r6, r7, r8, lr}
  ldr r4, =box
  ldr r5, [r4, #game]
  ldr r6, [r4, #heap]
  ldr r0, [r4, #theirs]
  ldr r1, [r4, #mine]
  add r2, r4, #species
  add r3, r4, #how
  ldr r12, =evolves
  blx r12
  cmp r0, #0
  popeq {r4, r5, r6, r7, r8, pc}
  mov r0, #partySize
  bl new
  mov r8, r0
  mov r1, r6
  ldr r12, =newParty
  blx r12
  str r8, [r4, #team]
  mov r0, r8
  ldr r1, [r4, #theirs]
  ldr r12, =addMon
  blx r12
  mov r0, r8
  ldr r1, [r4, #mine]
  ldr r12, =addMon
  blx r12
  add r2, r4, #evolution      ; lo demás está a cero
  str r8, [r2]
  ldr r0, [r4, #species]
  str r0, [r2, #8]
  ldr r0, [r4, #how]
  str r0, [r2, #12]
  ldr r1, [r5, #screens]
  ldr r12, =evolutionScreen
  blx r12
  mov r0, #waitEventSize      ; el mapa no vuelve hasta que se cierre
  bl new
  mov r8, r0
  mov r1, r6
  ldr r12, =newEvent
  blx r12
  ldr r0, =waitClass
  str r0, [r8]
  ldr r0, [r5, #events]
  mov r1, r8
  ldr r12, =pushEvent
  blx r12
  pop {r4, r5, r6, r7, r8, pc}

new:                          ; (tamaño): del montón de r6
  push {r4, lr}
  mov r1, r6
  ldr r12, =reserve
  blx r12
  pop {r4, pc}
clone:                        ; (Pokémon)
  push {r4, r5, r6, lr}
  mov r5, r0
  mov r0, #monSize
  bl new
  mov r1, r6
  mov r2, r5
  ldr r12, =cloneMon
  blx r12
  pop {r4, r5, r6, pc}
put:                          ; el que llega, al equipo y a la Pokédex
  push {r8, lr}
  ldr r0, [r7, #party]
  ldr r1, [r4, #slot]
  ldr r2, [r4, #theirs]
  ldr r12, =putMon
  blx r12
  ldr r8, [r7, #gameData]
  ldr r0, =dexAt
  add r8, r8, r0
  mov r0, r8
  ldr r1, [r4, #theirs]
  ldr r12, =seen
  blx r12
  mov r0, r8
  ldr r1, [r4, #theirs]
  ldr r12, =caught
  blx r12
  pop {r8, pc}
copy:                         ; (de, a, bytes)
  sub r2, r2, #4
  ldr r3, [r0, r2]
  str r3, [r1, r2]
  cmp r2, #0
  bne copy
  bx lr`;

/** El bloque hasta el buzón, con lo que lleva el evento. */
export function tradeBlock(code: TradeCode, program: Program): Uint8Array {
  const place = (name: keyof typeof AT) => BLOCK.at + AT[name];
  const { step: stepAt, ...box } = Object.fromEntries(Object.entries(BOX).map(([name, word]) => [name, word * 4]));
  const { pokemon } = program;
  const symbols: Record<string, number> = {
    ...code,
    ...box,
    stepAt,
    box: place('box'),
    profile: place('profile'),
    profileId: place('profile') + PROFILE.id,
    received: place('received'),
    receivedBattle: place('received') + pokemon.dataSize,
    running: program.running,
    gameData: program.gameData,
    party: program.party,
    monData: pokemon.data,
    monBattle: pokemon.battle,
    dataSize: pokemon.dataSize,
    battleSize: pokemon.battleSize,
    profileAt: profileAt(program),
    dexAt: program.dex.at - OBJECT_HEAD,
    screens: GAME.screens,
    events: GAME.events,
    monSize: SIZES.mon,
    textSize: SIZES.text,
    partySize: SIZES.party,
    screenEventSize: SIZES.screenEvent,
    waitEventSize: SIZES.waitEvent,
    deleteMon: DELETE_MON,
    deleteText: DELETE_TEXT,
    nameChars: PROFILE.nameChars,
    music: SCENE.music,
  };
  // Su propia dirección es una constante del código: hay que montarlo para saberla.
  symbols.after_scene = assemble(CODE, place('code'), { ...symbols, after_scene: 0 }).labels.after_scene;
  const { bytes, labels } = assemble(CODE, place('code'), symbols);
  if (AT.code + bytes.length > AT.box) throw new Error('el código del intercambio no cabe');
  const block = new Uint8Array(AT.box);
  const { start, nothing, step } = labels;
  block.set(new Uint8Array(Uint32Array.of(MARK).buffer), AT.mark);
  block.set(new Uint8Array(Uint32Array.of(nothing, nothing, start, nothing, step, nothing).buffer), AT.functions);
  block.set(bytes, AT.code);
  return block;
}

/** La Pokédex, como la reciben las funciones del juego, lleva delante de sus datos su clase. */
const OBJECT_HEAD = 4;
/** La ficha del jugador empieza aún antes. */
const PROFILE_HEAD = 8;
export const profileAt = ({ story }: Pick<Program, 'story'>) => story.blocks.trainer.memory - PROFILE_HEAD;
/** Los datos de la ficha, contados así. El nombre, con su final. */
export const PROFILE = { id: PROFILE_HEAD, gender: PROFILE_HEAD + 0x05, name: PROFILE_HEAD + 0x48, nameChars: 13 } as const;
