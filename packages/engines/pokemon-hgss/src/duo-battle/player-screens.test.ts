import { expect, it } from 'vitest';
import { playerScreens } from './player-screens';

export function screens() {
  const code = new Uint8Array(0x400);
  const put = (at: number, hex: string) => code.set(Uint8Array.from(hex.match(/../g)!, h => parseInt(h, 16)), at);
  put(0x10, 'e06a0421014207d0424962581021114202d18021084203d000f6defb002038bd');
  put(0x80, 'e06a0421014207d04a4962581021114202d18021084203d000f624fb0020f8bd');
  put(0x100, '38680421014208d0632189007a581021114202d18021084202d003b00020f0bdfdf51ff9');
  put(0x14c, '7869052840d800187844c08800040014874474000a002e00520074005200');
  put(0x1d4, '39680820084230d000243d1c201c');
  return { base: 0x02240000, code };
}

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
