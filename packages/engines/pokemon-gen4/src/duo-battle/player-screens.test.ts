import { expect, it } from 'vitest';
import { playerScreens } from './player-screens';

import { screens } from '../test/player-overlay';

it('salta las dos pantallas conservando el bloque del récord', () => {
  const overlay = screens();
  const sites = playerScreens(overlay)!;
  expect(sites.map(p => [p.address - overlay.base, ...p.bytes])).toEqual([
    [0x26, 192, 70], [0x96, 192, 70], [0x120, 20, 224, 192, 70], [0x1d4, 161, 231],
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
