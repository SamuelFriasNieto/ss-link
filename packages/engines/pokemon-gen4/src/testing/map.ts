import type { CapabilityRegistry, Emulator, EngineMatch, Memory } from '@ss-link/core';
import { CodeFinder, fingerprint, GameCaller } from '@ss-link/system-nds';
import { dataForMatch, hasDuo, hasMap, hasStory, type MapProgram, type StoryProgram } from '../game';
import { type CommandProgram, testCommands } from './commands';
import { watchField } from '../overworld/field-watch';
import { testData } from './programs';

/** `sub_020538C0(mapa en marcha, mapa, puerta, x, y, dirección)`: lleva al jugador a una casilla. */
const TRAVEL = fingerprint('b530 b085 1c04 9808 9100 9003 9809 2120 9004 200b 9201 9302 .... .... 1c02 2000');
/** Otra función es igual salvo por la tarea que lanza. La de esta va justo detrás de ella. */
const TRAVEL_TASK = { readAt: 26 * 2, after: 0x91 };

/** Los datos del mapa del juego que se prueba. */
export function mapProgram(match: EngineMatch): MapProgram {
  const program = dataForMatch(match);
  if (!hasMap(program)) throw new Error('Faltan los datos del mapa de ' + match.label);
  return program;
}

/** Los mismos, si además tiene los de la historia. */
export function storyProgram(match: EngineMatch): MapProgram & StoryProgram {
  const program = mapProgram(match);
  if (!hasStory(program)) throw new Error('Faltan los datos de la historia de ' + match.label);
  return program;
}

/** Los mismos, si además tiene los de los combates. */
export function commandProgram(match: EngineMatch): CommandProgram {
  const program = storyProgram(match);
  const { battleContext, battlerData } = program;
  if (!hasDuo(program) || !battleContext || !battlerData) throw new Error('Faltan los datos de los combates de ' + match.label);
  const { linkRecord } = testData(match);
  return { ...program, battleContext, battlerData, ...('ausente' in linkRecord ? {} : { linkRecord: linkRecord.first }) };
}

/** Las órdenes de `tools/duo-battle` para este juego. */
export const gameCommands = (emu: Emulator & Memory, capabilities: CapabilityRegistry, match: EngineMatch) =>
  testCommands(emu, capabilities, commandProgram(match));

export function travel(emu: Emulator & Memory, program: MapProgram, destination: { map: number; x: number; y: number; facing?: number }) {
  const field = watchField(emu, 'main', program).read();
  if (!field) throw new Error('No hay mapa en marcha');
  const code = new CodeFinder(emu.read('main')!);
  const at = code.only(TRAVEL, (a) => code.pointerAt(a + TRAVEL_TASK.readAt) === a + TRAVEL_TASK.after);
  if (at === null) throw new Error('No encuentro la función que lleva al jugador a otro mapa');
  const caller = new GameCaller(emu, 'main', program);
  const args = [field.at, destination.map, 0xffffffff, destination.x, destination.y, destination.facing ?? 0];
  if (!caller.start(field.playerTask, { func: at, args })) throw new Error('El juego no admite ahora una llamada');
  for (let i = 0; i < 60 && caller.running(); i++) emu.runFrame();
}

export function mapChecks(emu: Memory) {
  /**
   * Los personajes nuestros que hay en la memoria, con su casilla. No usa el código del motor, para no repetir sus errores: busca en toda
   * la memoria algo activo, con un número nuestro y con una tarea que le apunte.
   */
  const ours = ([from, to] = [232, 245]): { id: number; x: number; z: number; sprite: number; param: number[]; lifted: boolean }[] => {
    const view = emu.read('main')!;
    const found: { id: number; x: number; z: number; sprite: number; param: number[]; lifted: boolean }[] = [];
    for (let a = 0x02200000; a < 0x023c0000; a += 4) {
      const n = view.u32(a + 8)!;
      const task = view.u32(a + 0xb0)!;
      if (n >= from && n <= to && view.u32(a)! & 1 && view.contains(task, 28) && view.u32(task + 16) === a) {
        // `lifted`: algo lo levanta (`+0x88`), como el Pokémon de Surf, que lo pone a cero al irse.
        const lifted = [0x88, 0x8c, 0x90].some((o) => view.u32(a + o) !== 0);
        found.push({
          id: n,
          x: view.u32(a + 100)!,
          z: view.u32(a + 108)!,
          sprite: view.u32(a + 16)!,
          param: [0, 4, 8].map((o) => view.u32(a + 0x38 + o)!),
          lifted,
        });
      }
    }
    return found;
  };
  /** Amigos y sus Pokémon: todo lo nuestro. */
  const inTheGame = () => ours().length;
  const mons = () => ours([239, 245]);
  /** Nuestra función del variocolor (ADR 0049), por su marca, en la memoria libre. */
  const lookInstalled = () => {
    const view = emu.read('main')!;
    for (let a = 0x023c0000; a < 0x023e0000; a += 16) if (view.u32(a) === 0x4b4f4c53) return true;
    return false;
  };

  /** Con quién se está hablando (dónde está en la memoria), o null. Tampoco usa el código del motor. */
  const talkingTo = (): number | null => {
    const view = emu.read('main')!;
    for (let a = 0x02200000; a < 0x023c0000; a += 4) if (view.u32(a) === 222271 && view.u32(a + 0x2c)) return view.u32(a + 0x2c);
    return null;
  };
  const lift = (actor: { at: number; position: readonly number[] }) =>
    emu.write('main', actor.at + 0x74, new Uint8Array(Uint32Array.of(actor.position[1] + 0x20000).buffer));
  const saveOnTalk = (npc: number) => emu.write('main', npc + 0x20, new Uint8Array(Uint16Array.of(2006).buffer));
  return { lift, saveOnTalk, ours, inTheGame, mons, lookInstalled, talkingTo };
}
