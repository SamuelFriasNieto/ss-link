import { expect, it } from 'vitest';
import { playerScreens } from './player-screens';

import { diamondScreens, screens } from '../test/player-overlay';

it('salta las dos pantallas conservando el bloque del récord', () => {
  const overlay = screens();
  const sites = playerScreens(overlay)!;
  expect(sites.map((p) => [p.address - overlay.base, ...p.bytes])).toEqual([
    [0x26, 192, 70],
    [0x96, 192, 70],
    [0x120, 20, 224, 192, 70],
    [0x1d4, 161, 231],
  ]);
});
it('exige las cinco huellas únicas, los epílogos y las llamadas completas', () => {
  for (const at of [16, 0x80, 0x100, 0x14c, 0x1d4, 0x2f, 0x9b, 0x123]) {
    const overlay = screens();
    overlay.code[at] = 0;
    expect(playerScreens(overlay)).toBeNull();
  }
  const overlay = screens();
  overlay.code.copyWithin(0x200, 16, 48);
  expect(playerScreens(overlay)).toBeNull();
});
it('en Diamante, donde los estados salen sin cerrar nada (#275)', () => {
  const overlay = diamondScreens();
  const half = (words: Uint8Array) => [...new Uint16Array(words.slice().buffer)];
  // El último salta de cargar el otro trozo al récord (0x138) y, tras él, a la salida (0x10e).
  expect(playerScreens(overlay)!.map((p) => [p.address - overlay.base, ...half(p.bytes)])).toEqual([
    [0x1c, 0x46c0],
    [0x8c, 0x46c0],
    [0x114, 0xe010, 0x46c0],
    [0x1c0, 0xe7a5],
  ]);
  for (const at of [0x10, 0x20, 0x80, 0x90, 0x100, 0x114, 0x138, 0x1c0]) {
    const broken = diamondScreens();
    broken.code[at] ^= 0xff;
    expect(playerScreens(broken), at.toString(16)).toBeNull();
  }
});
