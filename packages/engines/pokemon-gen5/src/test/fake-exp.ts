// El código del combate que reparte la experiencia, de mentira: las tres huellas a la distancia del juego, sus llamadas a
// una función que no hace nada, la que da la experiencia de un nivel y la que lee un dato de un Pokémon.
import { callTo } from '@ss-link/system-nds';
import { PRINTS } from '../exp/code';

export const BATTLE_BASE = 0x021b60c0;
export const LEVEL_EXP = 0x020185a0;
export const GET_DATA = 0x02017e38;
const CODE = 0x021cb200;

export function fakeBattle(): { base: number; code: Uint8Array } {
  const code = new Uint8Array(0x21000);
  const put = (at: number, print: string, target: number) => {
    const halves = print.split(' ');
    for (let i = 0; i < halves.length; i++) {
      const address = at + i * 2;
      if (halves[i] === '....') {
        code.set(callTo(address, target), address - BATTLE_BASE);
        i++; // una llamada son dos
      } else code.set([parseInt(halves[i].slice(2), 16), parseInt(halves[i].slice(0, 2), 16)], address - BATTLE_BASE);
    }
  };
  put(CODE, PRINTS.count.print, 0x02018000);
  put(CODE + 0x10c, PRINTS.bench.print, 0x02018000);
  put(CODE + 0x1d0, PRINTS.clip.print, 0x02018000);
  put(0x021d698a, PRINTS.levelExp.print, LEVEL_EXP);
  put(0x021cb648, PRINTS.getData.print, GET_DATA);
  return { base: BATTLE_BASE, code };
}
