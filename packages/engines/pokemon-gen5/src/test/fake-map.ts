// El mapa en marcha de Blanco y Negro, de mentira: sus personajes, sus tareas y las funciones que se le piden. Cada `tick`
// es un fotograma y ejecuta de verdad el código que se meta en una tarea.
import { type Memory, type MemoryPart, MemoryView } from '@ss-link/core';
import { runThumb } from '@ss-link/system-nds/testing';
import { program } from '../game';
import { loadVersions } from '../versions';

const BASE = 0x02000000;
const SIZE = 0x400000;
const GAME = 0x0224f70c;
const DATA = 0x02250000;
const FIELD = 0x02300000;
const CAMERA = 0x02301000;
const MODE = 0x02302000;
const EFFECTS = 0x02303000;
const EFFECT_LIST = 0x02303100;
const EFFECT = 0xd4;
const MANAGER = 0x02252130;
const ACTORS = 0x02252200;
const TASKS = 0x02260000;
const STACK = 0x027e3000;
export const CODE = {
  create: 0x0216ce10,
  remove: 0x0216cedc,
  mount: 0x021acaf8,
  draw: 0x021acf98,
  place: 0x021acc70,
  drop: 0x021ac114,
  talk: 0x02158728,
  heal: 0x0201ba50,
};
const SCRIPT = 0x0215889c;
const EVENT = 0x02290000;
/** El que abre un guion a la mitad, un momento. Mientras, es el que está en marcha, y dice de quién es. */
const CHILD = 0x02291000;
const HEAP = 0x15;
/** Lo que lleva los botones, y dónde están. */
const [BUTTONS, KEYS] = [0x02215f0c, 0x02215f7c];
const UPDATE = 0x0216d358;
export const FREE = { from: 0x023b47b0, to: 0x023e0000 };
const HEADS: [number, string][] = [
  [CODE.create, 'b508 2300 f000 f802 bd08 0000 b5f0 b089 1c07 1c0d 1c14 a800 2100 2224 1c1e f000 f801 a90e 880a a800'],
  [CODE.remove, 'b510 1c04 f000 f801 f000 f801 2801 d102 1c20 f000 f801 1c20 2102 f000 f801 2800 d005 1c20 f000 f801 1c20 f000 f801'],
  [CODE.mount, 'b5f0 b089 1c0e 1c1c 2103 1c07 1c15 f000 f801 9002 1c20 9403 f000 f801 a902 8108 1c20 f000 f801 a902 8148 1c08 8186 aa06'],
  [CODE.draw, 'b538 1c0c 69e0 6800 f000 f801 8b21 1c05 f000 f801 3454 8821 1c28 f000 f801 bd38 b5f8 b08c 1c07 1c0d'],
  [CODE.drop, 'b510 1c04 d00c 1c22 32c0 1c21 6812 3118 4790 1c20 30d0 6800 f000 f801 2000 6020'],
  [CODE.talk, 'b538 1c0d 1c14 2100 9100 1c19 1c2a 1c23 f000 f8d2 bd38'],
  [CODE.heal, 'b5f8 1c07 f7ff ffe5 1c06 2500 2e00 dd10 1c38 1c29 f7ff ffe0 21a9 2200 1c04 f001 fa2e 2800 d002 1c20 f002 f801 1c6d 42b5 dbee bdf8'],
  [CODE.place, 'b5f0 b09d 4b40 1c0c 9000 aa17 210c 8818 1c9b 8010 1c92 1e49 d1f9 89a0 2606 1c07 4377 a817'],
];
const TILE = 0x10000;
export const MARKS = { noCollision: 0x80, stays: 0x20, unsaved: 0x100000, unpaused: 0x80000 };

export interface FakeActor {
  at: number;
  uid: number;
  zone: number;
  sprite: number;
  script: number;
  facing: number;
  x: number;
  z: number;
  height: number;
  /** En casillas, con decimales. */
  position: [number, number, number];
  step: number;
  marks: number;
  more: number;
}

export class FakeMap {
  readonly raw = new Uint8Array(SIZE);
  private readonly dv = new DataView(this.raw.buffer);
  private readonly stack = new Map<number, number>();
  roomForMore = true;
  /** Lo que ha dibujado el juego: cada Pokémon de Surf, y si antes se ha puesto el modelo en su sitio. */
  drawn: { effect: number; placed: boolean }[] = [];
  created = 0;
  /** Lo que contesta la función que crea el evento de hablar. */
  talkGives = (event: number) => event;
  /** Los equipos que ha curado el juego: dónde estaban. */
  healed: number[] = [];
  /** Los guiones que han acabado: cuál y de quién. */
  said: { script: number; uid: number }[] = [];
  /** Lo que ve el juego al mirar los botones, un fotograma después. */
  private aPressed = 0;
  /** Los fotogramas que sigue con la A pulsada. */
  private aHeld = 0;

  constructor(readonly version = loadVersions()[0]) {
    this.w(version.buttonsPointer, BUTTONS);
    this.w(BUTTONS, KEYS);
    this.w(version.gamePointer, GAME);
    this.w(GAME + program.data, DATA);
    this.w(DATA + program.map.manager, MANAGER);
    this.w16(MANAGER + 4, 64);
    this.w(MANAGER + 0x18, ACTORS);
    this.w(program.map.freeFrom, FREE.from);
    this.w(program.map.freeTo, FREE.to);
    this.w(EFFECTS + 0x20, EFFECT_LIST);
    this.w(EFFECT_LIST, 6);
    this.w(EFFECT_LIST + 8, EFFECT_LIST + 0x10);
    for (const [at, code] of HEADS) new Uint16Array(this.raw.buffer, at - BASE).set(code.split(' ').map((h) => parseInt(h, 16)));
  }

  r = (a: number) => this.dv.getUint32(a - BASE, true);
  w = (a: number, v: number) => this.dv.setUint32(a - BASE, v, true);
  r16 = (a: number) => this.dv.getUint16(a - BASE, true);
  w16 = (a: number, v: number) => this.dv.setUint16(a - BASE, v, true);

  readonly memory = {
    regions: () => [{ name: 'main', base: BASE, size: SIZE }],
    read: (_: string, part?: MemoryPart) => {
      const { address, length } = part ?? { address: BASE, length: SIZE };
      if (address < BASE || address + length > BASE + SIZE) return null;
      return new MemoryView({ name: 'main', base: address, size: length }, this.raw.slice(address - BASE, address - BASE + length));
    },
    write: (_: string, address: number, bytes: Uint8Array) => (this.raw.set(bytes, address - BASE), true),
  } as unknown as Memory;

  holdA = (held: boolean) => this.w16(KEYS + 0x0c, Number(held));

  /** Llega a un mapa. `kind`: 0, por casillas; 1, por raíles. */
  enter(zone: number, x: number, z: number, { kind = 0, height = 0 } = {}): void {
    for (const a of this.actors) this.w(a.at, 0);
    this.w(GAME + program.map.running, FIELD);
    this.w(FIELD + program.map.camera, CAMERA);
    this.w(FIELD + program.map.effects, EFFECTS);
    this.w(FIELD + program.map.kind, MODE);
    this.w(MODE, kind);
    this.w16(FIELD, HEAP);
    this.put({ uid: 0xff, sprite: 1, x, z, zone, height, marks: MARKS.stays | (kind ? 0x2000 : 0) });
    this.put({ uid: 3, sprite: 40, x: x + 5, z, zone });
    const [tx, ty, tz] = this.player.position.map((v) => v * TILE);
    [0x240, 0xfd7, 0x1555].forEach((v, i) => this.w(CAMERA + 4 + i * 4, v));
    this.w(CAMERA + 0x14, 0x96000);
    [tx, ty + 0x1f45ac, tz + 0x1b845d].forEach((v, i) => this.w(CAMERA + 0x20 + i * 4, v));
    this.w(CAMERA + 0x30, 0x1000);
    [tx, ty, tz].forEach((v, i) => this.w(CAMERA + 0x38 + i * 4, v));
    this.locate(zone);
  }

  /** Lo que dice el juego de dónde estás: sale de tu personaje. */
  locate(zone: number): void {
    this.w(GAME + program.location, zone);
    this.player.position.forEach((v, i) => this.w(GAME + program.location + 4 + i * 4, v * TILE));
  }

  leave = () => this.w(GAME + program.map.running, 0);
  event = (on: boolean) => this.w(GAME + program.map.event, on ? 0x02290000 : 0);

  /** Alguien pulsa A. El juego busca delante, y donde no hay casillas no ve a los nuestros. */
  pressA(frames = 6): void {
    this.holdA(true);
    this.aPressed = 2;
    this.aHeld = frames;
  }

  private lookAhead(): void {
    const { x, z, facing, marks, position } = this.player;
    const walking = position[0] !== x + 0.5 || position[2] !== z + 0.5;
    if (this.r(GAME + program.map.event) || marks & 0x2000 || walking) return;
    const [dx, dz] = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ][facing];
    const who = this.actors.find((a) => a.uid !== 0xff && a.x === x + dx && a.z === z + dz && a.position[1] === position[1]);
    if (who) this.w(GAME + program.map.event, this.talk(who.script, who.at));
  }

  /** Crea el evento de un guion; no lo pone en marcha. */
  private talk(script: number, actor: number): number {
    this.w(EVENT + 4, SCRIPT | 1);
    this.w(EVENT + 8, 0);
    this.w(EVENT + 0x0c, EVENT + 0x40);
    this.w(EVENT + 0x40, EVENT + 0x80);
    this.w(EVENT + 0x80, 0x3643f);
    this.w(EVENT + 0x84, script);
    this.w(EVENT + 0x88, actor);
    return EVENT;
  }

  /** El evento en marcha, un fotograma. Devuelve 1 al acabar. */
  private runEvent(): void {
    const event = this.r(GAME + program.map.event);
    if (event === CHILD) return this.w(GAME + program.map.event, this.r(CHILD));
    if (event !== EVENT || this.r(EVENT + 0x80) !== 0x3643f) return;
    const r = this.run(
      event,
      this.r(event + 4),
      event + 8,
      [
        [
          SCRIPT,
          () => {
            const actor = this.r(EVENT + 0x88);
            if (!(this.r(actor) & 1)) throw new Error('habla alguien que ya no está');
            this.w(EVENT + 8, this.r(EVENT + 8) + 1);
            if (this.r(EVENT + 8) === 2) {
              this.w(CHILD, EVENT);
              this.w(GAME + program.map.event, CHILD);
            }
            if (this.r(EVENT + 8) < 4) return 0;
            this.said.push({ script: this.r(EVENT + 0x84), uid: this.r16(actor + 8) });
            return 1;
          },
        ],
      ],
      this.r(event + 0x0c),
    );
    if (r[0] !== 1) return;
    this.w(GAME + program.map.event, 0);
    this.w(EVENT + 0x80, 0);
  }

  put({
    uid,
    sprite,
    x,
    z,
    script = 0,
    zone = 317,
    height = 0,
    facing = 1,
    marks = 0,
    more = 0,
  }: Partial<FakeActor> & { uid: number; sprite: number; x: number; z: number }): number {
    const slot = Array.from({ length: 64 }, (_, i) => i).find((i) => !(this.r(ACTORS + i * 0x100) & 1))!;
    const at = ACTORS + slot * 0x100;
    this.raw.fill(0, at - BASE, at - BASE + 0x100);
    this.w(at, 1 | marks);
    this.w(at + 4, more);
    [uid, zone, sprite].forEach((v, i) => this.w16(at + 8 + i * 2, v));
    this.w16(at + 0x14, script);
    this.w16(at + 0x18, facing);
    [x, Math.floor(height), z].forEach((v, i) => this.w16(at + 0x3c + i * 2, v));
    [x + 0.5, height, z + 0.5].forEach((v, i) => this.w(at + 0x44 + i * 4, v * TILE));
    const task = TASKS + slot * 0x40;
    this.w(task + 0x10, at);
    this.w(task + 0x14, UPDATE | 1);
    this.w(at + 0x84, task);
    return at;
  }

  get actors(): FakeActor[] {
    return Array.from({ length: 64 }, (_, i) => ACTORS + i * 0x100)
      .filter((at) => this.r(at) & 1)
      .map((at) => ({
        at,
        uid: this.r16(at + 8),
        zone: this.r16(at + 10),
        sprite: this.r16(at + 12),
        script: this.r16(at + 0x14),
        facing: this.r16(at + 0x18),
        x: this.r16(at + 0x3c),
        z: this.r16(at + 0x40),
        height: this.dv.getInt16(at + 0x3e - BASE, true),
        position: [0, 4, 8].map((o) => (this.r(at + 0x44 + o) | 0) / TILE) as [number, number, number],
        step: this.r16(at + 0x2a),
        marks: this.r(at),
        more: this.r(at + 4),
      }));
  }
  get player(): FakeActor {
    return this.actors.find((a) => a.uid === 0xff)!;
  }
  get friends(): FakeActor[] {
    return this.actors.filter((a) => a.uid >= 232 && a.uid <= 238);
  }
  get mounts(): number[] {
    return this.effects()
      .filter((e) => this.r(e) !== 0)
      .map((e) => this.r(e + 0x38));
  }
  private effects = () => Array.from({ length: 6 }, (_, i) => EFFECT_LIST + 0x10 + i * EFFECT);

  /** Alguien del juego, haciendo Surf. */
  mount(rider = this.player.at): void {
    const free = this.effects().find((e) => this.r(e) === 0)!;
    this.w(free, 1);
    this.w(free + 0x38, rider);
    this.w(free + 0xc8, CODE.draw | 1);
  }

  /** El juego vuelve a montar el mapa tras la bolsa o un combate: los personajes siguen, los efectos no. */
  rebuildEffects = () => this.effects().forEach((e) => this.raw.fill(0, e - BASE, e - BASE + EFFECT));

  private readonly calls = new Map<number, (r: Uint32Array) => number | void>([
    [
      CODE.create,
      (r) => {
        if (r[0] !== MANAGER) throw new Error('no es el gestor');
        if (!this.roomForMore) return 0;
        this.created++;
        const h = r[1];
        return this.put({
          uid: this.r16(h),
          sprite: this.r16(h + 2),
          facing: this.r16(h + 12),
          x: this.r16(h + 0x1c),
          z: this.r16(h + 0x1e),
          height: (this.r(h + 0x20) | 0) / TILE,
          zone: r[2],
        });
      },
    ],
    [
      CODE.remove,
      (r) => {
        this.w(r[0], 0);
        return 0;
      },
    ],
    [
      CODE.drop,
      (r) => {
        if (!this.effects().includes(r[0]) || !this.r(r[0])) throw new Error('no es un efecto');
        this.w(r[0], 0);
      },
    ],
    [
      CODE.mount,
      (r) => {
        if (r[0] !== EFFECTS || this.r(r[2]) !== this.r(r[3] + 0x44)) throw new Error('no son los efectos o no está en su sitio');
        if (this.readStack(r[13]) !== 1) throw new Error('no le sigue');
        const free = this.effects().find((e) => this.r(e) === 0)!;
        if (this.mounts.includes(r[3])) throw new Error('ya tiene uno');
        this.w(free, 1);
        this.w(free + 0x38, r[3]);
        this.w(free + 0xc8, CODE.draw | 1);
        return free;
      },
    ],
    [
      CODE.talk,
      (r) => {
        if (r[0] !== GAME || r[3] !== HEAP) throw new Error('no es el juego o no es su montón');
        return this.talkGives(this.talk(r[1], r[2]));
      },
    ],
    [CODE.heal, (r) => void this.healed.push(r[0])],
    [CODE.place, (r) => void (this.placed = r[0])],
    [CODE.draw, (r) => void this.drawn.push({ effect: r[0], placed: this.placed === r[0] })],
  ]);
  private placed = 0;
  private readStack = (a: number) => this.stack.get(a) ?? 0;

  private run(task: number, func: number, work: number, more: [number, (r: Uint32Array) => number | void][] = [], third = 0): Uint32Array {
    const r = new Uint32Array(16);
    [r[0], r[1], r[2], r[13]] = [task, work, third, STACK];
    const inStack = (a: number) => a >= STACK - 0x1000 && a < STACK + 0x100;
    const cpu = {
      r,
      load16: this.r16,
      load32: (a: number) => (inStack(a) ? this.readStack(a) : this.r(a)),
      store32: (a: number, v: number) => (inStack(a) ? void this.stack.set(a, v) : this.w(a, v)),
      calls: new Map([...this.calls, ...more]),
    };
    const known = cpu.calls.get(func & ~1);
    if (known) r[0] = known(r) ?? 0;
    else runThumb(cpu, func);
    return r;
  }

  tick(times = 1): void {
    for (let i = 0; i < times; i++) {
      if (!this.r(GAME + program.map.running)) return;
      for (const { at } of this.actors) this.run(this.r(at + 0x84), this.r(this.r(at + 0x84) + 0x14), at, [[UPDATE, (r) => this.obey(r[1])]]);
      if (this.aPressed && --this.aPressed === 0) this.lookAhead();
      if (this.aHeld && --this.aHeld === 0) this.holdA(false);
      this.runEvent();
      // Mover un Pokémon de Surf escribe en su personaje, aunque ya no esté: el hueco puede ser de otro.
      for (const actor of this.mounts)
        if (!(this.r(actor) & 1) || ![3, 6].includes(this.r16(actor + 0x0c))) throw new Error('un Pokémon de Surf sin nadie encima');
      this.drawn = [];
      this.placed = 0;
      for (const e of this.effects()) if (this.r(e)) this.run(e, this.r(e + 0xc8), e + 4);
    }
  }

  /** Cada orden, en un fotograma: aquí no importa cuánto tarda. */
  private obey(at: number): void {
    const more = this.r(at + 4);
    if (!(more & 0x200) || more & 0x400) return;
    const order = this.r16(at + 0x26);
    const way = order & 3;
    this.w16(at + 0x18, way);
    if (order >= 4) {
      const [dx, dz] = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ][way];
      this.w16(at + 0x3c, this.r16(at + 0x3c) + dx);
      this.w16(at + 0x40, this.r16(at + 0x40) + dz);
      this.w(at + 0x44, (this.r16(at + 0x3c) + 0.5) * TILE);
      this.w(at + 0x4c, (this.r16(at + 0x40) + 0.5) * TILE);
    }
    this.w(at + 4, more | 0x400);
  }
}
