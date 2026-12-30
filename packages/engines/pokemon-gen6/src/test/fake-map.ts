// El mapa de X e Y en marcha, de mentira: da vueltas a su bucle, ejecuta de verdad el código que le metemos (con el
// intérprete de ARM) y hace lo que las funciones suyas a las que llamamos.
import type { MemoryPiece } from '@ss-link/core';
import { assemble } from '@ss-link/system-3ds';
import { runArm } from '@ss-link/system-3ds/testing';
import { loadVersions } from '../versions';
import { CONTROLLER, FakeGame, type Place, SNAPSHOT } from './fake-game';

const version = loadVersions()[0];
export const BLOCK = 0x0053_bedc;
const STACK = 0x0fff_0000;
const [MANAGER, POOL, CAMERA] = [0x08d0_1000, 0x08d1_0000, 0x08c0_0000];
const [SLOTS, SIZE] = [32, 0xaa8];
const EVENTS = 0x0848_0000;
/** El juego en marcha, y la zona que tiene cargada. */
const [GAME_OBJECT, ZONE, ZONE_FILE] = [0x08c6_705c, 0x08e0_0000, 0x08e1_0000];
/** Un evento del juego, y lo que recibe todo evento. */
const [GAME_EVENT, GAME] = [0x0849_0000, 0x08c6_1a78];
/** Quien lleva los guiones, el que hay en marcha y sus datos. */
const [SCRIPTS, SCRIPT, SCRIPT_DATA] = [0x084a_0000, 0x084a_1000, 0x084a_2000];
/** Lo que la consola cuenta del mando. */
const PAD = 0x1000_0000;
const HEAP = 0x1400_0038;
const MODEL = 0x0848_f53c;

/** Las funciones del juego, con sus primeras instrucciones. */
const FUNCTIONS = {
  reserve: [0x0011_751c, 0xe92d0011, 0xe59d0008, 0xe59d400c, 0xef000001, 0xe59d2000, 0xe5821000, 0xe28dd004, 0xe49d4004, 0xe12fff1e],
  spawn: [0x003d_45dc, 0xe92d41f0, 0xe1a04000, 0xe2847b06],
  remove: [0x003d_9a9c, 0xe92d40f0, 0xe1a04000, 0xe3a01001, 0xe59008ac],
  place: [0x003d_0748, 0xe92d4010, 0xe1a04000, 0xec910a08, 0xe28000e8],
  turn: [0x003d_33d4, 0xe92d4070, 0xe1a04000, 0xe1a05001, 0xe2841028],
  animate: [0x003d_6ff0, 0xe92d4070, 0xe3520008, 0xe1a04000],
  tread: [0x003d_1c9c, 0xe92d40f0, 0xe1a04000, 0xe3e00000, 0xed2d8b02, 0xe24dd084],
  shade: [0x003d_8604, 0xe52d4004, 0xe59018ac, 0xe2802b02],
  shadow: [0x003d_8aa8, 0xe92d4010, 0xe1a04000, 0xe59f3080, 0xe59418ac],
  heal: [0x0039_e0ec, 0xe92d4070, 0xe1a06000, 0xe5d05018, 0xe3a04000, 0xe3550000, 0x9a00000d, 0xe3540006, 0x37960104, 0x3a000004],
  letter: [0x0038_e758, 0xe5d41024, 0xe5d40023, 0xe2811001, 0xe20110ff, 0xe1510000, 0xe5c41024, 0x9a00002f],
  letters: [0x0038_f07c, 0x1a000003, 0xe5d4102a, 0xe2855001, 0xe1550001, 0xbafffff0, 0xe5d41094],
} as const;

export interface FakeCharacter {
  at: number;
  id: number;
  zone: number;
  model: number;
  /** X, altura y Z. */
  position: number[];
  /** La casilla en la que el juego cree que está, y aquella cuyo suelo ha mirado: de él sale si lleva sombra. */
  tile: number[];
  ground: number[] | undefined;
  facing: number;
  action: number;
  /** El juego la metería en la partida al guardar. */
  saved: boolean;
  collides: boolean;
  /** Tiene su modelo. */
  drawn: boolean;
}

export class FakeMap extends FakeGame {
  /** Cuántos ha creado y movido el juego a petición nuestra. */
  created = 0;
  placed = 0;
  /** El modelo tarda en estar: hasta que se diga, los nuevos no se pueden mover. */
  slowModels = false;
  /** Lo último que se le pasó a la función de animar: el código y la dirección. */
  animated: [number, number][] = [];

  private readonly grounds = new Map<number, number[]>();
  /** El equipo que ha curado, cada vez. */
  healed: number[] = [];
  /** Cuántas veces se le ha cambiado el código; en falso, el emulador no puede. */
  codeWrites = 0;
  canWriteCode = true;
  /** Cuántas veces ha rehecho una sombra. */
  shaded = 0;

  protected readonly calls = new Map<number, (r: Uint32Array) => number | void>([
    [version.loopStep, () => 0],
    [FUNCTIONS.reserve[0], ([, at, , size]) => (this.put(at, new Uint8Array(size)), 0)],
    [FUNCTIONS.spawn[0], ([manager, header, zone]) => (manager === MANAGER ? this.spawn(header, zone) : 0)],
    [FUNCTIONS.remove[0], ([at]) => this.w32(at + 4, 0)],
    [FUNCTIONS.place[0], ([at, from]) => (this.placed++, this.put(at + 0xe8, this.bytes(from, 0x2c)))],
    [FUNCTIONS.tread[0], ([at]) => void this.grounds.set(at, this.tileOf(at))],
    [FUNCTIONS.heal[0], ([team]) => void this.healed.push(team)],
    [FUNCTIONS.shade[0], () => void this.shaded++],
    [FUNCTIONS.shadow[0], () => 0],
    [FUNCTIONS.turn[0], ([at, facing]) => this.w16(at + 0x8fe, facing)],
    [
      FUNCTIONS.animate[0],
      ([at, code, facing]) => (this.animated.push([code, facing]), this.w16(at + 0x8fc, code), this.w32(at + 0x900, code === 1 ? 2 : code ? 1 : 0)),
    ],
  ]);

  constructor() {
    super();
    Object.assign(this.memory, {
      write: (_: string, address: number, bytes: Uint8Array) => this.used(address, bytes.length) && (this.put(address, bytes), true),
      writeCode: (_: string, pieces: readonly MemoryPiece[]) =>
        (this.codeWrites++, this.canWriteCode) &&
        pieces.every((p) => this.used(p.address, p.bytes.length)) &&
        (pieces.forEach((p) => this.put(p.address, p.bytes)), true),
    });
    this.put(0x0010_0000, new Uint8Array(BLOCK - 0x0010_0000));
    this.w32(0x0010_0000, 0xea00_0000); // el programa empieza por un salto
    for (const [at, ...words] of Object.values(FUNCTIONS)) words.forEach((w, i) => this.w32(at + i * 4, w));
    this.put(version.loopSite - 8, assemble('push {r4, lr}\nmov r0, #7\nbl step\npop {r4, pc}', version.loopSite - 8, { step: version.loopStep }).bytes);
    this.put(BLOCK, new Uint8Array(0x53_c000 - BLOCK));
    this.put(STACK - 0x1000, new Uint8Array(0x2000));
    this.put(MANAGER, new Uint8Array(0x2000));
    this.w32(MANAGER + 0x18, CAMERA);
    this.w32(MANAGER + 0x1490, POOL);
    this.w16(MANAGER + 0x1494, SLOTS);
    // Desde arriba, sin perspectiva: 10 unidades son un píxel.
    [1 / 2000, 0, 0, 0, 0, 0, -1 / 1200, 0, 0, 0, 0, 0, 0, 0, 0, 1].forEach((v, i) => this.f32(CAMERA + 0xb94 + i * 4, v));
    this.heaps(900_000, 700_000);
    this.put(PAD, new Uint8Array(0x1000));
    this.enter({ map: 259, x: 459, y: 467 });
  }

  w16 = (address: number, value: number) => this.put(address, [value & 0xff, value >> 8]);
  bytes = (address: number, length: number) => this.memory.read('main', { address, length })!.raw;
  r32 = (address: number) => new DataView(this.bytes(address, 4).buffer).getUint32(0, true);
  private rf = (address: number) => new DataView(this.bytes(address, 4).buffer).getFloat32(0, true);
  private tileOf = (at: number) => [this.rf(at + 0xc0), this.rf(at + 0xc8)];
  r16 = (address: number) => (this.r32(address & ~3) >>> ((address & 2) * 8)) & 0xffff;

  /** Entra en un mapa con el jugador y otros dos personajes suyos. El juego quita a todos y crea a los de la zona. */
  enter(place: Place, others = 2) {
    this.put(POOL, new Uint8Array(SLOTS * SIZE));
    for (let i = 0; i <= others; i++) {
      const at = POOL + i * SIZE;
      this.w32(at + 4, 3);
      this.w32(at + 0x0c, (place.map << 16) | (i ? i : 0xff));
      this.w16(at + 0x10, i ? 30 : 2);
    }
    this.place(place);
    this.w32(SNAPSHOT + 0x14, CONTROLLER);
    this.w32(CONTROLLER + 8, MANAGER);
    this.w32(CONTROLLER + 0x0c, POOL);
    this.w32(CONTROLLER + 0x20, 0);
    this.w32(CONTROLLER + 0x24, 0);
    this.w32(POOL, version.characterClass);
    this.event(false);
    this.facing(1);
  }

  /**
   * Pasa andando a otra zona: el juego quita a los de la que deja, salvo a los que llevan una marca, y descarga sus modelos
   * mientras aún los está dibujando. Con uno cargado como los nuestros, se cuelga.
   */
  cross(place: Place) {
    for (const { at, id } of this.characters) {
      if (this.r32(at + 4) & 0x40) continue;
      if (id >= 0x8000) throw new Error('el juego se cuelga: descarga un modelo que se está dibujando');
      this.w32(at + 4, 0);
    }
    this.place(place);
  }

  /** El juego tiene cargado el archivo de un mapa, ya descomprimido. */
  zone(map: number, file: Uint8Array) {
    this.w32(GAME_OBJECT + 0x28, ZONE);
    this.w16(ZONE + 0x0c, map);
    this.w32(ZONE + 0x94c0, ZONE_FILE);
    this.put(ZONE_FILE, file);
  }
  /** La tabla de salvajes de ese archivo. */
  get wildTable(): number {
    return ZONE_FILE + this.r32(ZONE_FILE + 0x10);
  }
  /** Uno que está al acecho, con lo que ve. */
  lurker(id: number, model: number, range: number, movement = 9): number {
    const at = POOL + (id + 1) * SIZE;
    this.w32(at + 4, 3);
    this.w32(at + 0x0c, (259 << 16) | id);
    this.w16(at + 0x10, model);
    this.w16(at + 0x14, movement);
    this.w16(at + 0x4e, range);
    return at;
  }
  at = (x: number, height: number, z: number) => [x, height, z].forEach((v, i) => this.f32(SNAPSHOT + 0x38 + i * 4, v));
  event = (on: boolean) => (this.w32(SNAPSHOT + 0x0c, EVENTS), this.w32(EVENTS, on ? GAME_EVENT : 0), this.w32(EVENTS + 4, GAME), this.w32(EVENTS + 8, 0));
  /** El juego pone en marcha un evento suyo. */
  protected startEvent = (at: number) => (this.event(false), this.w32(EVENTS, at));
  /** El evento en marcha: el jugador no puede moverse mientras lo haya. */
  get currentEvent(): number {
    return this.r32(EVENTS);
  }
  /** El jugador le habla a alguien: su guion, de los del mapa o de los comunes. `nested`: a medias, ha abierto otro evento. */
  script(number: number, common: boolean, nested = false) {
    this.event(true);
    this.put(GAME_EVENT, new Uint8Array(0x200));
    this.w32(GAME + 0x54, SCRIPTS);
    this.w32(SCRIPTS + 0x34, SCRIPT);
    this.w32(SCRIPT + 0x90, SCRIPT_DATA);
    this.put(SCRIPT_DATA + 0x24, [common ? 2 : 1]);
    this.w32(SCRIPT_DATA + 0x28, number);
    if (!nested) return;
    this.w32(GAME_EVENT + 0x100 + 4, GAME_EVENT);
    this.w32(EVENTS, GAME_EVENT + 0x100);
  }
  /** El guion acaba: el juego sigue con el evento que lo abrió, si lo hay. */
  scriptEnds() {
    this.w32(SCRIPTS + 0x34, 0);
    this.w32(EVENTS, this.r32(GAME_EVENT + 4));
  }
  /** Los botones que se están pulsando; el bit 0 es la A. */
  pad = (held: number) => this.w32(PAD + 0x1c, held);
  /** Sin poder leer el mando. */
  noPad = () => this.drop(PAD);
  /** En una calle de Luminalia: por raíles, con el eje local Z del jugador hacia ahí. */
  rails(x: number, z: number) {
    this.w32(POOL + 4, this.r32(POOL + 4) | 0x400_0000);
    this.f32(POOL + 0xe8 + 0x14, x);
    this.f32(POOL + 0xe8 + 0x1c, z);
  }
  facing = (n: number) => this.w16(SNAPSHOT + 0x1c, n);
  form = (n: number) => this.put(CONTROLLER + 0x24, [n]);
  running = (on: boolean) => this.w32(CONTROLLER + 0x20, on ? 0x20 : 0);
  look = (model: number) => this.w16(POOL + 0x10, model);

  heaps(b: number, c: number) {
    const heap = (at: number, id: number, next: number, child: number, size: number) => {
      [
        [0, 0x45585048],
        [8, next],
        [0x0c, child],
        [0x24, size ? at + 0x60 : 0],
        [0x50, id],
        [0x60, 0x4652],
        [0x64, size],
        [0x6c, 0],
      ].forEach(([o, v]) => this.w32(at + o, v));
    };
    heap(HEAP, 0, 0, HEAP + 0x100, 0);
    heap(HEAP + 0x100, 0x14b, HEAP + 0x200, 0, b);
    heap(HEAP + 0x200, 0x14c, 0, 0, c);
  }

  /** Otra versión del programa, sin la función de curar. */
  noHeal = () => this.w32(FUNCTIONS.heal[0], 0);
  /** Las dos órdenes que deciden cuántas letras se pintan. */
  get letterCode(): number[] {
    return [this.r32(0x0038_e75c), this.r32(0x0038_f080)];
  }
  putLetterCode = ([wait, count]: readonly number[]) => (this.w32(0x0038_e75c, wait), this.w32(0x0038_f080, count));
  /** La consola aún no ha cargado el programa. */
  unloaded = () => this.put(0x0010_0000, new Uint8Array(BLOCK - 0x0010_0000));

  /** Los personajes que hay, menos el jugador. */
  get characters(): FakeCharacter[] {
    return Array.from({ length: SLOTS }, (_, i) => POOL + i * SIZE)
      .slice(1)
      .filter((at) => this.r32(at + 4) & 1)
      .map((at) => ({
        at,
        id: this.r16(at + 0x0c),
        zone: this.r16(at + 0x0e),
        model: this.r16(at + 0x10),
        position: [0, 4, 8].map((o) => this.rf(at + 0xec + o)),
        tile: this.tileOf(at),
        ground: this.grounds.get(at),
        facing: this.r16(at + 0x8fe),
        action: this.r16(at + 0x8fc),
        saved: !(this.r32(at + 8) & 0x10_0000),
        collides: !(this.r32(at + 4) & 0x100),
        drawn: this.r32(at + 0x97c) !== 0,
      }));
  }
  get friends(): FakeCharacter[] {
    return this.characters.filter((c) => c.id >= 0x8000);
  }

  private spawn(header: number, zone: number): number {
    const slot = Array.from({ length: SLOTS }, (_, i) => POOL + i * SIZE).find((at) => !(this.r32(at + 4) & 1));
    if (!slot) throw new Error('el juego se para: no quedan huecos');
    this.created++;
    this.put(slot, new Uint8Array(SIZE));
    this.w32(slot + 4, this.slowModels ? 1 : 3);
    this.w16(slot + 0x0c, this.r16(header));
    this.w16(slot + 0x0e, zone);
    this.w16(slot + 0x10, this.r16(header + 2));
    this.w16(slot + 0x8fe, this.r16(header + 0x0c));
    this.w32(slot + 0x97c, MODEL);
    this.f32(slot + 0xc0, this.r16(header + 0x28));
    this.f32(slot + 0xc8, this.r16(header + 0x2a));
    this.grounds.set(slot, this.tileOf(slot));
    [this.r16(header + 0x28) * 18 + 9, this.rf(header + 0x2c), this.r16(header + 0x2a) * 18 + 9].forEach((v, i) => this.f32(slot + 0xec + i * 4, v));
    return slot;
  }

  modelsReady() {
    this.slowModels = false;
    for (const { at } of this.friends) this.w32(at + 4, this.r32(at + 4) | 2);
  }

  /** La acción en marcha termina: no se repite sola. */
  finish = () => this.friends.forEach(({ at, action }) => action && this.w32(at + 0x900, 2));

  /** Al volver de un combate, el juego solo carga los modelos de los suyos. */
  undress = () => this.friends.forEach(({ at }) => this.w32(at + 0x97c, 0));
  /** Fuera de la pantalla el juego no los dibuja, y lo apunta. */
  cull = () => this.friends.forEach(({ at }) => this.w32(at + 8, this.r32(at + 8) | 0x80_0000));

  /** Una vuelta del bucle del juego. */
  tick() {
    const r = new Uint32Array(16);
    r[13] = STACK;
    runArm({ r, load32: this.r32, store32: this.w32, calls: this.calls }, version.loopSite - 8, { maxSteps: 5000 });
    this.runEvent();
  }

  /** Un evento suyo de los de mentira, que solo acaba cuando lo dice la prueba. */
  protected isTheirs = (event: number): boolean => event >= GAME_EVENT && event < GAME_EVENT + 0x200;

  /** Lo que hace el juego con el evento en marcha (`0x117bb8`). */
  private runEvent() {
    const event = this.currentEvent;
    if (!event || this.isTheirs(event)) return;
    const call = (entry: number) => {
      const r = new Uint32Array(16);
      [r[0], r[1], r[13]] = [event, GAME, STACK];
      runArm({ r, load32: this.r32, store32: this.w32, calls: this.calls }, this.r32(this.r32(event) + entry), { maxSteps: 100 });
      return r[0];
    };
    if (this.r32(event + 0x10) === 0) {
      if (call(0x08) === 0) return;
      call(0x0c);
      this.w32(event + 0x10, 1);
    }
    if (call(0x10) !== 1) return;
    call(0x14);
    this.w32(event + 0x10, 2);
    if (this.r32(event + 0x14)) throw new Error('el juego se cuelga: suelta memoria que no es suya');
    this.w32(EVENTS, this.r32(event + 4));
    call(0x04);
  }

  /** Todo lo que hay en esos sitios, para volver a ello como con un estado guardado. */
  save() {
    const kept = [
      [POOL, SLOTS * SIZE],
      [BLOCK, 0x53_c000 - BLOCK],
      [version.loopSite, 4],
      [EVENTS, 0x10],
      [0x0f00_0000, 0x1000],
      [0x0f20_0000, 0x1000],
      [GAME_EVENT, 0x200],
      [SCRIPTS, 0x40],
    ].map(([at, size]) => [at, this.memory.read('main', { address: at, length: size })?.raw] as const);
    return () => kept.forEach(([at, bytes]) => (bytes ? this.put(at, bytes) : this.drop(at)));
  }
}
