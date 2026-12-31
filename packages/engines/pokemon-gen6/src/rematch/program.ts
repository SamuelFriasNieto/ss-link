// Lo nuestro dentro del juego para la revancha (ADR 0071): un evento que espera la respuesta de la app y, si es que sí, crea el combate
// como lo hacen los guiones del juego, que también son eventos. Va en memoria propia (ADR 0074).
import { assemble } from '@ss-link/system-3ds';
import { EVENT } from '../duo-battle/program';

/** En direcciones que el juego no usa, lejos de la de los amigos del mapa (`0x0F000000`) y de la de los combates en pareja (`0x0F100000`). */
export const OWN = { at: 0x0f20_0000, size: 0x1000 } as const;
const at = (offset: number) => OWN.at + offset;
/** Lo que se dicen la app y el juego, el evento, los datos del combate, las funciones del evento y el código. */
export const PLACES = { box: at(0x10), event: at(0x40), battle: at(0x80), functions: at(0xa0), code: at(0x100) } as const;

/** `left`: las vueltas que le quedan de espera. Lo demás es para la app: a quién se pregunta y en qué mapa, por si viene en un estado guardado. */
export const BOX = { answer: 0x00, left: 0x04, trainer: 0x08, leader: 0x0c, map: 0x10, size: 0x14 } as const;
/** `over`: que no, o ya se ha combatido. */
export const ANSWER = { none: 0, yes: 1, over: 2 } as const;
/** Sin noticias de la app en estas vueltas, el jugador se suelta: dos segundos, que el juego atiende los eventos uno de cada dos fotogramas. Acelerada, la app solo ve uno de cada tantos. */
export const PATIENCE = 60;
/** Los datos con los que el juego crea un combate de entrenador: la regla (0, individual; 1, doble), contra quién y la escena y la música. */
export const BATTLE = { size: 0x14, rule: 0x00, trainer: 0x04, scene: 0x0c, music: 0x0d } as const;

/** El evento recibe (evento, juego) en cada vuelta, y devuelve 1 al acabar. */
const CODE = `
start:
  mov r0, #1
  bx lr
nothing:
  bx lr
step:
  push {r4, lr}
  ldr r4, =box
  ldr r2, [r4, #answer]
  cmp r2, #yes
  beq fight
  cmp r2, #over
  beq done
  ldr r3, [r4, #left]
  cmp r3, #0
  beq done
  sub r3, r3, #1
  str r3, [r4, #left]
  mov r0, #0
  pop {r4, pc}
fight:
  mov r2, #over               ; al volver del combate, se acaba
  str r2, [r4, #answer]
  mov r0, r1
  ldr r1, =battle
  ldr r12, =trainerEvent
  blx r12
  cmp r0, #0
  beq done
  mov r1, #1                  ; no hay un guion que siga: el combate vuelve solo al mapa, o al Centro Pokémon
  strb r1, [r0, #goesHome]
  mov r0, #0
  pop {r4, pc}
done:
  mov r0, #1
  pop {r4, pc}`;

/** El código y la tabla de funciones del evento: borrarlo (dos), si puede empezar, al empezar, en cada fotograma y al acabar. */
export function buildRematch(trainerEvent: number): { code: Uint8Array; functions: Uint8Array } {
  const { bytes, labels } = assemble(CODE, PLACES.code, {
    box: PLACES.box,
    battle: PLACES.battle,
    trainerEvent,
    answer: BOX.answer,
    left: BOX.left,
    yes: ANSWER.yes,
    over: ANSWER.over,
    goesHome: EVENT.goesHome,
  });
  const { start, nothing, step } = labels;
  return { code: bytes, functions: new Uint8Array(Uint32Array.of(nothing, nothing, start, nothing, step, nothing).buffer) };
}
