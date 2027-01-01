// La experiencia de los que no combaten (ADR 0044) y el tope de nivel (ADR 0056), en el código del combate
// (`DllBattle`; el de Rubí Omega y Zafiro Alfa cambia, pero no en esto). Al caer o capturar a un rival, una función (`0x3126C` del archivo de X e Y) calcula lo que gana
// cada uno del equipo, y otra (`0x649F8`) entrega de una vez la suma de todos los rivales. Hay un punto en cada una:
// - `bench`: a quien no ha luchado le toca la mitad si el Repartir Exp. del juego está encendido. Si se pide una parte, es esa
//   y no la suya, esté como esté el objeto. Quien ha luchado no pasa por aquí: siempre cobra entero.
// - `clip`: antes de entregar. Aquí y no en la cuenta: contra una horda, cada rival por separado cabría en el tope y la suma
//   no. A quien no le queda nada, el juego tampoco le da puntos de esfuerzo.
// Los huevos, los debilitados y los de nivel 100 los descarta el juego. El bloque lee dos datos, la parte y el tope: con los
// dos a cero hace lo mismo que el original.
import type { MemoryView } from '@ss-link/core';
import { SHARE_BITS, shareFactor } from '@ss-link/family-pokemon';
import { ArmFinder, assemble, callTo, fingerprint, type Hooks } from '@ss-link/system-3ds';
import { program } from '../game';

export const MARK = 0x36505845; // "EXP6"
export const DATA_AT = 4;
export const DATA_SIZE = 8;
const CODE_AT = DATA_AT + DATA_SIZE;

/** La parte (0, apagado) y el nivel del tope (null, sin tope), como los lee el código. */
export const dataOf = (percent: number, cap: number | null): Uint8Array => new Uint8Array(Uint32Array.of(shareFactor(percent), cap ?? 0).buffer);

const WORD = 4;
/** Las huellas. La instrucción que se cambia va libre: un estado guardado puede traer la nuestra. */
const PRINTS = {
  bench: fingerprint('e5d0008c ........ 0a...... e59d8030 e3a0c001 e3580000 03a08001 ea......'),
  clip: fingerprint('e1a07001 e1a06002 e1a0b000 ........ e1a04000 e1a0a000'),
  /** En la función que da la experiencia nivel a nivel: elige la curva de `(especie, forma)` y pide la de un nivel. */
  grow: fingerprint('e1d400bc e5d41153 e20290ff eb...... e1a00009 eb...... e1580000'),
};
/** Cuál se cambia en cada punto, y qué es. */
const SITES = {
  bench: { at: 1 * WORD, game: 0xe350_0000 }, // cmp r0, #0
  clip: { at: 3 * WORD, game: 0xe3a0_0000 }, // mov r0, #0
};
const CALLS = { curve: 3 * WORD, level: 5 * WORD };

const { species, level, form } = program.battle.mon;
/** Un combatiente: su experiencia. En la tabla de lo que gana cada uno, las filas miden 20 bytes y empiezan por los puntos. */
const EXP = 0x08;

const SOURCE = `
; r0: si el Repartir Exp. está encendido. r10: lo que gana quien lucha. Deja en r8 lo de este y en r12 que no ha luchado, y
; sigue donde el juego lo apunta (0x31400), ocho instrucciones más allá.
; El juego ya ha guardado \`lr\`, y a r0-r3 les da otro valor antes de volver a leerlos.
bench:
  ldr r1, =share
  ldr r1, [r1]
  cmp r1, #0
  beq as_the_game
  mul r8, r10, r1
  lsrs r8, r8, #${SHARE_BITS}
  moveq r8, #1
  mov r12, #1
  add lr, lr, #0x20
  bx lr
as_the_game:
  cmp r0, #0
  bx lr
; r7: el equipo (seis punteros y cuántos son). r6: la tabla. El juego aún no usa r4, r5, r8, r9 ni r10.
clip:
  push {r3, lr}
  ldr r8, =cap
  ldr r8, [r8]
  cmp r8, #0
  beq done
  mov r4, #0
one:
  ldrb r0, [r7, #${program.partyCount}]
  cmp r4, r0
  bhs done
  ldr r5, [r7, r4, lsl #2]
  add r9, r4, r4, lsl #2
  add r9, r6, r9, lsl #2
  ldr r0, [r9]
  cmp r5, #0
  cmpne r0, #0
  beq next
  ldrb r0, [r5, #${level}]
  cmp r0, r8
  movhs r0, #0
  strhs r0, [r9]
  bhs next
  ldrh r0, [r5, #${species}]
  ldr r1, =form
  ldrb r1, [r5, r1]
  ldr r3, =curve
  blx r3
  mov r0, r8
  ldr r3, =level
  blx r3
  ldr r1, [r5, #${EXP}]
  sub r0, r0, r1
  ldr r1, [r9]
  cmp r1, r0
  strhi r0, [r9]
next:
  add r4, r4, #1
  b one
done:
  mov r0, #0
  pop {r3, pc}`;

/** El bloque en `base` (múltiplo de 4) y los dos saltos, o null si el código no es el que se conoce. */
export function buildHooks(battle: MemoryView, base: number): Hooks | null {
  const finder = new ArmFinder(battle);
  const [bench, clip, grow] = [finder.only(PRINTS.bench), finder.only(PRINTS.clip), finder.only(PRINTS.grow)];
  const [curve, levelExp] = grow === null ? [null, null] : [finder.callAt(grow + CALLS.curve), finder.callAt(grow + CALLS.level)];
  if (bench === null || clip === null || curve === null || levelExp === null) return null;
  const { bytes, labels } = assemble(SOURCE, base + CODE_AT, { share: base + DATA_AT, cap: base + DATA_AT + WORD, form, curve, level: levelExp });
  const block = new Uint8Array(CODE_AT + bytes.length);
  new DataView(block.buffer).setUint32(0, MARK, true);
  block.set(bytes, CODE_AT);
  const site = (found: number, { at, game }: { at: number; game: number }, to: number) => ({
    address: found + at,
    game: new Uint8Array(Uint32Array.of(game).buffer),
    ours: callTo(found + at, to),
  });
  return { block: { address: base, bytes: block }, sites: [site(bench, SITES.bench, labels.bench), site(clip, SITES.clip, labels.clip)] };
}
