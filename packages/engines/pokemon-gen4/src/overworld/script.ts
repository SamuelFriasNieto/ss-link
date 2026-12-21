// El guion del juego en marcha: un diálogo, un cartel, un entrenador que te reta… Mientras dura se puede ver a los amigos,
// salvo que el guion pueda guardar la partida: el juego guarda también a los personajes que haya (ADR 0036).
// Los nombres y la forma son los de github.com/pret/pokeheartgold (`TaskManager`, `ScriptEnvironment`, `ScriptContext`).
import type { Memory, MemoryView } from '@ss-link/core';
import type { Field } from './field';

const TASK = { size: 32, caller: 0, env: 12, field: 24 };
const ENV = { size: 0x44, check: 0, number: 10, contexts: 0x38, maxContexts: 3 };
const CONTEXT = { size: 0x84, commands: 0x60, file: 0x7c };
/** Lo que el juego pone delante de cada trozo de memoria que reparte: una marca y cuánto ocupa, contando lo suyo. */
const BLOCK = { before: 0x20, mark: 0x5544, size: 4, own: 16 };

/** La marca de los guiones en marcha. */
const SCRIPT_MARK = 222271;
/** Cuántas órdenes tienen los guiones del juego. Con otra cantidad, los números de abajo podrían ser otros. */
const COMMANDS = 853;
/** El archivo de guiones más grande del juego tiene 8728 bytes. */
const MAX_FILE = 0x4000;

/** Los guiones comunes: un solo archivo que usan todos los mapas (la enfermera, los carteles, recibir un objeto…). */
const COMMON = { from: 2000, to: 2500 };
/** Los dos guiones comunes que guardan. Ningún otro de su archivo llega a esa parte. */
const SAVING = [2005, 2006];

/** Las órdenes que apuntan en la partida a los personajes del mapa, tal como van en los archivos. */
// prettier-ignore
const SAVES = [
  [0xfe, 0x00, 0x0c, 0x80], // SaveGameNormal: guarda; siempre deja el resultado en la misma variable
  [0x43, 0x02],             // ScrCmd_579: los copia, para que un programa aparte guarde después
];
/** `CallStd` a uno de los que guardan. */
const CALLS_SAVING = SAVING.map((n) => [0x14, 0x00, n & 0xff, n >> 8]);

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
export function isHarmlessScript(memory: Memory, region: string, field: Field): boolean {
  const part = (address: number, length: number): MemoryView | null => (address ? memory.read(region, { address, length }) : null);

  const task = part(field.task, TASK.size);
  if (!task || task.u32(field.task + TASK.field) !== field.at) return false;
  if (task.u32(field.task + TASK.caller) !== 0) return false; // al acabar seguiría otra tarea, que no se ha mirado
  const envAt = task.u32(field.task + TASK.env)!;
  const env = part(envAt, ENV.size);
  if (!env || env.u32(envAt + ENV.check) !== SCRIPT_MARK) return false;
  const number = env.u16(envAt + ENV.number)!;
  if (SAVING.includes(number)) return false;

  // El primero es el que empezó; los demás, guiones comunes a los que ha llamado.
  for (let i = 0; i < ENV.maxContexts; i++) {
    const contextAt = env.u32(envAt + ENV.contexts + i * 4)!;
    if (!contextAt) continue;
    const context = part(contextAt, CONTEXT.size);
    if (!context || context.u32(contextAt + CONTEXT.commands) !== COMMANDS) return false;
    const fileAt = context.u32(contextAt + CONTEXT.file)!;
    const block = part(fileAt && fileAt - BLOCK.before, 8);
    if (!block || block.u16(fileAt - BLOCK.before) !== BLOCK.mark) return false;
    const length = block.u32(fileAt - BLOCK.before + BLOCK.size)! - BLOCK.own;
    const file = length > 0 && length <= MAX_FILE ? part(fileAt, length) : null;
    if (!file || contains(file.raw, CALLS_SAVING)) return false;
    const common = i > 0 || (number >= COMMON.from && number < COMMON.to);
    if (!common && contains(file.raw, SAVES)) return false;
  }
  return true;
}
