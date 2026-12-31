// El guion del juego en marcha: un diálogo, un cartel, un entrenador que te reta… Mientras dura se puede ver a los amigos,
// salvo que el guion pueda guardar la partida: el juego guarda también a los personajes que haya (ADR 0036).
// Los nombres y la forma son los de github.com/pret/pokeheartgold (`TaskManager`, `ScriptEnvironment`, `ScriptContext`).
import type { MapProgram } from '../game';
import type { Memory, MemoryView } from '@ss-link/core';
import type { Field } from './field';

const TASK = { size: 32, caller: 0, env: 12, field: 24 };
const ENV = { size: 0x44, check: 0, number: 10, contexts: 0x38 };
const CONTEXT = { size: 0x84, commands: 0x60, file: 0x7c };
/** Lo que el juego pone delante de cada trozo de memoria que reparte: una marca y cuánto ocupa, contando lo suyo. */
const BLOCK = { before: 0x20, mark: 0x5544, size: 4, own: 16 };

/** La marca de los guiones en marcha. */
const SCRIPT_MARK = 222271;
/** El archivo de guiones más grande tiene 8728 bytes en HG/SS y 9132 en Platino. */
const MAX_FILE = 0x4000;

/**
 * Lo propio de cada programa:
 * - `commands`: cuántas órdenes pueden tener sus guiones. Con otra cantidad, los demás números podrían ser otros. Diamante
 *   España lleva una más que Perla Europa, la última: las demás son las mismas, y los archivos que guardan también (#276).
 * - `common`: los guiones comunes, un solo archivo que usan todos los mapas (la enfermera, los carteles, recibir un objeto…).
 * - `saving`: los dos comunes que guardan. Ningún otro de su archivo llega a esa parte.
 * - `saves`: las órdenes que apuntan en la partida a los personajes del mapa, tal como van en los archivos.
 * - `scriptContexts`: cuántos guiones puede haber en marcha a la vez.
 */
export type ScriptData = Pick<MapProgram, 'commands' | 'common' | 'saving' | 'saves' | 'scriptContexts'>;
/** `CallStd` a uno de los que guardan. */
const callTo = (n: number) => [0x14, 0x00, n & 0xff, n >> 8];

function contains(file: Uint8Array, orders: number[][]): boolean {
  return orders.some((order) => {
    for (let i = file.indexOf(order[0]); i >= 0; i = file.indexOf(order[0], i + 1)) if (order.every((b, j) => file[i + j] === b)) return true;
    return false;
  });
}

/**
 * ¿Es la tarea en marcha un guion que seguro que no guarda? Ante la duda, no: un menú, una puerta, un combate, un guion
 * que no tiene la forma esperada… Mira el archivo entero, no por dónde va, así que se sabe desde el primer fotograma.
 */
export function isHarmlessScript(
  memory: Memory,
  region: string,
  field: Field,
  { commands, common: COMMON, saving, saves, scriptContexts }: ScriptData,
): boolean {
  const part = (address: number, length: number): MemoryView | null => (address ? memory.read(region, { address, length }) : null);

  const task = part(field.task, TASK.size);
  if (!task || task.u32(field.task + TASK.field) !== field.at) return false;
  if (task.u32(field.task + TASK.caller) !== 0) return false; // al acabar seguiría otra tarea, que no se ha mirado
  const envAt = task.u32(field.task + TASK.env)!;
  const env = part(envAt, ENV.size);
  if (!env || env.u32(envAt + ENV.check) !== SCRIPT_MARK) return false;
  const number = env.u16(envAt + ENV.number)!;
  if (saving.includes(number)) return false;
  const callsSaving = saving.map(callTo);

  // El primero es el que empezó; los demás, guiones comunes a los que ha llamado.
  for (let i = 0; i < scriptContexts; i++) {
    const contextAt = env.u32(envAt + ENV.contexts + i * 4)!;
    if (!contextAt) continue;
    const context = part(contextAt, CONTEXT.size);
    if (!context || !commands.includes(context.u32(contextAt + CONTEXT.commands)!)) return false;
    const fileAt = context.u32(contextAt + CONTEXT.file)!;
    const block = part(fileAt && fileAt - BLOCK.before, 8);
    if (!block || block.u16(fileAt - BLOCK.before) !== BLOCK.mark) return false;
    const length = block.u32(fileAt - BLOCK.before + BLOCK.size)! - BLOCK.own;
    const file = length > 0 && length <= MAX_FILE ? part(fileAt, length) : null;
    if (!file || contains(file.raw, callsSaving)) return false;
    const common = i > 0 || (number >= COMMON.from && number < COMMON.to);
    if (!common && contains(file.raw, saves)) return false;
  }
  return true;
}
