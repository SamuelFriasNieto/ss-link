import { describe, expect, test } from 'vitest';
import { assemble } from './thumb-asm';

const hex = (bytes: Uint8Array) => [...new Uint16Array(bytes.buffer)].map((h) => h.toString(16).padStart(4, '0')).join(' ');
const asm = (source: string, symbols = {}) => hex(assemble(source, 0x023c1000, symbols).bytes);

// Lo esperado sale de ensamblar lo mismo con keystone (github.com/keystone-engine), salvo el nop del final: el suyo no
// existe en el procesador de la DS.
const ALL = `
  start:
    push {r4, r5, r6, r7, lr}
    sub sp, #12
    movs r4, r0
    movs r5, #200
    adds r5, #7
    adds r6, r4, #3
    adds r6, r6, r5
    subs r6, r6, r4
    subs r6, #1
    lsls r7, r6, #2
    lsrs r7, r7, #16
    muls r7, r6
    ldr r0, [r4, #124]
    ldrh r1, [r4, #6]
    ldrb r2, [r4, #31]
    str r0, [r5, #4]
    strh r1, [r5, #2]
    strb r2, [r5, #1]
    ldrb r3, [r4, r6]
    strb r3, [r5, r6]
    ldrh r3, [r4, r6]
    str r3, [r5, r6]
    ldr r3, [sp, #8]
    str r3, [sp, #4]
    tst r0, r1
    beq start
    cmp r0, #255
    bne far
    cmp r0, r1
    bhs far
    blo far
    bhi far
    bls far
    blx r3
    b start
  far:                  ; una etiqueta con comentario
    ldr r3, =send
    ldr r2, =0xFFFF
    ldr r1, =send       ; la misma constante no se repite
    bx r3
    add sp, #12
    pop {r4, r5, r6, r7, pc}`;
const REFERENCE =
  'b5f0 b083 0004 25c8 3507 1ce6 1976 1b36 3e01 00b7 0c3f 4377 6fe0 88e1 7fe2 6068 8069 706a 5da3 55ab 5ba3 51ab 9b02 9301 4208 ' +
  'd0e5 28ff d106 4288 d204 d303 d802 d901 4798 e7dc 4b03 4a03 4902 4718 b003 bdf0 46c0 7030 0203 ffff 0000';

test('da lo mismo que un ensamblador de verdad', () => {
  expect(asm(ALL, { send: 0x02037030 })).toBe(REFERENCE);
});

test('las que se añadieron después', () => {
  expect(asm('lsls r1, r3\nlsrs r2, r3')).toBe('4099 40da');
  expect(asm('orrs r2, r3\nadd r1, sp, #8')).toBe('431a a902');
  expect(asm('ands r1, r0\neors r3, r2\nbics r0, r2')).toBe('4001 4053 4390 46c0');
});

test('dice dónde queda cada etiqueta, y una constante puede ser una etiqueta', () => {
  const { bytes, labels } = assemble('one:\n bx lr\n two:\n ldr r0, =one\n bx lr', 0x02000000);
  expect(labels).toEqual({ one: 0x02000000, two: 0x02000002 });
  expect(new DataView(bytes.buffer).getUint32(bytes.length - 4, true)).toBe(0x02000000);
});

test('con `.pool`, las constantes van también entre medias, y cada una usa las de delante', () => {
  expect(asm('ldr r0, =1\nbx lr\n.pool\nldr r0, =1\nldr r1, =2\nbx lr')).toBe('4800 4770 0001 0000 4801 4902 4770 46c0 0001 0000 0002 0000');
});

test('`bl` ocupa dos instrucciones, y llama hacia delante y hacia atrás', () => {
  expect(asm('one:\nbl two\nbx lr\ntwo:\nbl one\nbx lr')).toBe('f000 f801 4770 f7ff fffb 4770');
});

describe('lo que no cabe o no se entiende falla al ensamblar, nunca dentro del juego', () => {
  test.each([
    ['una instrucción desconocida', 'svc #1'],
    ['un registro alto donde no se puede', 'movs r8, #1'],
    ['un número demasiado grande', 'movs r0, #256'],
    ['un desplazamiento que no es múltiplo', 'ldr r0, [r1, #6]'],
    ['un desplazamiento demasiado grande', 'ldrb r0, [r1, #32]'],
    ['un nombre que no existe', 'ldr r0, =nada'],
    ['una etiqueta que no existe', 'b nada'],
    ['una llamada a una etiqueta que no existe', 'bl nada'],
    ['un salto demasiado lejano', `beq fin\n${'movs r0, r0\n'.repeat(200)}fin:\nbx lr`],
  ])('%s', (_what, source) => {
    expect(() => asm(source)).toThrow(/no sé ensamblar/);
  });

  test('una etiqueta repetida', () => {
    expect(() => asm('a:\nbx lr\na:\nbx lr')).toThrow(/dos veces/);
  });
});
