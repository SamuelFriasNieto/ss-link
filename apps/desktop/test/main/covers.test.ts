import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { cover, MAX_COVER } from '../../src/main/covers';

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
