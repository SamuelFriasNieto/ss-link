import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { cover, MAX_COVER, pictureSize } from '../../src/main/covers';

const url = 'https://example.org/game.png';
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'cover-'));
  const download = vi.fn(async () => new Response(new Uint8Array([9])));
  return {
    read: () => cover(dir, url, download, (b) => b[0] === 9),
    download,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}
test('descarga una vez y sirve la copia local sin red', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  expect(Array.from((await s.read())!)).toEqual([9]);
  expect(await s.read()).toBeTruthy();
  expect(s.download).toHaveBeenCalledTimes(1);
});
test.each(['sin red', 'demasiado grande', 'inválida'])('con fallo (%s) reintenta otro día', async (reason) => {
  const s = setup();
  try {
    s.download.mockImplementationOnce(async () => {
      if (reason === 'sin red') throw Error();
      return new Response(reason === 'inválida' ? new Uint8Array(4) : new Uint8Array(MAX_COVER + 1).fill(9));
    });
    expect(await s.read()).toBeNull();
    expect(await s.read()).toBeNull();
    expect(s.download).toHaveBeenCalledTimes(1);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 90000000);
    try {
      expect(await s.read()).toBeTruthy();
    } finally {
      clock.mockRestore();
    }
  } finally {
    s.cleanup();
  }
});

describe('el tamaño que dice la cabecera de una imagen, sin abrirla', () => {
  const png = (width: number, height: number) => {
    const b = Buffer.alloc(24);
    b.writeUInt32BE(0x89504e47, 0);
    b.writeUInt32BE(width, 16);
    b.writeUInt32BE(height, 20);
    return b;
  };
  /** Un JPEG con un bloque de datos delante y, detrás, el que lleva el tamaño. */
  const jpeg = (width: number, height: number, marker = 0xc0) => {
    const frame = Buffer.from([0xff, marker, 0, 17, 8, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    frame.writeUInt16BE(height, 5);
    frame.writeUInt16BE(width, 7);
    return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 6, 0xff, 0xc0, 1, 2]), frame]);
  };

  test('de un PNG y de un JPEG, también progresivo', () => {
    expect(pictureSize(png(384, 300))).toEqual({ width: 384, height: 300 });
    expect(pictureSize(jpeg(855, 861))).toEqual({ width: 855, height: 861 });
    expect(pictureSize(jpeg(855, 861, 0xc2))).toEqual({ width: 855, height: 861 });
  });

  test('de otra cosa, o cortada, ninguno', () => {
    const cut = jpeg(855, 861);
    for (const bytes of [
      Buffer.alloc(0),
      Buffer.from('GIF89a, que no vale aquí'),
      png(1, 1).subarray(0, 20),
      cut.subarray(0, 12),
      cut.subarray(0, 18),
      jpeg(855, 861, 0xc4),
    ])
      expect(pictureSize(bytes)).toBeNull();
  });
});
