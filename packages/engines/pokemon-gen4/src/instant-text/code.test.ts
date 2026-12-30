import { describe, expect, test } from 'vitest';
import { fakeText, TEXT } from '../test/fake-text';
import { runThumb } from '@ss-link/system-nds/testing';
import { BLOCK_SIZE, buildHook, DATA_AT, findText, SHAPES } from './code';

const BLOCK = 0x023d8400;
const [PRINTER, WINDOW, STACK] = [0x022c0000, 0x022d0000, 0x023ff000];
const [PRINT, FINISH, UPDATE] = [0, 1, 3];

describe.each([
  ['HG/SS y Platino', 0, 0x28, 0x2a],
  ['Diamante y Perla', 1, 0x24, 0x26],
] as const)('en %s', (_name, shape, STATE, DELAY) => {
  const rom = fakeText(shape);
  const site = findText(rom)!;

  test('encuentra la llamada que pinta y la que copia la ventana', () => {
    expect(site).toMatchObject({ at: TEXT.at + SHAPES[shape].reads.call, render: TEXT.render, copy: TEXT.copy, state: STATE, delay: DELAY });
    expect(site.game).toEqual(rom.code.slice(site.at - rom.base, site.at - rom.base + 4));
  });

  test('si no está, o está dos veces, en esta versión no se puede', () => {
    const broken = rom.code.slice();
    broken[TEXT.at - rom.base] ^= 1;
    expect(findText({ ...rom, code: broken })).toBeNull();
    expect(findText({ ...rom, code: new Uint8Array([...rom.code, ...rom.code]) })).toBeNull();
  });

  /** Un fotograma del texto. `answers`: lo que contesta el juego cada vez que se le pide pintar. */
  function frame(answers: number[], { on = true, state = 0, delay = 7 } = {}) {
    const ram = new Uint8Array(0x400000);
    const dv = new DataView(ram.buffer);
    const at = (a: number) => a - 0x02000000;
    ram.set(buildHook(site, BLOCK).block.bytes, at(BLOCK));
    dv.setUint32(at(BLOCK + DATA_AT), on ? 1 : 0, true);
    dv.setUint32(at(PRINTER + 4), WINDOW, true);
    ram[at(PRINTER + STATE)] = state;
    ram[at(PRINTER + DELAY)] = delay;
    const delays: number[] = [];
    const copied: number[] = [];
    const r = new Uint32Array(16);
    r[0] = PRINTER;
    r[13] = STACK;
    const calls = new Map<number, (r: Uint32Array) => number>([
      [
        TEXT.render,
        (regs) => {
          expect(regs[0]).toBe(PRINTER);
          delays.push(ram[at(PRINTER + DELAY)]);
          ram[at(PRINTER + DELAY)] = 7; // el juego la vuelve a poner con cada letra
          return answers[delays.length - 1] ?? PRINT;
        },
      ],
      [TEXT.copy, (regs) => (copied.push(regs[0]), 0x55)],
    ]);
    runThumb(
      { r, load16: (a) => dv.getUint16(at(a), true), load32: (a) => dv.getUint32(at(a), true), store32: (a, v) => dv.setUint32(at(a), v >>> 0, true), calls },
      BLOCK + 8,
      20_000,
    );
    return { answer: r[0], delays, copied };
  }

  test('apagado hace lo mismo que el juego: una llamada, con su espera', () => {
    expect(frame([PRINT], { on: false })).toEqual({ answer: PRINT, delays: [7], copied: [] });
    expect(frame([UPDATE], { on: false })).toEqual({ answer: UPDATE, delays: [7], copied: [] });
  });

  test('encendido pinta todas las letras sin espera, las copia una vez y contesta por qué ha parado', () => {
    expect(frame([PRINT, PRINT, PRINT, UPDATE])).toEqual({ answer: UPDATE, delays: [0, 0, 0, 0], copied: [WINDOW] });
    expect(frame([PRINT, FINISH])).toEqual({ answer: FINISH, delays: [0, 0], copied: [WINDOW] });
  });

  test('si no ha pintado nada, no copia nada', () => {
    expect(frame([UPDATE])).toEqual({ answer: UPDATE, delays: [0], copied: [] });
  });

  test('respeta las pausas del texto: solo quita la espera entre letras', () => {
    expect(frame([UPDATE], { state: 6 }).delays).toEqual([7]);
  });

  test('un texto que no acaba no cuelga el juego: sigue en el fotograma siguiente', () => {
    const { answer, delays, copied } = frame([]);
    expect([answer, delays.length, copied]).toEqual([PRINT, 255, []]); // con esa respuesta, la ventana la copia el juego
  });

  test('cabe en su sitio', () => {
    expect(buildHook(site, BLOCK).block.bytes.length).toBe(BLOCK_SIZE);
  });
});
