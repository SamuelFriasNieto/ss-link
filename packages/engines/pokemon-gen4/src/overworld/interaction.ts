import { findAlternative } from '../patterns';
import type { Memory } from '@ss-link/core';
import { assemble, CodeFinder } from '@ss-link/system-nds';
import { callTo } from '../exp-share/code';
import type { Field } from './field';
import type { MapProgram } from '../game';
import { freeMemory } from './game-call';
import { CODE_PART } from './game-code';

// sub_0203DC64 y StartMapSceneScript (pret). Solo cambian las llamadas BL
// y, en Platino, dónde está el protagonista en el mapa.
// En SoulSilver ES y EN y en Platino ES y EU, una coincidencia de cada una en el código fijo.
const FACE = [{ print: 'b538 1c0c 1c05 .... .... 6820 2800 d00b .... .... 2801 d107 .... 6821 .... .... 2801 d101 2001 bd38 2000 bd38', reads: 0 }];
const START = [{ print: 'b5f8 1c05 1c0e 1c17 .... .... 1c04 2000 9000 1c28 1c21 1c32 1c3b .... .... 4903 1c28 1c22 .... .... bdf8', reads: 0 }];

// Al volver de FieldSystem_GetFacingObject, r4 apunta al resultado y r5 al mapa.
// Si sale primero uno nuestro, busca un personaje del juego en esa casilla.
// El propio juego comprueba después la altura y el bit 19 del elegido.
// En StartMapSceneScript, r6 es el guion y r7 el personaje. Solo para el
// guion vacío de un amigo sustituimos Task_RunScripts al crear la tarea.
// Al soltarla se ejecuta el guion original, que libera su entorno como siempre.
// La espera caduca si se carga un estado sin nadie atendiendo el mapa.
// `objects` está en el mapa; `list`, en el gestor de personajes, y `size` es lo que ocupa cada uno. Un `adds` llega a 255.
const source = ({ field: { objects }, manager: { objects: list }, object: { size, x, z } }: MapProgram) => `
face:
  push {r4, r5, r6, lr}
  ldr r3, =getObject
  blx r3
  ldr r6, [r4]
  cmp r6, #0
  beq done
  ldr r0, [r6, #8]
  subs r0, #232
  cmp r0, #13
  bhi done
  ldr r0, [r5, #${objects}]
  ldr r1, [r0, #4]
  adds r0, #255
  adds r0, #${list - 255}
  ldr r0, [r0]
scan:
  cmp r1, #0
  beq done
  ldr r2, [r0]
  movs r3, #1
  tst r2, r3
  beq next
  ldr r2, [r0, #8]
  subs r2, #232
  cmp r2, #13
  bls next
  ldr r2, [r0, #${x}]
  ldr r3, [r6, #${x}]
  cmp r2, r3
  bne next
  ldr r2, [r0, #${z}]
  ldr r3, [r6, #${z}]
  cmp r2, r3
  bne next
  str r0, [r4]
  b done
next:
  adds r0, #255
  adds r0, #${size - 255}
  subs r1, #1
  b scan
done:
  pop {r4, r5, r6, pc}
start:
  cmp r6, #0
  bne launch
  cmp r7, #0
  beq launch
  ldr r3, [r7, #8]
  subs r3, #232
  cmp r3, #6
  bhi launch
  ldr r3, =box
  str r7, [r3]
  movs r1, #60
  str r1, [r3, #4]
  ldr r1, =wait
  adds r1, #1
launch:
  ldr r3, =createTask
  bx r3
wait:
  ldr r1, =box
  ldr r2, [r1, #4]
  cmp r2, #0
  beq resume
  subs r2, #1
  str r2, [r1, #4]
  movs r0, #0
  bx lr
resume:
  ldr r3, =scripts
  bx r3
`;

export interface Interaction {
  peer: string | null;
  current(field: Field): number | null;
  cancel(): void;
}

/** Solo se instala a petición del consumidor interno, con el mapa en marcha. */
export function installInteraction(memory: Memory, region: string, program: MapProgram): Interaction | null {
  const view = memory.read(region, CODE_PART);
  if (!view) return null;
  const finder = new CodeFinder(view);
  const face = findAlternative(finder, FACE)?.at ?? null;
  const start = findAlternative(finder, START)?.at ?? null;
  if (face === null || start === null) return null;
  const scripts = finder.pointerAt(start + 30);
  const free = freeMemory(address => memory.read(region, { address, length: 4 })?.u32(address) ?? null, program);
  if (!scripts || !(scripts & 1) || !view.contains(scripts) || !free) return null;
  // Por debajo del tope de nivel y los demás bloques del motor (0x7a20 desde el final) y del texto instantáneo (0x7c00).
  const box = (free.to - 0x8000) & ~15;
  if (box < free.from) return null;
  const block = memory.read(region, { address: box, length: 256 });
  if (!block) return null;
  const installed = block.u32(box + 8) === 0x4b4c4154; // TALK
  const getObject = installed ? block.u32(box + 12) : finder.callAt(face + 6);
  const createTask = installed ? block.u32(box + 16) : finder.callAt(start + 36);
  if (!getObject || !createTask || !view.contains(getObject) || !view.contains(createTask)) return null;
  const { bytes, labels } = assemble(source(program), box + 20, { box, getObject: getObject | 1, createTask: createTask | 1, scripts });
  const data = new Uint8Array(256);
  data.set(new Uint8Array(Uint32Array.of(0x4b4c4154, getObject, createTask).buffer), 8);
  data.set(bytes, 20);
  if (installed) {
    if (finder.callAt(face + 6) !== labels.face || finder.callAt(start + 36) !== labels.start || !data.every((v,i) => i < 8 || v === block.raw[i])) return null;
  } else if (block.raw.some(Boolean) || !memory.writeCode(region, [
    { address: box, bytes: data },
    { address: face + 6, bytes: callTo(face + 6, labels.face) },
    { address: start + 36, bytes: callTo(start + 36, labels.start) },
  ])) return null;

  const refresh = (frames: number) => memory.write(region, box + 4, new Uint8Array(Uint32Array.of(frames).buffer));
  return {
    peer: null,
    current(field) {
      if (!field.task) return null;
      const task = memory.read(region, { address: field.task, length: 28 });
      if (task?.u32(field.task + 4) !== labels.wait + 1 || task.u32(field.task) !== 0 || task.u32(field.task + 24) !== field.at) return null;
      const state = memory.read(region, { address: box, length: 12 });
      if (!state?.u32(box + 4) || state.u32(box + 8) !== 0x4b4c4154) return null;
      const friend = field.characters.find(c => c.at === state.u32(box) && c.id >= 232 && c.id <= 238);
      return friend && refresh(60) ? friend.id : null;
    },
    cancel() {
      this.peer = null;
      if (memory.read(region, { address: box, length: 12 })?.u32(box + 8) === 0x4b4c4154) refresh(0);
    },
  };
}