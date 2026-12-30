import { isUnavailable } from '@ss-link/core';
import { INSTANT_TEXT, type InstantText } from '@ss-link/family-pokemon';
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
  const render = rom(version.functions.renderFont);
  function start(change: (game: FakeGame) => void = () => {}) {
    const game = new FakeGame(version).cartridge();
    game.set(render, HEAD);
    game.word(render + 0x28, 0x0300_2f80);
    game.set(rom(version.functions.copyWindow), COPY);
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
    expect([0x60, 0x64, 0x68].map((at) => view.getUint32(at, true))).toEqual([0x0202_01b0, 0x0300_2f80, rom(version.functions.copyWindow) + 1]);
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
      (g: FakeGame) => g.set(rom(version.functions.copyWindow), [0]),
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
});
