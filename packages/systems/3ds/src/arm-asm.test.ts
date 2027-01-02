import { describe, expect, test } from 'vitest';
import { assemble, callTo, jumpTo } from './arm-asm';

const hex = (bytes: Uint8Array) => [...new Uint32Array(bytes.buffer)].map((w) => w.toString(16).padStart(8, '0')).join(' ');
const ORIGIN = 0x0053bf00;
const asm = (source: string, symbols = {}) => hex(assemble(source, ORIGIN, symbols).bytes);

// Lo esperado sale de ensamblar lo mismo con keystone (github.com/keystone-engine), que en `ldrne` repite la constante.
const ALL = `
start:
  push {r0-r3, r12, lr}
  mov r4, r0
  mov r5, #0xff000
  movs r5, #0
  mvn r6, #0
  add r5, r5, #7
  add r6, r4, r5, lsl #2
  adds r6, r6, r5
  sub sp, sp, #12
  subs r6, r6, #1
  rsb r7, r6, #0
  and r7, r7, #0xff
  bic r7, r7, #3
  eor r7, r7, r6
  orr r7, r7, r6, lsr #16
  lsl r7, r7, #3
  lsr r7, r7, #4
  asr r7, r7, #5
  mul r7, r6, r5
  ldr r0, [r4]
  ldr r0, [r4, #124]
  ldr r0, [r4, #-4]
  ldr r0, [r4, r6]
  ldr r0, [r4, r6, lsl #2]
  ldrb r1, [r4, #31]
  ldrh r2, [r4, #6]
  str r0, [sp, #4095]
  strb r1, [r5, r6]
  strh r2, [r5, #-2]
  tst r0, r1
  tst r0, #0x80000000
  cmn r0, #1
  cmp r0, #0
  cmpne r0, #256
  moveq r0, #1
  addseq r0, r0, #1
  ldreq r0, [r4]
  popne {r4, pc}
  beq start
  bne far
  bhs far
  blo far
  bhi far
  bls far
  bge far
  blt far
  bgt far
  ble far
  bmi far
  bpl far
  bllt far_function
  bl far_function
  blx r3
  bxeq lr
  b start
far:
  ldr r3, =mailbox
  ldr r2, =0xffff
  ldrne r1, =mailbox ; repetida
  nop
  bx r3
  b far_function
  add sp, sp, #12
  pop {r0-r3, r12, pc}`;
const REFERENCE =
  'e92d500f e1a04000 e3a05aff e3b05000 e3e06000 e2855007 e0846105 e0966005 e24dd00c e2566001 e2667000 e20770ff e3c77003 ' +
  'e0277006 e1877826 e1a07187 e1a07227 e1a072c7 e0070596 e5940000 e594007c e5140004 e7940006 e7940106 e5d4101f e1d420b6 ' +
  'e58d0fff e7c51006 e14520b2 e1100001 e3100102 e3700001 e3500000 13500c01 03a00001 02900001 05940000 18bd8010 0affffd8 ' +
  '1a00000e 2a00000d 3a00000c 8a00000b 9a00000a aa000009 ba000008 ca000007 da000006 4a000005 5a000004 bbf08e24 ebf08e23 ' +
  'e12fff33 012fff1e eaffffc8 e59f3018 e59f2018 159f1010 e320f000 e12fff13 eaf08e1a e28dd00c e8bd900f 00661f00 0000ffff';

test('da lo mismo que un ensamblador de verdad', () => {
  expect(asm(ALL, { far_function: 0x15f860, mailbox: 0x661f00 })).toBe(REFERENCE);
});

test('carga números con decimales en los registros `s`, como keystone', () => {
  const source = 'vldr s0, [r0]\nvldr s1, [r6, #0xf4]\nvldr s0, [r6, #0xec]\nvldr s31, [sp, #-4]\nvldr s1, [r1, #1020]\nvldrne s3, [r2, #8]';
  expect(asm(source)).toBe('ed900a00 edd60a3d ed960a3b ed5dfa01 edd10aff 1dd21a02');
});

test('dice dónde queda cada etiqueta, y una constante puede ser una etiqueta', () => {
  const { bytes, labels } = assemble('one:\n bx lr\n two:\n ldr r0, =one\n bx lr', ORIGIN);
  expect(labels).toEqual({ one: ORIGIN, two: ORIGIN + 4 });
  expect(hex(bytes).split(' ').at(-1)).toBe('0053bf00');
});

test('con `.pool`, las constantes van también entre medias, y cada una usa las de delante', () => {
  expect(asm('ldr r0, =1\nbx lr\n.pool\nldr r0, =2\nbx lr')).toBe('e59f0000 e12fff1e 00000001 e59f0000 e12fff1e 00000002');
});

test('una constante puede ser negativa', () => {
  expect(asm('ldr r0, =-1\nbx lr')).toBe('e59f0000 e12fff1e ffffffff');
});

test('callTo y jumpTo dan los bytes de un salto, hacia delante y hacia atrás', () => {
  // En X e Y, el bucle del juego llama así a su función.
  expect(hex(callTo(0x106730, 0x15f860))).toBe('eb01644a');
  expect(hex(jumpTo(0x53bf00, 0x53bf00))).toBe('eafffffe');
});

describe('lo que no cabe o no se entiende falla al ensamblar, nunca dentro del juego', () => {
  test.each([
    ['una instrucción desconocida', 'svc #1'],
    ['un registro que no existe', 'mov r16, #1'],
    ['un número que no se puede escribir', 'mov r0, #257'],
    ['un número negativo', 'cmp r0, #-1'],
    ['un desplazamiento demasiado grande', 'ldr r0, [r1, #4096]'],
    ['un desplazamiento demasiado grande de media palabra', 'ldrh r0, [r1, #256]'],
    ['media palabra con el registro desplazado', 'ldrh r0, [r1, r2, lsl #1]'],
    ['un registro `s` que no existe', 'vldr s32, [r0]'],
    ['un desplazamiento demasiado grande de un número con decimales', 'vldr s0, [r0, #1024]'],
    ['un desplazamiento a medias de un número con decimales', 'vldr s0, [r0, #2]'],
    ['demasiados datos', 'cmp r0, r1, r2, r3'],
    ['datos de menos', 'add r0, r1'],
    ['una lista vacía', 'push {}'],
    ['un nombre que no existe', 'ldr r0, =nada'],
    ['una constante con un espacio', 'ldr r0, = 5'],
    ['una constante con una cuenta', 'a:\nldr r0, =a+4'],
    ['una constante de más de 32 bits', 'ldr r0, =0x100000000'],
    ['una constante negativa de más de 32 bits', 'ldr r0, =-0x80000001'],
    ['una etiqueta que no existe', 'b nada'],
    ['un desplazamiento de más de 31', 'lsl r0, r0, #32'],
  ])('%s', (_what, source) => {
    expect(() => asm(source)).toThrow(/no sé ensamblar/);
  });

  test('un salto demasiado lejano o a mitad de una instrucción', () => {
    expect(() => asm('bl lejos', { lejos: 0x0400_0000 })).toThrow(/no sé ensamblar/);
    expect(() => asm('bl thumb', { thumb: 0x0015_f861 })).toThrow(/no sé ensamblar/);
    expect(() => callTo(ORIGIN, 0x0400_0000)).toThrow(/lejos/);
  });

  test('una etiqueta repetida', () => {
    expect(() => asm('a:\nbx lr\na:\nbx lr')).toThrow(/dos veces/);
  });
});
