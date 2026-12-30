// Un juego de la 4.ª generación de mentira para los tests (HeartGold/SoulSilver, o el del programa que se le diga): la memoria, con su código reconocible, el mapa, los personajes y sus
// tareas. Cada `tick` es un fotograma: hace lo que haría el juego con cada personaje, y ejecuta el código que se le meta.
import { type Memory, type MemoryPart, MemoryView } from '@ss-link/core';
import { game as hgss, type Program } from '../game';
import { fakeFieldOverlay, SURF_MOUNT } from './fake-field-overlay';
import { FOLLOWER_AT, type FollowerPart, writeFakeFollowerCode } from './fake-follower';
import { runThumb } from '@ss-link/system-nds/testing';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const FIELD_CODE = 0x0203e324;
const CREATE = 0x0205e294;
const REMOVE = 0x0205e400;
const UPDATE = 0x0205f12c;
const FIELD_POINTER = 0x021d4198;
const FIELD = 0x022a0000;
const MANAGER = 0x022a1000;
const OBJECTS = 0x022a2000;
const TASKS = 0x023bc000;
const PROCESS = 0x022a0800;
const LOCATION = 0x022a0900;
const MATRIX = 0x022a0a00;
const STACK = 0x027e3000;
const TASK = 0x022a0b00;
const CAMERA = 0x022a0c00;
/** `Camera_ApplyPerspectiveType`, que lleva dónde está la matriz con la que se dibuja, y esa matriz. */
const CAMERA_CODE = 0x02023462;
export const PROJECTION = 0x021da4e4;
/** La cámara de SoulSilver España en la Ruta 29: desde dónde mira, respecto a lo que mira (el protagonista). */
const CAMERA_FROM: [number, number, number] = [0, 0x1f45ac, 0x1b845d];
const SCRIPT = { env: 0x022b0000, contexts: 0x022b0200, files: 0x022b1000, fileRoom: 0x1000 };
/** Las primeras instrucciones de la función que crea personajes: en Platino es otra (`MapObjectMan_AddMapObject`). */
const CREATE_CODE = 'b510 b086 9c08 9400 9c09 9401 9c0a 9402 2400 9403 9404 9405 f000 f803 b006 bd10';
export const CREATE_CODE_PT =
  'b5f8 b088 1c05 1c0c a800 2100 1c16 1c1f f001 fb80 990e a800 f001 fb80 990f a800 f001 fb80 a800 2100 f001 fb80 a800 2100 f001 fb80 a800 2100 f001 fb80 a800 1c39 f001 fb80 2100 a800 1c0a f001 fb81';
const PAUSED = 1 << 6;
export const FREE = { from: 0x023c00f8, to: 0x023e0000 };

/** Cuántos fotogramas dura un paso, según la orden (medido en el juego real). */
const STEP_FRAMES: [number, number][] = [
  [8, 32],
  [12, 16],
  [76, 12],
  [16, 8],
  [80, 6],
  [20, 4],
  [84, 2],
  [88, 8],
];

/** Un guion del juego en marcha: un diálogo, un cartel, una escena… */
export interface FakeScript {
  /** Su número; los de 2000 en adelante son comunes a todos los mapas. */
  number: number;
  /** El archivo de cada guion en marcha, en hexadecimal: el que empezó y los que ha llamado. */
  files: string[];
}

export interface FakeObject {
  at: number;
  id: number;
  map: number;
  sprite: number;
  x: number;
  z: number;
  facing: number;
  flags: number;
}

export class FakeGame {
  readonly ram = new Uint8Array(MAIN.size);
  private readonly dv = new DataView(this.ram.buffer);
  private readonly stack = new Map<number, number>();
  private readonly moving = new Map<number, number>();
  /** Con false, el juego no tiene sitio para otro personaje. */
  roomForMore = true;
  /** Se acaba el fotograma con el juego aún creando un personaje: crear uno en un mapa con muchos tarda. */
  whileCreating: () => void = () => undefined;
  /** Lo que cambia de un programa a otro: dónde está cada cosa del mapa, cuánto ocupa un personaje y cuántas órdenes hay. */
  private readonly off: NonNullable<Program['field']>;
  private readonly slot: number;
  private readonly commands: number;
  private readonly followMon: number | null;
  ticks = 0;

  /** `withoutFollower`: una versión en la que no aparece el código del Pokémon que sigue. `overlay`: cómo es su trozo del mapa. */
  constructor(
    readonly slots = 12,
    {
      withoutFollower,
      overlay,
      program = hgss,
      createCode,
    }: { withoutFollower?: FollowerPart; overlay?: Parameters<typeof fakeFieldOverlay>[0]; program?: Program; createCode?: string } = {},
  ) {
    this.off = program.field!;
    this.slot = program.object!.size;
    this.commands = program.commands![0];
    this.followMon = program.followMon ? this.off.followMon : null;
    this.fieldOverlay = fakeFieldOverlay(overlay);
    const code = (at: number, text: string) => text.split(' ').forEach((h, i) => this.dv.setUint16(at - MAIN.base + i * 2, parseInt(h, 16), true));
    code(FIELD_CODE, '4804 6800 6840 2800 d101 2000 4770 6940 4770 46c0');
    this.w(FIELD_CODE + 20, FIELD_POINTER);
    code(CREATE, createCode ?? (program.followMon ? CREATE_CODE : CREATE_CODE_PT));
    code(REMOVE, 'b538 1c04 f000 ff36 1c05 1c20 f001 f80c 0429 0c09 f7e2 fb2e 1c20 f7ff ffd8 bd38');
    code(CAMERA_CODE, '4809 425a 9003 1c20 f0a9 ea96 4907 2050 6fca 3544 4382 67ca 2001 7028 4804 2100 6001 b004 bd70');
    this.w(0x02023488, PROJECTION);
    this.w(0x0202348c, PROJECTION + 0x78);
    this.w(PROJECTION, 0x547c);
    this.w(PROJECTION + 20, 0x70a4);
    this.w(PROJECTION + 0xf4, 0x51);
    this.w(0x023ffda0, FREE.from);
    this.w(0x023ffdc4, FREE.to);
    if (program.followMon) writeFakeFollowerCode((at, v) => this.dv.setUint16(at - MAIN.base, v, true), this.w, { without: withoutFollower });
  }

  /** Como `FollowMon_SetObjectParams`: la especie, unos datos de tamaño (de mentira) y el variocolor en el bit 0. */
  private setParams(at: number, species: number, _form: number, shiny: number): void {
    this.w(at + 0x38, species);
    this.w(at + 0x3c, 0x100 + species);
    this.w(at + 0x40, (this.r(at + 0x40) & ~1) | (shiny ? 1 : 0));
    this.paramCalls++;
  }
  /** Cuántas veces se han puesto los datos de un Pokémon. */
  paramCalls = 0;
  /** Con qué número y qué variocolor se ha preparado el dibujo de cada personaje, la última vez. */
  readonly drawnAs = new Map<number, { id: number; shiny: boolean }>();

  r = (at: number) => this.dv.getUint32(at - MAIN.base, true);
  w = (at: number, v: number) => this.dv.setUint32(at - MAIN.base, v >>> 0, true);

  readonly memory: Memory = {
    regions: () => [MAIN],
    read: (region: string, part?: MemoryPart) => {
      if (region !== 'main') return null;
      if (!part) return new MemoryView(MAIN, this.ram.slice());
      const off = part.address - MAIN.base;
      if (off < 0 || off + part.length > MAIN.size) return null;
      return new MemoryView({ name: 'main', base: part.address, size: part.length }, this.ram.slice(off, off + part.length));
    },
    write: (region: string, address: number, bytes: Uint8Array) => {
      const off = address - MAIN.base;
      if (region !== 'main' || off < 0 || off + bytes.length > MAIN.size) return false;
      this.ram.set(bytes, off);
      return true;
    },
    writeCode: (region, pieces) => {
      this.codeWrites++;
      return pieces.every(({ address, bytes }) => this.memory.write(region, address, bytes));
    },
    checkpoint: () => {
      const then = this.ram.slice();
      return { back: () => (this.ram.set(then), true) };
    },
  };
  /** Cuántas veces se ha cambiado código: cada una para el juego un momento. */
  codeWrites = 0;

  /** El jugador aparece en un mapa. `matrix` 0 es el mapa grande de exteriores. */
  /** El trozo de la ROM con el código del mapa, que el juego carga al entrar en uno. */
  readonly fieldOverlay: ReturnType<typeof fakeFieldOverlay>;
  /** A qué personajes se les ha puesto el Pokémon de Surf (`ov01_021FE7DC`), con qué casilla, dirección y si le sigue. */
  readonly surfMounts: { at: number; x: number; z: number; facing: number; follow: number }[] = [];

  enterMap(map: number, x: number, z: number, matrix = 0): void {
    this.ram.set(this.fieldOverlay.code, this.fieldOverlay.base - MAIN.base);
    this.ram.fill(0, OBJECTS - MAIN.base, OBJECTS - MAIN.base + this.slots * this.slot);
    this.ram.fill(0, TASKS - MAIN.base, TASKS - MAIN.base + this.slots * 28);
    this.moving.clear();
    this.w(FIELD_POINTER, FIELD);
    this.w(FIELD, PROCESS);
    this.w(PROCESS + 8, 0);
    this.w(FIELD + this.off.taskman, 0);
    this.w(FIELD + this.off.location, LOCATION);
    this.w(FIELD + this.off.matrix, MATRIX);
    this.ram[MATRIX + 2 - MAIN.base] = matrix;
    this.w(FIELD + this.off.objects, MANAGER);
    this.w(FIELD + this.off.running, 1);
    this.w(FIELD + this.off.camera, CAMERA);
    [0x240, 0xfd7, 0x1555, 0x96000, 0x4b0000].forEach((v, i) => this.w(CAMERA + i * 4, v));
    this.w(CAMERA + 0x30, 0x1000);
    if (this.followMon !== null) this.ram.fill(0, FIELD + this.followMon - MAIN.base, FIELD + this.followMon + 0x20 - MAIN.base);
    this.w(MANAGER + 4, this.slots);
    this.w(MANAGER + 292, OBJECTS);
    [map, 0xffffffff, x, z, 1].forEach((v, i) => this.w(LOCATION + i * 4, v));
    this.put(255, 1, 0, x, z, 1);
    this.aim();
  }

  /** La proporción de la cámara del mapa (`fx32`). */
  get aspect(): number {
    return this.r(CAMERA + 8);
  }
  set aspect(v: number) {
    this.w(CAMERA + 8, v);
  }

  /** Una versión en la que la función de la cámara es otra. */
  eraseCameraCode(): void {
    this.w(CAMERA_CODE - 2, 0);
  }

  /** Dónde está un personaje en el mapa 3D (`fx32`): el centro de su casilla, a la altura del suelo. */
  position(at: number): [number, number, number] {
    return [0, 4, 8].map((off) => this.r(at + 0x70 + off) | 0) as [number, number, number];
  }

  private place(at: number): void {
    this.w(at + 0x70, (this.r(at + 100) * 16 + 8) * 0x1000);
    this.w(at + 0x74, 0x30000);
    this.w(at + 0x78, (this.r(at + 108) * 16 + 8) * 0x1000);
  }

  /** La cámara mira al protagonista, como en el juego. */
  private aim(): void {
    const player = this.objects().find((o) => o.id === 255);
    if (!player) return;
    const target = this.position(player.at);
    target.forEach((v, i) => {
      this.w(CAMERA + 0x20 + i * 4, v);
      this.w(CAMERA + 0x14 + i * 4, v + CAMERA_FROM[i]);
    });
  }

  /** Tu Pokémon que sigue: detrás del protagonista. `gender` 1 es hembra, como en el juego. */
  follow(species: number, { gender = 0, shiny = false, form = 0, x = this.player.x, z = this.player.z + 1 } = {}): FakeObject {
    const at = this.put(253, this.r(LOCATION), 503, x, z, 1)!;
    const f = FIELD + this.followMon!;
    this.w(f, at);
    this.w(f + 0x10, species);
    [gender, 0, 1, shiny ? 1 : 0].forEach((v, i) => (this.ram[f + 0x14 + i - MAIN.base] = v));
    this.dv.setUint16(f + 0x18 - MAIN.base, form, true);
    return this.objects().find((o) => o.at === at)!;
  }

  /** Lo que el juego dice de tu Pokémon que sigue: si está activo. */
  set followActive(on: boolean) {
    this.ram[FIELD + this.followMon! + 0x16 - MAIN.base] = on ? 1 : 0;
  }

  leaveMap(): void {
    this.w(FIELD_POINTER, 0);
  }

  /** El jugador cruza andando a la zona de al lado: el juego quita a los personajes de la otra que no sean permanentes. */
  crossTo(map: number, x: number, z: number): void {
    this.movePlayer(x, z, map);
    for (const o of this.objects()) if (o.id !== 255 && o.map !== map && !(o.flags & 0x400)) this.free(o.at);
  }

  movePlayer(x: number, z: number, map = this.r(LOCATION)): void {
    [map, 0xffffffff, x, z].forEach((v, i) => this.w(LOCATION + i * 4, v));
    this.w(this.player.at + 100, x);
    this.w(this.player.at + 108, z);
    this.place(this.player.at);
    this.aim();
  }

  /** Empieza o acaba una tarea del mapa que no es un guion: un menú, una puerta, un combate que empieza… */
  set busy(on: boolean) {
    this.ram.fill(0, TASK - MAIN.base, TASK - MAIN.base + 32);
    this.w(FIELD + 16, on ? TASK : 0);
  }

  /** Empieza un guion. Como el juego al hablar con alguien, deja quietos a todos los personajes. */
  talk({ number, files }: FakeScript): void {
    this.busy = true;
    this.w(TASK + 12, SCRIPT.env);
    this.w(TASK + 24, FIELD);
    this.ram.fill(0, SCRIPT.env - MAIN.base, SCRIPT.files + 3 * SCRIPT.fileRoom - MAIN.base);
    this.w(SCRIPT.env, 222271);
    this.w(SCRIPT.env + 8, (number << 16) | (files.length << 8));
    files.forEach((file, i) => {
      const [context, at] = [SCRIPT.contexts + i * 0x100, SCRIPT.files + 0x20 + i * SCRIPT.fileRoom];
      const bytes = file.split(' ').map((h) => parseInt(h, 16));
      this.w(SCRIPT.env + 0x38 + i * 4, context);
      this.w(context + 0x60, this.commands);
      this.w(context + 0x7c, at);
      this.w(at - 0x20, 0x5544); // el bloque de memoria donde lo carga el juego
      this.w(at - 0x1c, bytes.length + 16);
      this.ram.set(bytes, at - MAIN.base);
    });
    for (const o of this.objects()) this.w(o.at, o.flags | PAUSED);
  }

  /** Cambia una palabra del guion en marcha, para ver qué pasa si no tiene la forma esperada. */
  spoilScript(what: 'caller' | 'field' | 'check' | 'commands' | 'block' | 'size' | 'file' | 'third', value: number): void {
    const at = {
      third: SCRIPT.env + 0x38 + 8,
      caller: TASK,
      field: TASK + 24,
      check: SCRIPT.env,
      commands: SCRIPT.contexts + 0x60,
      file: SCRIPT.contexts + 0x7c,
      block: SCRIPT.files,
      size: SCRIPT.files + 4,
    };
    this.w(at[what], value);
  }

  put(id: number, map: number, sprite: number, x: number, z: number, facing: number): number | null {
    const i = Array.from({ length: this.slots }, (_, n) => n).find((n) => !(this.r(OBJECTS + n * this.slot) & 1));
    if (i === undefined || !this.roomForMore) return null;
    const at = OBJECTS + i * this.slot;
    const task = TASKS + i * 28;
    this.ram.fill(0, at - MAIN.base, at - MAIN.base + this.slot);
    for (const [off, v] of [
      [0, 0x4021],
      [8, id],
      [12, map],
      [16, sprite],
      [40, facing],
      [100, x],
      [108, z],
      [0xa4, 255],
      [0xb0, task],
      [0xb4, MANAGER],
    ])
      this.w(at + off, v);
    this.w(task + 16, at);
    this.w(task + 20, UPDATE | 1);
    this.place(at);
    this.drawnAs.set(at, { id: 0, shiny: false }); // con el mapa en marcha, el juego lo prepara al crearlo
    return at;
  }

  private free(at: number): void {
    const task = this.r(at + 0xb0);
    this.ram.fill(0, at - MAIN.base, at - MAIN.base + this.slot);
    this.ram.fill(0, task - MAIN.base, task - MAIN.base + 28);
    this.moving.delete(at);
  }

  objects(): FakeObject[] {
    return Array.from({ length: this.slots }, (_, i) => OBJECTS + i * this.slot)
      .filter((at) => this.r(at) & 1)
      .map((at) => ({
        at,
        id: this.r(at + 8),
        map: this.r(at + 12),
        sprite: this.r(at + 16),
        x: this.r(at + 100),
        z: this.r(at + 108),
        facing: this.r(at + 40),
        flags: this.r(at),
      }));
  }

  get player(): FakeObject {
    return this.objects().find((o) => o.id === 255)!;
  }

  /** Los personajes que no son del juego. */
  get friends(): FakeObject[] {
    return this.objects().filter((o) => o.id >= 232 && o.id <= 238);
  }

  /** Los Pokémon que siguen a los amigos, con sus `param` (especie, tamaño y variocolor). */
  get followers(): (FakeObject & { param: number[] })[] {
    return this.objects()
      .filter((o) => o.id >= 239 && o.id <= 245)
      .map((o) => ({ ...o, param: [0, 1, 2].map((i) => this.r(o.at + 0x38 + i * 4)) }));
  }

  /** Un fotograma del juego. */
  tick(n = 1): void {
    for (; n > 0; n--) {
      this.ticks++;
      if (!this.r(FIELD_POINTER)) continue;
      for (let i = 0; i < this.slots; i++) {
        const task = TASKS + i * 28;
        const func = this.r(task + 20);
        if (func === (UPDATE | 1)) this.update(this.r(task + 16));
        else if (func) this.run(func, task, this.r(task + 16));
      }
    }
  }

  private update(at: number): void {
    const flags = this.r(at);
    if (!(flags & 1) || !(flags & 16) || flags & 32) return;
    const order = this.r(at + 0xa4);
    const facing = order & 3;
    const left = this.moving.get(at);
    if (left === undefined) {
      this.w(at + 40, facing);
      const frames = STEP_FRAMES.find(([base]) => order >= base && order < base + 4)?.[1];
      if (frames !== undefined) {
        this.w(at + 100, this.r(at + 100) + [0, 0, -1, 1][facing]);
        this.w(at + 108, this.r(at + 108) + [-1, 1, 0, 0][facing]);
        this.place(at);
      }
      this.moving.set(at, (frames ?? 1) - 1);
    } else this.moving.set(at, left - 1);
    if (this.moving.get(at)! > 0) return;
    this.moving.delete(at);
    this.w(at, this.r(at) | 32);
    this.w(at + 0xa4, 255);
  }

  private run(func: number, task: number, data: number): void {
    const inStack = (a: number) => a > STACK - 0x400 && a <= STACK;
    const r = new Uint32Array(16);
    [r[0], r[1], r[4], r[5], r[6], r[7], r[13]] = [task, data, 41, 51, 61, 71, STACK - 64];
    const load32 = (a: number) => (inStack(a) ? (this.stack.get(a) ?? 0) : this.r(a));
    runThumb(
      {
        r,
        load16: (a) => this.dv.getUint16(a - MAIN.base, true),
        load32,
        store32: (a, v) => void (inStack(a) ? this.stack.set(a, v) : this.w(a, v)),
        calls: new Map<number, (r: Uint32Array) => number | void>([
          [CREATE, (a) => (this.whileCreating(), a[0] === MANAGER ? (this.put(0, load32(a[13] + 8), load32(a[13]), a[1], a[2], a[3]) ?? 0) : 0)],
          [REMOVE, (a) => void (this.r(a[0]) & 1 && this.free(a[0]))],
          [UPDATE, (a) => this.update(a[1])],
          [SURF_MOUNT, (a) => void this.surfMounts.push({ at: a[0], x: a[1], z: a[2], facing: a[3], follow: load32(a[13]) })],
          [FOLLOWER_AT.setParams, (a) => void (this.r(a[0]) & 1 && this.setParams(a[0], a[1], a[2], a[3]))],
          [FOLLOWER_AT.redraw, (a) => void (this.r(a[0]) & 1 && this.drawnAs.set(a[0], { id: this.r(a[0] + 8), shiny: (this.r(a[0] + 0x40) & 1) === 1 }))],
        ]),
      },
      func,
    );
  }
}
