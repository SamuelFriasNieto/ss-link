// Lo que `tools/story` necesita de cada motor para probar la historia compartida (ADR 0030, 0043 y 0053) y los guardados. La
// herramienta no sabe nada más del juego: otro motor da lo mismo con lo suyo.
import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import { dataForMatch } from '../game';
import { halfIsValid, lastHalf, lastSaved } from '../story/cartridge';
import { openBag, POCKET } from './bag';
import type { Role, SceneCase, Tile } from './data';
import { storyProgram, travel } from './map';
import { testData } from './programs';
import { bossesNamed, compareSaves, type SaveChange } from './save-diff';
import { sceneChecks } from './scenes';

/** Cómo se llega al mapa y se guarda. */
export interface Playing {
  /** Las pulsaciones que llevan del arranque al mapa, si no valen las de siempre. */
  toTheMap?: unknown;
  /** Dónde se toca «Guardar» en la pantalla de abajo; `menu`: hay que abrir antes el menú con X. Sin ello, es una opción del menú. */
  saveTouch?: { x: number; y: number; menu?: boolean };
}

/** El cartucho, para `saves`. */
export interface SavesTest extends Playing {
  /** Dónde empieza cada una de las dos copias de la partida. */
  copies: readonly number[];
  /** El juego escribe una copia en cada guardado, y luego la otra; si no, las dos. */
  alternates: boolean;
  isValid(sram: Uint8Array, copy: number): boolean;
  /** La copia del último guardado entero. */
  last(sram: Uint8Array): number | null;
  /** Dónde se guardó por última vez: «mapa: x, y». */
  place(sram: Uint8Array): string | null;
  /** Cuántas veces dice cada copia que se ha guardado. */
  counters(sram: Uint8Array): string;
}

type Checks = Pick<ReturnType<typeof sceneChecks>, 'away' | 'busy' | 'edition' | 'people' | 'reset' | 'resetTrainer' | 'setFlag' | 'setVar' | 'variable'>;

export interface StoryTest extends Playing {
  program: string;
  /** El jefe que se da si no se dice otro. */
  storyBoss: Role<{ key: string }>;
  /** Un entrenador corriente. */
  trainer: Role<{ trainer: number }>;
  outside: Role<Tile>;
  scenes: Role<SceneCase[]>;
  travel(emu: Emulator & Memory, to: Tile): void;
  /** Con el mapa en marcha. */
  checks(emu: Emulator & Memory): Checks;
  compareSaves(without: Uint8Array, given: Uint8Array, bosses: readonly string[]): SaveChange[];
  /** Lo que enseña el juego en cada bolsillo, con la mochila abierta en pantalla. Sin ello, se mira en la captura. */
  bag?(emu: Memory): Record<'items' | 'balls' | 'machines' | 'key', number[]> | null;
  /** Qué se toca, uno detrás de otro, en el menú abierto con X para ver la mochila, y cuánto se espera; sin ello, por las opciones de siempre. */
  bagTouch?: { x: number; y: number; after: number }[];
}

export function savesTest(match: EngineMatch): SavesTest {
  const { halves, cartridgeSize, footer, blockHeader, saveLayout } = dataForMatch(match);
  if (!halves || !cartridgeSize || !footer || blockHeader === undefined) throw new Error('Faltan los datos de la partida guardada');
  const cartridge = { halves, cartridgeSize, footer, blockHeader };
  const { saveTouch } = testData(match);
  return {
    ...(saveTouch ? { saveTouch } : {}),
    copies: halves,
    alternates: true,
    isValid: (sram, half) => halfIsValid(sram, half, cartridge),
    last: (sram) => lastHalf(sram, cartridge),
    place(sram) {
      const view = lastSaved(sram, cartridge);
      const l = saveLayout.location;
      return view && `${view.u32(l)}: ${view.u32(l + 8)}, ${view.u32(l + 12)}`;
    },
    counters(sram) {
      const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
      return halves
        .map((half) => {
          const end = half + cartridgeSize - footer.size;
          return [footer.count, footer.partCount].flatMap((o) => (o === undefined ? [] : dv.getUint32(end + o, true))).join('/');
        })
        .join(' y ');
    },
  };
}

export function storyTest(match: EngineMatch): StoryTest {
  const [data, program] = [testData(match), storyProgram(match)];
  const { saveTouch, storyBoss, outside, scenes, roles } = data;
  return {
    ...(saveTouch ? { saveTouch } : {}),
    program: data.program,
    storyBoss,
    outside,
    scenes,
    trainer: roles.approaching,
    travel: (emu, to) => travel(emu, program, to),
    checks: (emu) => sceneChecks(emu, program, data),
    compareSaves: (without, given, keys) => compareSaves(without, given, program, bossesNamed(program, keys)),
    bag(emu) {
      const bag = openBag(emu.read('main')!, program.tmPocket.slots);
      return bag && { items: bag(POCKET.items), balls: bag(POCKET.balls), machines: bag(POCKET.machines), key: bag(POCKET.key) };
    },
  };
}
