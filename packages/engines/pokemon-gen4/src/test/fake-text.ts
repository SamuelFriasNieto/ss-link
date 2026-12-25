// El trozo de `RunTextPrinter` que se busca, con sus llamadas, en un código por lo demás vacío.
import { fingerprint } from '@ss-link/system-nds';
import { callTo } from '../exp-share/code';
import { SHAPES } from '../instant-text/code';

export const TEXT = { at: 0x02020302, render: 0x02020358, copy: 0x0201da70 };
const BASE = 0x02000000;

/** `shape`: 0, HG/SS y Platino; 1, Diamante y Perla. */
export function fakeText(shape: 0 | 1 = 0): { base: number; code: Uint8Array } {
  const code = new Uint8Array(0x30000);
  const put = (at: number, bytes: Uint8Array) => code.set(bytes, at - BASE);
  put(TEXT.at, new Uint8Array(Uint16Array.from(fingerprint(SHAPES[shape].print), (w) => w ?? 0).buffer));
  const { call, copy } = SHAPES[shape].reads;
  put(TEXT.at + call, callTo(TEXT.at + call, TEXT.render));
  put(TEXT.at + copy, callTo(TEXT.at + copy, TEXT.copy));
  return { base: BASE, code };
}
