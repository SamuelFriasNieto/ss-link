import { isUnavailable } from '@ss-link/core';
import { INSTANT_TEXT, type InstantText } from '@ss-link/family-pokemon';
import { runThumb } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { BLOCK } from './instant-text';
import { FakeGame, sessionOf } from './test/fake-game';
import { loadVersions } from './versions';

const HEAD = [0x10, 0xb5, 0x04, 0x1c, 0x61, 0x79, 0x08, 0x48];
const COPY = [0x70, 0xb5, 0x83, 0xb0, 0x00, 0x06, 0x00, 0x0e];
const SIZE = 0x6c;
/** `ldr r1, [pc]; bx r1`, y el bloque, en Thumb. */
const JUMP = [0x00, 0x49, 0x08, 0x47, 0x01, 0xf0, 0xff, 0x08];

describe.each(loadVersions())('el texto instantáneo (INSTANT_TEXT, ADR 0068): $id', (version) => {
  const rom = (at: number) => 0x0800_0000 + at;
  const render = version.functions.renderFont;
  function start(change: (game: FakeGame) => void = () => {}) {
    const game = new FakeGame(version).cartridge();
    game.set(render, HEAD);
    game.word(render + 0x28, 0x0300_2f80);
    game.set(version.functions.copyWindow, COPY);
    game.word(rom(version.namedAt.textPrinters), 0x0202_01b0);
    change(game);
    const text = sessionOf(game).ctx.capabilities.get(INSTANT_TEXT) as InstantText;
    const read = (address: number, length: number) => [...game.memory.read('main', { address, length })!.raw];
    return { game, text, head: () => read(render, 8), block: () => read(BLOCK, SIZE) };
  }

  test('encendido, la función salta al bloque, que lleva las direcciones de este juego', () => {
    const { text, head, block } = start();
    expect(text.apply(true)).toBe(true);
    expect(head()).toEqual(JUMP);
    const view = new DataView(Uint8Array.from(block()).buffer);
    expect([0x60, 0x64, 0x68].map((at) => view.getUint32(at, true))).toEqual([0x0202_01b0, 0x0300_2f80, version.functions.copyWindow + 1]);
  });

  test('apagado, el juego hace lo suyo, y el bloque se queda para un estado guardado a mitad de él', () => {
    const { text, head, block } = start();
    expect(text.apply(false)).toBe(true);
    expect(head()).toEqual(HEAD);
    const ours = block();
    expect(ours.some((b) => b !== 0xff)).toBe(true);
    text.apply(true);
    text.apply(false);
    expect(head()).toEqual(HEAD);
    expect(block()).toEqual(ours);
  });

  test('si ya está como se pide, no se vuelve a escribir', () => {
    const { game, text } = start();
    text.apply(true);
    text.apply(true);
    expect(game.codeWrites).toBe(1);
    text.apply(false);
    text.apply(false);
    expect(game.codeWrites).toBe(2);
  });

  test('si algo no es lo del juego, no se toca nada y lo dice', () => {
    for (const change of [
      (g: FakeGame) => g.set(render, [0]),
      (g: FakeGame) => g.set(version.functions.copyWindow, [0]),
      (g: FakeGame) => g.set(BLOCK + SIZE - 1, [0]),
    ]) {
      const { game, text } = start(change);
      expect(isUnavailable(text.apply(true) as object)).toBe(true);
      expect(game.codeWrites).toBe(0);
    }
  });

  test('antes del primer fotograma no hay memoria: espera', () => {
    const { game, text, head } = start();
    game.on = false;
    expect(text.apply(true)).toBe(true);
    game.on = true;
    expect(head()).toEqual(HEAD);
    text.apply(true);
    expect(head()).toEqual(JUMP);
  });

  describe('el bloque, ejecutado', () => {
    const [PRINTERS, FONTS, DRAW] = [0x0202_01b0, 0x0202_8000, 0x0800_9000];
    /** Lo que contesta el juego por cada letra: pintada, sin nada pintado (sigue leyendo) y a la espera del botón. */
    const [PAINTED, REPEAT, WAITING] = [0, 2, 3];
    const [FONT, WINDOW, DELAY] = [3, 5, 9];

    /** Un fotograma de un texto. `answers`: lo que contesta la función de su letra cada vez; al acabarse, repite la última. */
    function frame(answers: number[], { printer = PRINTERS + 0x24, state = 0 } = {}) {
      const { game, text } = start((g) => {
        g.word(0x0300_2f80, FONTS);
        g.word(FONTS + FONT * 12, DRAW | 1);
        g.set(printer + 4, [WINDOW, FONT]);
        g.set(printer + 0x1c, [state, 0, DELAY]);
      });
      text.apply(true);
      const read = (address: number, length: number) => new DataView(game.memory.read('main', { address, length })!.raw.slice().buffer);
      const delays: number[] = [];
      const shown: number[][] = [];
      const cpu = {
        r: new Uint32Array(16),
        load16: (a: number) => read(a, 2).getUint16(0, true),
        load32: (a: number) => read(a, 4).getUint32(0, true),
        store32: (a: number, value: number) => game.word(a, value),
        calls: new Map<number, (r: Uint32Array) => number | void>([
          [
            DRAW,
            (r) => {
              expect(r[0]).toBe(printer);
              delays.push(read(printer + 0x1e, 1).getUint8(0));
              game.set(printer + 0x1e, [DELAY]);
              return answers[Math.min(delays.length, answers.length) - 1];
            },
          ],
          [version.functions.copyWindow, (r) => void shown.push([r[0], r[1]])],
        ]),
      };
      cpu.r[0] = printer;
      cpu.r[13] = 0x0300_7e04; // la GBA no pide la pila alineada a 8, y el intérprete sí: así lo está al llamar
      runThumb(cpu, render | 1, 10_000);
      return { result: cpu.r[0], delays, shown };
    }

    test('pinta sin espera hasta que el texto se para, y enseña la ventana una vez', () => {
      expect(frame([PAINTED, PAINTED, PAINTED, WAITING])).toEqual({ result: WAITING, delays: [0, 0, 0, 0], shown: [[WINDOW, 2]] });
    });

    test('si no pinta nada, no enseña la ventana', () => {
      expect(frame([WAITING])).toEqual({ result: WAITING, delays: [0], shown: [] });
    });

    test('lo que no pinta no corta el texto', () => {
      expect(frame([REPEAT, PAINTED, REPEAT, WAITING])).toEqual({ result: WAITING, delays: [0, 0, 0, 0], shown: [[WINDOW, 2]] });
    });

    test('esperando al botón o en una pausa, la espera es la del juego', () => {
      expect(frame([WAITING], { state: 1 }).delays).toEqual([DELAY]);
    });

    test('los textos que el juego ya pinta de golpe van como siempre: una letra cada vez', () => {
      expect(frame([PAINTED], { printer: PRINTERS - 0x24 })).toEqual({ result: PAINTED, delays: [DELAY], shown: [] });
    });

    test('un texto que no se acaba se corta a las 255 letras, y el juego sigue', () => {
      const { result, delays, shown } = frame([PAINTED]);
      expect([result, delays.length, shown]).toEqual([PAINTED, 255, []]);
    });
  });
});
