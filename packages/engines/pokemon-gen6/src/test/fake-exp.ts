// La pieza del combate de X e Y, de mentira: los trozos de verdad (`DllBattle.cro`) por los que pasa la experiencia, cada uno
// convertido en una función entera para poder ejecutarlo con el intérprete de ARM.
import { assemble } from '@ss-link/system-3ds';
import { runArm } from '@ss-link/system-3ds/testing';
import type { FakeMap } from './fake-map';

const CODE = 0x0070_0180;
/** Las constantes empiezan en la página siguiente; entre medias, ceros. */
const CONSTANTS = 0x0070_1000;
const STACK = 0x0fff_0000;
/** Las del programa que saben cuánta experiencia hace falta: la que elige la curva y la que mira un nivel. */
const [CURVE, LEVEL_EXP] = [0x0016_7db0, 0x0016_7f98];
const [SERVER, SETUP, TEAM, MONS, TABLE] = [0x0900_0000, 0x0900_1000, 0x0900_2000, 0x0900_3000, 0x0900_8000];
const [ROW, MON] = [20, 0x200];

// `share`: (tabla, base, combate, lo que lleva). `deliver`: (servidor, equipo, tabla). `grow`: solo está para leer a quién llama.
const SOURCE = `
share:
  push {r4, r5, r6, r7, r8, r9, r10, r11, lr}
  sub sp, sp, #0x44
  mov r11, r0
  mov r10, r1
  mov r0, r2
  mov r8, r3
  mov r4, #1
  mov r12, #0
  lsr r1, r10, #1
  str r1, [sp, #0x30]
  ldrb r0, [r0, #0x8c]
  cmp r0, #0
  beq fought
  ldr r8, [sp, #0x30]
  mov r12, #1
  cmp r8, #0
  moveq r8, #1
  b write
fought:
  cmp r8, #0
  beq next
write:
  add r0, r4, r4, lsl #2
  add r1, r11, r0, lsl #2
  str r8, [r11, r0, lsl #2]
  strb r12, [r1, #0x11]
next:
  add sp, sp, #0x44
  pop {r4, r5, r6, r7, r8, r9, r10, r11, pc}
deliver:
  push {r4, r5, r6, r7, r8, r9, r10, r11, lr}
  sub sp, sp, #0x4c
  mov r7, r1
  mov r6, r2
  mov r11, r0
  mov r0, #0
  mov r4, r0
  mov r10, r0
  add r0, r4, r10
  add sp, sp, #0x4c
  pop {r4, r5, r6, r7, r8, r9, r10, r11, pc}
grow:
  ldrh r0, [r4, #0xc]
  ldrb r1, [r4, #0x153]
  and r9, r2, #0xff
  bl curve
  mov r0, r9
  bl level
  cmp r8, r0
curve:
  nop
  nop
level:
  nop
  nop`;

const built = assemble(SOURCE, CODE);
const code = built.bytes.slice();
const view = new DataView(code.buffer);
for (const [label, to] of [
  ['curve', CURVE],
  ['level', LEVEL_EXP],
] as const) {
  view.setUint32(built.labels[label] - CODE, 0xe51ff004, true); // ldr pc, [pc, #-4]
  view.setUint32(built.labels[label] - CODE + 4, to, true);
}

/** Uno del equipo en el combate, y en `gains` lo que le toca de los rivales caídos. */
export interface Mon {
  level?: number;
  exp?: number;
  form?: number;
  gains?: number;
  missing?: boolean;
}

/** Empieza un combate: el juego carga la pieza, limpia. */
export function loadBattle(game: FakeMap, { code: bytes = code, constants = CONSTANTS }: { code?: Uint8Array; constants?: number } = {}): void {
  game.modules('DllBattle');
  const table = 0x006a_5300;
  [CODE, bytes.length, constants, 0x100].forEach((v, i) => game.w32(table + i * 4 + (i > 1 ? 4 : 0), v));
  game.put(CODE, new Uint8Array(CONSTANTS - CODE));
  game.put(CODE, bytes);
  [SERVER, SETUP, TEAM, TABLE, ...Array.from({ length: 4 }, (_, i) => MONS + i * 0x1000)].forEach((at) => game.put(at, new Uint8Array(0x1000)));
  game.put(STACK - 0x1000, new Uint8Array(0x2000));
}
export const leaveBattle = (game: FakeMap) => game.modules('DllField');
/** El código del juego tal cual, y con algo cambiado. */
export const battleCode = (change: (bytes: Uint8Array) => void = () => {}): Uint8Array => {
  const copy = code.slice();
  change(copy);
  return copy;
};
export const padding = CODE + code.length;
export const isClean = (game: FakeMap): boolean => game.bytes(CODE, code.length).every((b, i) => b === code[i]);

function call(game: FakeMap, label: string, args: readonly number[], asked: number[][] = []): void {
  const r = new Uint32Array(16);
  r.set(args);
  r[13] = STACK;
  let curve: number[] = [];
  runArm(
    {
      r,
      load32: game.r32,
      store32: game.w32,
      calls: new Map<number, (q: Uint32Array) => number | void>([
        [CURVE, (q) => void (curve = [q[0], q[1]])],
        [LEVEL_EXP, (q) => (asked.push([...curve, q[0]]), q[0] ** 3 + curve[1])], // una curva cualquiera
      ]),
    },
    built.labels[label],
  );
  // Lo que el juego pone a cero al empezar la entrega.
  if (label === 'deliver' && r[0] !== 0) throw new Error('la entrega no empieza de cero');
}

/** Lo que apunta el juego para el segundo del equipo por un rival que vale `base`. `fought`: lo suyo, si luchó. `item`: el Repartir Exp. */
export function shareOf(game: FakeMap, base: number, { fought = 0, item = false } = {}): { gains: number; bench: boolean } {
  game.put(TABLE, new Uint8Array(ROW * 6));
  game.put(SETUP + 0x8c, [Number(item)]);
  call(game, 'share', [TABLE, base, SETUP, fought]);
  return { gains: game.r32(TABLE + ROW), bench: game.bytes(TABLE + ROW + 0x11, 1)[0] === 1 };
}

/** Lo que se entrega a cada uno, y con qué se ha preguntado por la experiencia de un nivel: especie, forma y nivel. */
export function deliver(game: FakeMap, mons: readonly Mon[]): { gains: number[]; asked: number[][] } {
  mons.forEach(({ level = 10, exp = 1000, form = 0, gains = 0, missing }, i) => {
    const at = MONS + i * MON;
    game.w32(TEAM + i * 4, missing ? 0 : at);
    game.w32(at + 0x08, exp);
    game.w16(at + 0x0c, 650 + i);
    game.put(at + 0x18, [level]);
    game.put(at + 0x153, [form]);
    game.w32(TABLE + i * ROW, gains);
    game.w32(TABLE + i * ROW + 4, 0x0707_0701); // los puntos de esfuerzo no se tocan
  });
  game.put(TEAM + 0x18, [mons.length]);
  const asked: number[][] = [];
  call(game, 'deliver', [SERVER, TEAM, TABLE], asked);
  if (mons.some((_, i) => game.r32(TABLE + i * ROW + 4) !== 0x0707_0701)) throw new Error('ha tocado lo demás de la tabla');
  return { gains: mons.map((_, i) => game.r32(TABLE + i * ROW)), asked };
}
