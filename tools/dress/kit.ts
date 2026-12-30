// Investigación del #581: vestir a los amigos en X e Y con las funciones del juego que describe RE-DEX (MIT,
// github.com/Recoi1/RE-DEX, `x-field-move-models.md`). No es código de la app: llama por dirección, sin buscar huellas.
import type { Memory } from '@ss-link/core';
import { assemble, GameCaller, moduleSegment } from '@ss-link/system-3ds';
import { program } from '../../packages/engines/pokemon-gen6/src/game';
import { MapCommands } from '../../packages/engines/pokemon-gen6/src/overworld/commands';
import { type Field, readField } from '../../packages/engines/pokemon-gen6/src/overworld/field';
import { follow, modules, started } from '../../packages/engines/pokemon-gen6/src/readers';
import { texts } from '../../packages/engines/pokemon-gen6/src/texts';
import { loadVersions } from '../../packages/engines/pokemon-gen6/src/versions';
import { readMapSupport } from '../../packages/engines/pokemon-gen6/src/overworld/overworld';
import type { Game3ds } from '../n3ds/play';

export const REGION = 'main';
const CONVERT = { boy: 0x12ea10, girl: 0x12ed30 };
const REQUEST = 0x52428;
const RELEASE = 0x5250c;
const PLAYER_HEAPS = 0x5e9ee4;
const PARAM = 0x0f00_0c00;
const HEADER = 0x0f00_0b00;
const SLOTS = { at: 0x1df8, count: 20, size: 16 };
export const MODEL_SYSTEM = 0x14b0;
export const WORN = 0x998;

export interface Look {
  girl: boolean;
  words: readonly [number, number, number, number];
}
export const hex = (n: number | null) => (n === null ? '—' : `0x${n.toString(16)}`);
export const le = (text: string) => text.split(' ').map((w) => Buffer.from(w, 'hex').readUInt32LE(0)) as unknown as Look['words'];

export async function kit(game: Game3ds) {
  const memory: Memory = game.emu;
  const g = { memory, region: REGION, version: loadVersions()[0], texts: texts.es };
  const support = await readMapSupport(game.rom);
  if (!support) throw new Error('la ROM no es como se espera');
  const place = { site: g.version.loopSite, to: g.version.loopStep, block: support.block };
  const commands = MapCommands.find(memory, REGION, place);
  if (!commands) throw new Error('faltan funciones');
  const functions = (commands as unknown as { functions: Record<string, number> }).functions;
  const caller = new GameCaller(memory, REGION, place);
  const u32 = (at: number) => memory.read(REGION, { address: at, length: 4 })?.u32(at) ?? null;
  const raw = (at: number, n: number) => memory.read(REGION, { address: at, length: n })?.raw.slice() ?? null;
  const write = (at: number, bytes: Uint8Array) => {
    if (!memory.write(REGION, at, bytes)) throw new Error(`no se puede escribir en ${hex(at)}`);
  };
  const words = (...v: number[]) => new Uint8Array(Uint32Array.from(v, (x) => x >>> 0).buffer);
  const field = (): Field => {
    const f = readField(g);
    if (!f) throw new Error('no hay mapa');
    return f;
  };
  const code = () => {
    const at = modules(g).get(program.fieldModule);
    const part = at === undefined ? null : moduleSegment(memory, REGION, at, 'code');
    if (!part) throw new Error('no está DllField');
    return part.address;
  };
  const system = () => u32(field().manager + MODEL_SYSTEM)!;
  let stuck = false;
  /** Llama y espera. Si no contesta, el juego se ha parado. */
  const call = async (func: number, args: number[]): Promise<number> => {
    for (let i = 0; i < 60 && !caller.start({ func, args }); i++) await game.run(1);
    for (let i = 0; i < 240; i++) {
      await game.run(1);
      const r = caller.result();
      if (r !== null) return r;
    }
    stuck = true;
    throw new Error(`EL JUEGO SE HA PARADO en ${hex(func)}`);
  };
  /** Sigue vivo si contesta a una función que no hace nada (la de reservar, con datos imposibles, no; esta mira una casilla). */
  const alive = async () => {
    if (stuck) return false;
    for (let i = 0; i < 3; i++) if (caller.start({ func: place.to, args: [0], onlyIf: { address: place.site, value: 1 } })) break;
    await game.run(30);
    return !caller.running();
  };
  for (let i = 0; i < 200 && !commands.ready(); i++) await game.run(1);

  /** Todos los montones: lo libre y el trozo más grande. */
  const heaps = () => {
    const out = new Map<string, { free: number; largest: number }>();
    const pending: number[] = [program.map.heaps.root];
    while (pending.length) {
      const at = pending.pop()!;
      if (u32(at) !== 0x45585048) continue;
      let [free, largest] = [0, 0];
      for (let b = u32(at + 0x24)!; b; b = u32(b + 0x0c)!) {
        const n = u32(b + 4)!;
        free += n;
        largest = Math.max(largest, n);
      }
      out.set(`${hex(u32(at + 0x50))}@${hex(at)}`, { free, largest });
      for (const o of [0x0c, 0x08]) {
        const to = u32(at + o);
        if (to) pending.push(to);
      }
    }
    return out;
  };
  /** Lo libre y el trozo más grande de `0x5a`, que cuelga de otro montón y no de los de gráficos. */
  const HEAP_5A = 0x821b18c;
  const plain = () => {
    let [free, largest] = [0, 0];
    for (let b = u32(HEAP_5A + 0x24)!, n = 0; b && n < 3000; b = u32(b + 0x0c)!, n++) {
      free += u32(b + 4)!;
      largest = Math.max(largest, u32(b + 4)!);
    }
    return { free, largest };
  };
  const model = (id: number) => [...heaps()].find(([k]) => k.startsWith(`${hex(id)}@`))?.[1] ?? { free: -1, largest: -1 };
  const room = () => `14b ${model(0x14b).free}/${model(0x14b).largest} · 14c ${model(0x14c).free}/${model(0x14c).largest}`;
  const playerHeaps = () => {
    const base = u32(PLAYER_HEAPS);
    return base ? [u32(base + 0x2c), u32(base + 0x30)].map(hex).join(' ') : 'sin cargador';
  };
  const slots = () =>
    Array.from({ length: SLOTS.count }, (_, i) => {
      const r = raw(system() + SLOTS.at + i * SLOTS.size, 16)!;
      return { i, request: r[0], state: r[1], mark: r[7], boy: r[5] };
    }).filter((s) => s.request || s.state);
  const own = (): Look => {
    const at = started(g) as number;
    const data = follow(g, at + program.gameData)!;
    const status = data + program.story.blocks.trainer.memory;
    const r = raw(status, 0x40)!;
    const v = new DataView(r.buffer);
    return { girl: r[5] === 1, words: [0, 4, 8, 12].map((o) => v.getUint32(0x30 + o, true)) as unknown as Look['words'] };
  };
  /** Deja el conjunto escrito y da su dirección. `mark`: 1, las piezas del jugador; 0, las de los demás. */
  const outfit = async (look: Look, mark: number) => {
    write(PARAM + 0x50, words(...look.words));
    write(PARAM + 0x10, new Uint8Array(0x40));
    const ok = await call(look.girl ? CONVERT.girl : CONVERT.boy, [PARAM + 0x10, PARAM + 0x50]);
    write(PARAM, Uint8Array.from([0, look.girl ? 0 : 1, 0xff, mark, 0xff, 0xff, 0xff, 0xff]));
    write(PARAM + 8, words(PARAM + 0x10));
    return ok;
  };
  const request = async (look: Look, mark: number) => {
    await outfit(look, mark);
    await call(code() + REQUEST, [system(), PARAM]);
  };
  const release = async (look: Look, mark: number) => {
    await outfit(look, mark);
    await call(code() + RELEASE, [system(), PARAM]);
  };
  /** Las piezas están todas cargadas o soltadas. Da cuántos fotogramas ha tardado. */
  const loaded = async () => {
    for (let i = 0; i < 900; i += 2) {
      if (slots().every((s) => s.request === 0 && s.state === 3)) return i;
      await game.run(2);
    }
    return -1;
  };
  /** Un personaje en esa casilla, vestido. `look` null: con el modelo y el aspecto que se diga, sin conjunto. */
  const spawn = async (n: number, dx: number, dz: number, look: Look | null, mark = 0, plain = 147, asked = false) => {
    if (look && !asked) await request(look, mark);
    if (look && asked) await outfit(look, mark);
    const f = field();
    const [x, h, z] = f.player.position;
    const id = 0x8000 + n;
    const head = new Uint8Array(0x30);
    const v = new DataView(head.buffer);
    v.setUint16(0, id, true);
    v.setUint16(2, look ? (look.girl ? 1 : 2) : plain, true);
    v.setUint16(0x0a, 2000, true);
    v.setUint16(0x0c, 1, true);
    v.setUint16(0x18, 1, true);
    v.setUint16(0x1a, 1, true);
    v.setUint16(0x20, 0xffff, true);
    v.setUint16(0x28, Math.floor(x / 18) + dx, true);
    v.setUint16(0x2a, Math.floor(z / 18) + dz, true);
    v.setFloat32(0x2c, h, true);
    write(HEADER, head);
    const at = await call(functions.create, [f.manager, HEADER, f.map, look ? PARAM : 0]);
    if (!at) return 0;
    write(at + 8, words(u32(at + 8)! | 0x10_0000));
    write(at + 4, words(u32(at + 4)! | 0x140));
    return at;
  };
  /**
   * Lo mismo que hace el juego al empezar a cargar un conjunto, pero con los montones que se digan y cambiando el hueco del
   * jugador antes de que el montador lo lea: así se sabe qué es lo que decide el pelo.
   */
  const LOAD = 0x0f00_0900;
  const load = assemble(
    `
  push {r4, r5, r6, r7, r8, lr}
  mov r7, r3
  ldr r12, =begin
  blx r12
  ldr r5, =loader
  ldr r5, [r5]
  ldr r5, [r5, #60]
  mov r6, #0
  mov r8, #0
next:
  add r0, r5, r6, lsl #2
  ldr r0, [r0, #4]
  cmp r0, #0
  beq skip
  ldrb r1, [r0]
  cmp r1, #1
  bne skip
  str r7, [r0, #16]
  mov r8, r0
skip:
  add r6, r6, #1
  cmp r6, #20
  blt next
  mov r0, r8
  pop {r4, r5, r6, r7, r8, pc}`,
    LOAD,
    { begin: 0x46e834, loader: PLAYER_HEAPS },
  );
  /** Los montones que usa el mapa para la ropa: los de `[sistema+4]` y `[sistema+0xc]`. */
  const wrappers = () => [4, 0xc].map((o) => u32(system() + o)!);
  const requestWith = async (look: Look, index: number, [a, b]: readonly number[] = wrappers()) => {
    if (!memory.writeCode(REGION, [{ address: LOAD, bytes: load.bytes }])) throw new Error('no se puede escribir código');
    await outfit(look, 0);
    const free = Array.from({ length: SLOTS.count }, (_, i) => system() + SLOTS.at + i * SLOTS.size).find((at) => raw(at, 2)!.every((x) => x === 0))!;
    // El hueco lo llena la función del juego; el cargador empieza en nuestra rutina, y no en la vuelta siguiente.
    const entry = await call(LOAD, [a, b, PARAM, index]);
    await call(code() + REQUEST, [system(), PARAM]);
    return { entry, free };
  };
  /** Lo que lleva el cargador de cada conjunto: dónde está y sus primeras palabras. */
  const parts = () => {
    const list = u32(u32(PLAYER_HEAPS)! + 0x3c)!;
    return Array.from({ length: 20 }, (_, i) => u32(list + 4 + i * 4)!).filter(Boolean);
  };
  /** Pasa a la otra marca los conjuntos comunes, en los huecos y en el cargador. */
  const remark = (from: number, to: number) => {
    for (let i = 0; i < SLOTS.count; i++) {
      const at = system() + SLOTS.at + i * SLOTS.size;
      if (raw(at, 2)!.some((b) => b) && raw(at + 7, 1)![0] === from) write(at + 7, Uint8Array.of(to));
    }
    for (const at of parts()) if (raw(at + 0x17, 1)![0] === from) write(at + 0x17, Uint8Array.of(to));
  };
  /** Un amigo vestido como debe ser: se carga su ropa, se devuelve el hueco y se le crea. Los fotogramas que ha tardado. */
  const dressed = async (n: number, dx: number, dz: number, look: Look) => {
    const { entry } = await requestWith(look, 1);
    const frames = await loaded();
    if (entry) write(entry + 0x10, Uint8Array.of(255, 255, 255, 255));
    return { at: await spawn(n, dx, dz, look, 0, 0, true), frames };
  };
  const remove = (at: number) => call(functions.remove, [at]);
  const friends = () => readField(g)?.characters.filter((c) => c.id >= 0x8000 && c.id < 0x8100) ?? [];
  return {
    alive,
    call,
    code,
    commands,
    dressed,
    field,
    friends,
    functions,
    heaps,
    loaded,
    model,
    own,
    parts,
    plain,
    playerHeaps,
    raw,
    release,
    remark,
    remove,
    request,
    requestWith,
    room,
    slots,
    spawn,
    system,
    u32,
    wrappers,
    write,
  };
}
export type Kit = Awaited<ReturnType<typeof kit>>;

/** Conjuntos de verdad: los que apunta RE-DEX. */
export const LOOKS: Record<string, Look> = {
  full: { girl: false, words: le('88b91905 d0093203 11000000 00000000') },
  red: { girl: false, words: le('48640901 01cb0803 41000000 00000000') },
  girl1: { girl: true, words: le('403c2402 00201303 41052000 00000000') },
  girl3: { girl: true, words: le('c0002402 4c059002 00040000 00000000') },
};
/** El mismo con otro color de pelo y otra ropa de arriba, para tener conjuntos distintos. */
export const variant = (look: Look, n: number): Look => {
  const w = [...look.words];
  w[0] = (w[0] & ~(7 << 8)) | ((n % 5) << 8);
  w[1] = (w[1] & ~0x3f) | (1 + ((n * 5) % 35));
  return { girl: look.girl, words: w.map((x) => x >>> 0) as unknown as Look['words'] };
};
