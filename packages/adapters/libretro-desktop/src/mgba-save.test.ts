import { expect, test } from 'vitest';
import type { LibretroCore } from './libretro';
import { MgbaSave } from './mgba-save';

/** Un cartucho de 8 bytes que, como el núcleo, descarta lo que no cabe. */
function cartridge(size = 8) {
  const ram = new Uint8Array(size).fill(0xff);
  const core = {
    memory: () => (size ? ram.slice() : null),
    writeMemory: (_id: number, data: Uint8Array) => {
      if (!size) return false;
      ram.set(data.subarray(0, size));
      return true;
    },
  };
  return { ram, save: new MgbaSave(core as unknown as LibretroCore) };
}

const bytes = (length: number, from = 1) => Uint8Array.from({ length }, (_, i) => i + from);

test('una partida que cabe justa sale igual', () => {
  const { save } = cartridge();
  expect(save.write(bytes(8))).toBe(true);
  expect(save.read()).toEqual(bytes(8));
});

test('lo que otro emulador añade detrás no llega al juego, pero sale igual, también cuando el juego guarda', () => {
  const { ram, save } = cartridge();
  expect(save.write(bytes(11))).toBe(true);
  expect(ram).toEqual(bytes(8));
  expect(save.read()).toEqual(bytes(11));
  ram[0] = 0x5a; // el juego guarda
  expect(save.read()).toEqual(Uint8Array.of(0x5a, ...bytes(10, 2)));
});

test('otra partida no hereda lo que llevaba detrás la anterior', () => {
  const { save } = cartridge();
  save.write(bytes(11));
  save.write(bytes(8));
  expect(save.read()).toEqual(bytes(8));
});

test('no cambia los bytes que le dan, ni depende de que quien los dio no los cambie', () => {
  const { save } = cartridge();
  const given = bytes(11);
  save.write(given);
  given.fill(0);
  expect(save.read()).toEqual(bytes(11));
});

test('un juego sin partida no la acepta ni la da', () => {
  const { save } = cartridge(0);
  expect(save.write(bytes(11))).toBe(false);
  expect(save.read()).toBeNull();
});
