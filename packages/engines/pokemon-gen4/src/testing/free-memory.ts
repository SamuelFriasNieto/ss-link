// Para `tools/free-memory`: comprobar en un juego de la 4.ª generación, aunque el motor aún solo lea de él, que se le puede
// pedir una función y que nadie más usa la memoria que declara libre (ADR 0028). Lee el mapa por su cuenta, con los datos
// del programa: `readField` es solo de HG/SS.
import type { Memory } from '@ss-link/core';
import type { Program } from '../game';
import { CODE_PART, findFieldPointer } from '../overworld/game-code';
import { CALLER_SIZE, freeMemory, GameCaller } from '../overworld/game-call';
import { searchBlock } from '../save-block';

/** `MapObject_GetID`: contesta el número de un personaje. Solo lee, y son dos órdenes que salen muchas veces: vale cualquiera. */
const GET_ID = 0x47706880; // ldr r0, [r0, #8]; bx lr

/** Un byte distinto en cada sitio y nunca 0: se nota tanto lo que se escribe como lo que se pone a cero. */
const markAt = (address: number) => ((address * 167 + (address >> 8)) & 0xff) || 1;

export function freeProbe(memory: Memory, region: string, program: Program, frame: () => void) {
  const { freeFrom, freeTo, ram, field, location, manager, object, task } = program;
  if (freeFrom === undefined || freeTo === undefined || !ram || !field || !location || !manager || !object || !task) throw new Error('Faltan los datos del mapa o de la memoria libre');
  const area = { freeFrom, freeTo, ram };
  const caller = new GameCaller(memory, region, area);
  const u32 = (address: number) => memory.read(region, { address, length: 4 })?.u32(address) ?? 0;
  let pointer: number | null = null;

  const running = () => {
    const view = pointer === null ? memory.read(region, CODE_PART) : null;
    pointer ??= view && findFieldPointer(view);
    const at = pointer ? u32(pointer) : 0;
    return at && u32(at + field.running) ? at : null;
  };
  const player = (at: number) => {
    const characters = u32(at + field.objects);
    const [count, first] = [u32(characters + manager.count), u32(characters + manager.objects)];
    for (let i = 0; i < count && i < (program.maxObjects ?? 64); i++) {
      const one = first + i * object.size;
      if (u32(one + object.flags) & 1 && u32(one + object.id) === program.playerId) return one;
    }
    return null;
  };

  return {
    /** Dónde está el protagonista y si el mapa está libre (sin menús, diálogos ni puertas). Null sin mapa en marcha. */
    where() {
      const at = running();
      if (!at) return null;
      const place = u32(at + field.location);
      return { map: u32(place + location.map), x: u32(place + location.x), z: u32(place + location.z), free: u32(at + field.taskman) === 0 };
    },
    /** Pide al juego el número del protagonista. Solo mira, y lo que debe contestar se sabe y no es 0. */
    ask() {
      const at = running();
      const one = at && player(at);
      if (!at || !one) throw new Error('No hay mapa en marcha');
      const code = memory.read(region, CODE_PART);
      let func = 0;
      for (let a = CODE_PART.address; code && !func && a < CODE_PART.address + CODE_PART.length; a += 4) if (code.u32(a) === GET_ID) func = a;
      if (!func) throw new Error('El juego no tiene la función que se le pide');
      if (!caller.start(u32(one + object.task), { func, args: [one] })) throw new Error('El juego no admite ahora una llamada');
      for (let i = 0; i < 60 && caller.running(); i++) frame();
      return { answer: caller.result(), expected: program.playerId };
    },
    /** El entrenador vuelve a retar, solo en la memoria. */
    unbeat(trainer: number) {
      const { varsFlags, trainerFlagBase, saveLayout } = program;
      const view = memory.read(region);
      const block = view && searchBlock(saveLayout)(view);
      if (typeof block !== 'number' || !varsFlags || trainerFlagBase === undefined) throw new Error('No se encuentra la partida');
      const flag = trainerFlagBase + trainer;
      const at = block + varsFlags.at + varsFlags.vars * 2 + (flag >> 3);
      memory.write(region, at, Uint8Array.of(memory.read(region, { address: at, length: 1 })!.raw[0] & ~(1 << (flag & 7))));
    },
    /** Llena la memoria libre, menos el sitio de `GameCaller`. `changed`: los tramos que ya no están como se dejaron. */
    fill() {
      const free = freeMemory(u32, area);
      if (!free) throw new Error('El juego no declara memoria libre');
      const [from, to] = [(free.from + 3) & ~3, (free.to - CALLER_SIZE) & ~3];
      memory.write(region, from, Uint8Array.from({ length: to - from }, (_, i) => markAt(from + i)));
      const changed = () => {
        const now = memory.read(region, { address: from, length: to - from })!.raw;
        const out: [number, number][] = [];
        for (let a = from; a < to; a += 4) {
          if ([0, 1, 2, 3].every((i) => now[a - from + i] === markAt(a + i))) continue;
          const last = out.at(-1);
          if (last?.[1] === a) last[1] = a + 4;
          else out.push([a, a + 4]);
        }
        return out;
      };
      return { from, to, changed };
    },
  };
}
