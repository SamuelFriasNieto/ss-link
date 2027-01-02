// Una Esmeralda de mentira con el mapa en marcha: sus personajes, la ROM con las funciones que se cambian y dos rutas que se
// tocan. `step` hace un fotograma ejecutando de verdad nuestro código; lo que hace el juego se imita en `calls`.
import { type Cpu, runThumb } from '@ss-link/system-nds/testing';
import { COPIES, FINGERPRINTS, fingerprint, FIRST_ID } from '../overworld/code';
import { PRINTS as DUO } from '../duo-battle/program';
import { PRINTS as EXP } from '../exp/code';
import { HEAL } from '../party-care';
import { type GameFunction, MAP_FUNCTIONS, type MapFunction, type GameVersion } from '../versions';
import { BLOCK1, FakeGame } from './fake-game';

const ROM = 0x0800_0000;
const [GRAPHICS, COLORS, GROUPS] = [0x0850_0000, 0x0851_0000, 0x0852_0000];
const OBJECT = 0x24;
const SPRITE = 0x44;
/** Las rutas de prueba, por su grupo y su número: la 1 está encima de la 2, corrida cuatro casillas; el 3 es un interior y el 4, submarino. La 5 toca a las dos por la derecha, y no cierra: por la 2 cae en otro sitio que por la 1. */
export const MAP = { north: 0x0001, south: 0x0002, inside: 0x0003, deep: 0x0004, east: 0x0005 };
export const SIZE = { width: 20, height: 30 };
export const SHIFT = 4;

/** Las tablas de órdenes y de guiones del combate, y la función y el sitio de ella que dice dónde está cada una. */
const TABLES: Partial<Record<GameFunction, readonly [at: number, to: number]>> = {
  partnerRun: [0x44, 0x0870_0000],
  opponentRun: [0x44, 0x0870_1000],
  playerRun: [0x44, 0x0870_3000],
  faintedActions: [0x44, 0x0870_4000],
  throwBall: [0x2b4, 0x0870_5000],
  runScript: [0x24, 0x0870_2000],
  rivalRun: [0x44, 0x0870_6000],
  battleWon: [0x5c, 0x0870_7000],
  drawScene: [0x10c, 0x0860_0000], // el sitio de `namedAt.trainers`
};
/** Código inventado con esa huella: los dos últimos números se buscan para que salga. */
function forge(size: number, hash: number, table?: readonly [at: number, to: number]): Uint8Array {
  const half = new Uint16Array(size >> 1).fill(0x46c0);
  if (table) half.fill(1, table[0] >> 1, (table[0] >> 1) + 2); // un puntero a la ROM no cuenta en la huella
  const inverse = 0x359c_449b; // de 0x01000193, módulo 2^32
  for (let seed = 0; seed < 64; seed++) {
    half[0] = 0x2000 + seed;
    let h = 0x811c_9dc5;
    for (const w of half.subarray(0, -2)) h = Math.imul(h ^ w, 0x0100_0193) >>> 0;
    const want = Math.imul(hash, inverse) >>> 0;
    for (let w = 0; w < 0x10000; w++) {
      const mixed = Math.imul(h ^ w, 0x0100_0193) >>> 0;
      if (mixed >>> 16 !== want >>> 16) continue;
      [half[half.length - 2], half[half.length - 1]] = [w, (mixed ^ want) & 0xffff];
      const out = new Uint8Array(half.buffer.slice(0));
      if (table) new DataView(out.buffer).setUint32(...table, true);
      if (fingerprint(out) === hash) return out;
    }
  }
  throw new Error('no sale');
}
let forged: Map<GameFunction, Uint8Array> | null = null;
const functionBytes = () =>
  (forged ??= new Map<GameFunction, Uint8Array>([
    ...MAP_FUNCTIONS.map((name) => [name, forge(...FINGERPRINTS[name])] as const),
    ['healParty', forge(HEAL.size, HEAL.hash)],
    ['getExp', forge(...EXP.getExp)],
    ['getMonData', forge(...EXP.getMonData)],
    ...(Object.entries(DUO) as [GameFunction, readonly [number, number]][]).map(([name, print]) => [name, forge(...print, TABLES[name])] as const),
  ]));

export interface Person {
  id: number;
  graphic?: number;
  x: number;
  y: number;
  height?: number;
  facing?: number;
}

export class FakeMap extends FakeGame {
  /** Las llamadas que han llegado al juego. */
  readonly made: string[] = [];
  /** Las que se imitan. */
  readonly calls: Cpu['calls'] = new Map();

  /** Las teclas que le han llegado al juego en el último fotograma: las nuevas y las pulsadas. */
  keys: [fresh: number, held: number] = [0, 0];
  /** Lo que hace el juego con ellas. */
  onKeys: () => void = () => {};

  constructor(version?: GameVersion) {
    super(version);
    this.zones.push({ base: ROM, data: new Uint8Array(0x100_0000).fill(0xff) });
    for (const [name, bytes] of functionBytes()) this.set(this.version.functions[name], bytes);
    this.tables();
    const { functions } = this.version;
    const on = (name: GameFunction, does: (r: Uint32Array) => number | void) =>
      this.calls.set(functions[name], (r) => {
        if (name !== 'fieldStep') this.made.push(name);
        return does(r) ?? 0;
      });
    on('fieldStep', (r) => {
      this.keys = [r[0], r[1]];
      this.onKeys();
    });
    on('spawn', (r) => {
      const [id, height] = [r[2], this.u32(r[13] + 4)];
      const slot = Array.from({ length: 16 }, (_, i) => i).find((i) => !(this.object(i)[0] & 1));
      if (slot === undefined) return 16;
      this.person(slot, {
        id,
        graphic: r[0],
        x: ((r[3] << 16) >> 16) - 7,
        y: ((this.u32(r[13]) << 16) >> 16) - 7,
        height,
        facing: { 8: 1, 7: 2, 9: 3, 10: 4 }[r[1]],
      });
      return slot;
    });
    on('remove', (r) => this.set(r[0], [0]));
    on('surfMount', () => this.mount(5, this.u32(this.version.effectArguments + 8)));
    on('destroySprite', (r) => this.set(r[0] + 0x3e, [0]));
    on('tintPalette', () => {});
    on('healParty', () => {});
    this.playing(0, MAP.north & 0xff, 10, 10);
    this.word(this.version.main + 4, functions.fieldScreen | 1);
    this.set(this.version.avatar, [0x21, 0, 0, 0, 0, 0, 0, 0]);
    this.person(0, { id: 0xff, graphic: 0, x: 10, y: 10 });
    this.set(this.version.objects + 2, [1]);
  }

  u32 = (address: number) => this.memory.read('main', { address, length: 4 })!.u32(address)!;
  object = (slot: number) => this.memory.read('main', { address: this.version.objects + slot * OBJECT, length: OBJECT })!.raw;
  ids = () =>
    Array.from({ length: 16 }, (_, i) => this.object(i))
      .filter((o) => o[0] & 1)
      .map((o) => o[8]);
  friends = () => this.ids().filter((id) => id >= FIRST_ID && id < FIRST_ID + 7);
  slotOf = (id: number) => Array.from({ length: 16 }, (_, i) => i).find((i) => this.object(i)[0] & 1 && this.object(i)[8] === id)!;

  person(slot: number, { id, graphic = 5, x, y, height = 3, facing = 1 }: Person): void {
    const at = this.version.objects + slot * OBJECT;
    const place = new Uint8Array(Int16Array.of(x + 7, y + 7, x + 7, y + 7).buffer);
    this.set(at, new Uint8Array(OBJECT));
    this.set(at, [1]);
    this.set(at + 4, [slot, graphic]);
    this.set(at + 8, [id, 1, 0, (height << 4) | height]);
    this.set(at + 0x10, place);
    this.set(at + 0x18, [(facing << 4) | facing]);
    // Su dibujo, de 16×32, que se mueve con la cámara.
    this.set(this.version.sprites + slot * SPRITE + 0x28, [-8, -16]);
    this.set(this.version.sprites + slot * SPRITE + 0x3e, [3]);
  }

  /** Mueve al jugador a ese mapa y esa casilla. */
  move(map: number, x: number, y: number): void {
    this.place(BLOCK1, map >> 8, map & 0xff, x, y);
    this.set(this.version.objects + 0x10, new Uint8Array(Int16Array.of(x + 7, y + 7, x + 7, y + 7).buffer));
  }

  mount(sprite: number, rider: number): void {
    const at = this.version.sprites + (16 + sprite) * SPRITE;
    this.set(at, new Uint8Array(SPRITE));
    this.word(at + 0x1c, this.version.functions.updateSurfMount | 1);
    this.set(at + 0x32, [rider, 0]);
    this.set(at + 0x3e, [3]);
  }

  /** El personaje termina lo que se le mandó, y deja la orden que era. */
  finish(id: number): number {
    const at = this.version.objects + this.slotOf(id) * OBJECT;
    const { 0: flags, 0x1c: order } = this.object(this.slotOf(id));
    this.set(at, [flags | 0x80]);
    return flags & 0x40 && !(flags & 0x80) ? order : -1;
  }

  cpu(): Cpu {
    const r = new Uint32Array(16);
    r[13] = 0x0300_7f00;
    return {
      r,
      calls: this.calls,
      load16: (a) => (this.u32(a & ~3) >>> ((a & 2) * 8)) & 0xffff,
      load32: this.u32,
      store32: (a, v) => this.word(a, v),
    };
  }

  /** Llama a una función del juego que hemos cambiado, y da lo que contesta. */
  run(name: MapFunction, ...args: number[]): number {
    const cpu = this.cpu();
    cpu.r.set(args);
    runThumb(cpu, this.version.functions[name] | 1, 5000);
    return cpu.r[0];
  }

  /** Un fotograma del mapa, con esas teclas recién pulsadas. */
  step(keys = 0): void {
    this.set(this.version.main + 0x2c, new Uint8Array(Uint16Array.of(keys, keys).buffer));
    this.run('fieldRoutine');
  }

  private tables(): void {
    const { namedAt } = this.version;
    this.word(ROM + namedAt.graphics, GRAPHICS);
    for (const graphic of [...COPIES.boy.of, ...COPIES.girl.of]) {
      this.word(GRAPHICS + graphic * 4, GRAPHICS + 0x1000 + graphic * 0x24);
      this.set(GRAPHICS + 0x1000 + graphic * 0x24, new Uint8Array(0x24).fill(graphic));
    }
    this.word(ROM + namedAt.objectPalettes, COLORS);
    [0x1103, 0x1100, 0x1110].forEach((tag, i) => {
      this.word(COLORS + i * 8, COLORS + 0x100 + i * 0x20);
      this.word(COLORS + i * 8 + 4, tag);
      this.set(COLORS + 0x100 + i * 0x20, new Uint8Array(0x20).fill(0x10 + i));
    });
    this.word(ROM + namedAt.maps, GROUPS);
    this.word(GROUPS, GROUPS + 0x100);
    const map = (id: number, kind: number, beside: readonly (readonly [side: number, offset: number, to: number])[]) => {
      const at = GROUPS + 0x1000 * id;
      this.word(GROUPS + 0x100 + id * 4, at);
      this.word(at, at + 0x40);
      this.word(at + 0x0c, beside.length ? at + 0x60 : 0);
      this.set(at + 0x17, [kind]);
      this.word(at + 0x40, SIZE.width);
      this.word(at + 0x44, SIZE.height);
      this.word(at + 0x60, beside.length);
      this.word(at + 0x64, at + 0x80);
      beside.forEach(([side, offset, to], i) => {
        this.set(at + 0x80 + i * 12, new Uint8Array(Int32Array.of(side, offset, 0).buffer));
        this.set(at + 0x88 + i * 12, [to >> 8, to & 0xff]);
      });
    };
    map(MAP.north, 3, [
      [1, -SHIFT, MAP.south],
      [5, 0, MAP.deep],
      [4, 0, MAP.east],
    ]);
    map(MAP.south, 3, [
      [2, SHIFT, MAP.north],
      [4, -28, MAP.east],
    ]);
    map(MAP.east, 3, [
      [3, 0, MAP.north],
      [3, 28, MAP.south],
    ]);
    map(MAP.inside, 8, []);
    map(MAP.deep, 5, []);
  }
}
