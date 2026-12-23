// Las tres partes del código de combate del juego que reparten la experiencia, para los tests: las mismas instrucciones
// alrededor de cada punto, dentro de funciones pequeñas que se pueden llamar. Los nombres, de pret: `Task_GetExp` las dos
// primeras y `BtlCmd_CalcExpGain` la otra.
import { assemble } from '@ss-link/system-nds';

export const BATTLE_BASE = 0x02237900;

/** Lo que cambia de un programa a otro: dónde guarda cada cosa en su pila, y qué hace Repartir Experiencia. */
interface Form {
  context: number;
  amount: number;
  side: number;
  data: number;
  effect: number;
}

const source = ({ context, amount, side, data, effect }: Form): string => `
; ¿Le toca a este? (r0: su bit; r1: los datos del reparto; r2: el lado del rival, por 4)
scans:
  push {r4, r5, r6, r7, lr}
  sub sp, #0x2c
  movs r4, r1
  str r2, [sp, #${data}]
  movs r2, r0
  ldr r1, [r4, #4]
  ldr r0, [sp, #${data}]
  adds r0, r0, r1
  adds r0, #0xa4
  ldr r0, [r0]
  tst r0, r2
  bne scans_yes
  movs r0, #0
  b scans_out
  movs r0, #9
  movs r0, #9
  movs r0, #9
  movs r0, #9
  movs r0, #9
scans_yes:
  movs r0, #1
scans_out:
  add sp, #0x2c
  pop {r4, r5, r6, r7, pc}

; Cuánto le toca (r0: su bit; r1: el combate; r2: el lado del rival; r3: qué hace su objeto)
totals:
  push {r4, r5, r6, r7, lr}
  sub sp, #0x4c
  str r1, [sp, #${context}]
  str r2, [sp, #${side}]
  str r3, [sp, #0x18]
  movs r1, #0
  str r1, [sp, #${amount}]
  ldr r1, [sp, #${side}]
  lsls r2, r1, #2
  ldr r1, [sp, #${context}]
  adds r1, r1, r2
  adds r1, #0xa4
  ldr r1, [r1]
  tst r0, r1
  beq totals_shared
  ldr r0, [sp, #${context}]
  adds r0, #0x9c
  ldr r0, [r0]
  str r0, [sp, #${amount}]
totals_shared:
  ldr r0, [sp, #0x18]
  cmp r0, #${effect}
  bne totals_out
  ldr r0, [sp, #${context}]
  adds r0, #0xa0
  str r0, [sp, #${context}]
  ldr r1, [r0]
  ldr r0, [sp, #${amount}]
  adds r0, r0, r1
  str r0, [sp, #${amount}]
totals_out:
  ldr r0, [sp, #${amount}]
  add sp, #0x4c
  pop {r4, r5, r6, r7, pc}

; Cuántos llevan Repartir Experiencia (r0: qué hace su objeto; r1: cuántos iban)
counts:
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  str r1, [sp]
  cmp r0, #${effect}
  bne counts_out
  ldr r0, [sp]
  adds r0, r0, #1
  str r0, [sp]
counts_out:
  adds r0, r7, #0
  ldr r0, [sp]
  add sp, #4
  pop {r4, r5, r6, r7, pc}
`;

export const fakeBattle = assemble(source({ context: 0x24, amount: 0x38, side: 0x44, data: 0x28, effect: 0x33 }), BATTLE_BASE);
/** En Diamante, cuatro bytes antes en la pila, y el objeto es el efecto anterior. */
export const fakeDiamondBattle = assemble(source({ context: 0x20, amount: 0x34, side: 0x40, data: 0x24, effect: 0x32 }), BATTLE_BASE);
