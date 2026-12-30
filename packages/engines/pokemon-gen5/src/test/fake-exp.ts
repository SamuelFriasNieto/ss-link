// El código del combate que reparte la experiencia, de mentira: las tres huellas a la distancia del juego, sus llamadas a
// una función que no hace nada, la que da la experiencia de un nivel y la que lee un dato de un Pokémon.
import { callTo } from '@ss-link/system-nds';
import { PRINTS } from '../exp/code';

export const BATTLE_BASE = 0x021b60c0;
export const LEVEL_EXP = 0x020185a0;
export const GET_DATA = 0x02017e38;
const CODE = 0x021cb200;

/** Las mismas huellas, con lo que cambia en Negro japonés: con qué registros sigue. */
const JAPANESE = {
  clip: '.... .... 6020 1c70 0400 0c06 9807 4286 d3a5 9807 2400 2800 d913 260c 1c20',
  getData: '9001 1c30 2197 2200 2500 .... .... 2800 d008',
};
const SPANISH = {
  clip: '.... .... 6020 1c70 0400 0c06 9807 4286 d3a5 9807 2400 2800 d914 270c 1c26',
  getData: '9002 1c38 2197 2200 2400 .... .... 2800 d008',
};

export function fakeBattle({ japanese = false } = {}): { base: number; code: Uint8Array } {
  const own = japanese ? JAPANESE : SPANISH;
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
  put(CODE + 0x1d0, own.clip, 0x02018000);
  put(0x021d698a, PRINTS.levelExp.print, LEVEL_EXP);
  put(0x021cb648, own.getData, GET_DATA);
  return { base: BATTLE_BASE, code };
}
