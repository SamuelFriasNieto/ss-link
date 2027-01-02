// El mapa de X e Y en marcha, o el de Rubí Omega, de mentira: da vueltas a su bucle, ejecuta de verdad el código que le metemos (con el
// intérprete de ARM) y hace lo que las funciones suyas a las que llamamos.
import type { MemoryPiece } from '@ss-link/core';
import { assemble } from '@ss-link/system-3ds';
import { runArm } from '@ss-link/system-3ds/testing';
import { CONTROLLER, FakeGame, GAME_DATA, type Place, XY } from './fake-game';

export const BLOCK = 0x0053_bedc;
const STACK = 0x0fff_0000;
const [MANAGER, POOL, CAMERA] = [0x08d0_1000, 0x08d1_0000, 0x08c0_0000];
const SLOTS = 32;
/** Dónde va en cada programa lo que no va en el mismo sitio: del mapa, de un personaje y los modelos y montones. */
const LAYOUT = {
  xy: {
    size: 0xaa8,
    action: 0x8fc,
    facing: 0x8fe,
    state: 0x900,
    drawing: 0x97c,
    worn: 0x998,
    camera: 0x18,
    matrix: 0xb94,
    slots: 0x1490,
    player: 2,
    heaps: [0x14b, 0x14c],
  },
  oras: {
    size: 0xab0,
    action: 0x904,
    facing: 0x906,
    state: 0x908,
    drawing: 0x98c,
    worn: 0x9a0,
    camera: 0x14,
    matrix: 0xb80,
    slots: 0x369c,
    player: 172,
    heaps: [0x159, 0x15a],
  },
};
const EVENTS = 0x0848_0000;
/** El juego en marcha, y la zona que tiene cargada. */
const [GAME_OBJECT, ZONE, ZONE_FILE, COUNTER] = [0x08c6_705c, 0x08e0_0000, 0x08e1_0000, 0x08e2_0000];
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
  slope: [0x003d_30d8, 0xe92d40f0, 0xe1a06001, 0xe1a04000, 0xe1a05002, 0xed2d8b04],
  shade: [0x003d_8604, 0xe52d4004, 0xe59018ac, 0xe2802b02],
  shadow: [0x003d_8aa8, 0xe92d4010, 0xe1a04000, 0xe59f3080, 0xe59418ac],
  heal: [0x0039_e0ec, 0xe92d4070, 0xe1a06000, 0xe5d05018, 0xe3a04000, 0xe3550000, 0x9a00000d, 0xe3540006, 0x37960104, 0x3a000004],
  letter: [0x0038_e758, 0xe5d41024, 0xe5d40023, 0xe2811001, 0xe20110ff, 0xe1510000, 0xe5c41024, 0x9a00002f],
  letters: [0x0038_f07c, 0x1a000003, 0xe5d4102a, 0xe2855001, 0xe1550001, 0xbafffff0, 0xe5d41094],
} as const;
/** Las que en Rubí Omega empiezan de otra manera. */
const ORAS_FUNCTIONS = {
  spawn: [FUNCTIONS.spawn[0], 0xe92d41f0, 0xe1a04000, 0xe2847a03],
  remove: [FUNCTIONS.remove[0], 0xe92d40f0, 0xe1a04000, 0xe3a01001, 0xe59008b4],
  tread: [FUNCTIONS.tread[0], 0xe92d4070, 0xe1a04000, 0xed2d8b02, 0xe24ddf7e],
  shade: [FUNCTIONS.shade[0], 0xe52d4004, 0xe59018b4, 0xe2802b02],
  shadow: [FUNCTIONS.shadow[0], 0xe59018b4, 0xe2802b02, 0xe2822084, 0xe2811a03, 0xe2811e6b, 0xe3a03008],
};

/** Las de la ropa: pasar la de la partida a un conjunto, empezar a cargarlo y, en la pieza del mapa, pedirlo y soltarlo. */
const DRESSING = {
  boy: [0x0012_ea10, 0xe92d4070, 0xe24dd050, 0xe1a04000, 0xe28d0020],
  girl: [0x0012_ed30, 0xe92d4070, 0xe24dd048, 0xe1a04000, 0xe1a0000d],
  load: [0x0046_e834, 0xe1a0c000, 0xe59f0020, 0xe5900000, 0xe3500000, 0x0a000004],
  request: [0x006a_5400, 0xe92d41f0, 0xe1a05000, 0xe1a06001, 0xe3a04000, 0xe3a07001],
  release: [0x006a_5440, 0xe92d41f0, 0xe1a05000, 0xe1a06001, 0xe3a04000, 0xe1a01006],
} as const;
const [SYSTEM, GENERAL, GRAPHICS] = [0x0828_0000, 0x0821_b000, 0x0821_b100];
const [LOADER_AT, LOADER, LOADS, LOAD, BODIES] = [0x0053_9000, 0x084c_0000, 0x084c_1000, 0x084c_2000, 0x084c_4000];
const [DRESS_SLOTS, SHEET, BODY] = [20, 12, 0x40];
/** Lo que gasta cada cosa, en los dos montones: cargar un conjunto y crear a quien lo lleva; el primero con el modelo que no es el del jugador, más. */
const COST = { load: [10_000, 280_000], create: [45_000, 200_000], firstOfModel: 700_000, plainModel: 250_000 };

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
  /** Hacia dónde apunta el suelo que pisa: su sombra se dibuja así de inclinada. */
  up: number[];
  facing: number;
  action: number;
  /** El juego la metería en la partida al guardar. */
  saved: boolean;
  collides: boolean;
  /** Tiene su modelo. */
  drawn: boolean;
  /** La ropa que lleva, si es de los que se visten: la de la partida de la que ha salido. */
  outfit: string | null;
}

export class FakeMap extends FakeGame {
  private readonly spot = LAYOUT[this.version.programId];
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
  /** Hacia dónde apunta el suelo en cada sitio: llano, mientras no se diga. */
  slope: (x: number, z: number) => number[] = () => [0, 1, 0];

  /** Cuántas veces se ha cargado y soltado ropa, y lo que tarda en cargar, en fotogramas. */
  loaded = 0;
  released = 0;
  loadFrames = 10;
  /** Lo libre en el montón general y en el de los gráficos. */
  room = [3_000_000, 5_000_000];
  private all = this.room;
  private readonly removedAt = new Map<string, number>();
  private readonly loading = new Map<number, number>();
  private ticks = 0;
  /** Lo que tarda en devolver la memoria de uno que se quita, y cuándo toca cada una. */
  slowMemory = 0;
  private returning: number[] = [];
  private hole = 0;
  /** Los modelos que ha cargado para los amigos: se los queda mientras dure el mapa. */
  private readonly models = new Set<number>();

  protected readonly calls = new Map<number, (r: Uint32Array, s: Float32Array) => number | void>([
    [this.version.loopStep, () => 0],
    [FUNCTIONS.reserve[0], ([, at, , size]) => (this.put(at, new Uint8Array(size)), 0)],
    [FUNCTIONS.spawn[0], ([manager, header, zone, outfit]) => (manager === MANAGER ? this.spawn(header, zone, outfit) : 0)],
    [
      FUNCTIONS.remove[0],
      ([at]) => (
        this.r32(at + this.spot.worn + 8) && this.returning.push(this.ticks + this.slowMemory),
        this.removedAt.set(this.outfitAt(at + this.spot.worn), this.ticks),
        this.w32(at + 4, 0)
      ),
    ],
    [FUNCTIONS.place[0], ([at, from]) => (this.placed++, this.put(at + 0xe8, this.bytes(from, 0x2c)))],
    [FUNCTIONS.tread[0], ([at]) => void this.grounds.set(at, this.tileOf(at))],
    [FUNCTIONS.slope[0], ([at, height, up], [x, z]) => (this.f32(height, this.rf(at + 0xf0)), this.slope(x, z).forEach((v, i) => this.f32(up + i * 4, v)), 1)],
    [FUNCTIONS.heal[0], ([team]) => void this.healed.push(team)],
    [FUNCTIONS.shade[0], () => void this.shaded++],
    [FUNCTIONS.shadow[0], () => 0],
    [FUNCTIONS.turn[0], ([at, facing]) => this.w16(at + this.spot.facing, facing)],
    [
      FUNCTIONS.animate[0],
      ([at, code, facing]) => (
        this.animated.push([code, facing]),
        this.w16(at + this.spot.action, code),
        this.w32(at + this.spot.state, code === 1 ? 2 : code ? 1 : 0)
      ),
    ],
  ]);

  /** El cuerpo que hace el juego con una ropa. Aquí, ella misma. */
  private convert = ([body, saved]: Uint32Array) => (this.put(body, this.bytes(saved, 16)), 1);

  constructor(version = XY) {
    super(version);
    this.calls.set(DRESSING.boy[0], this.convert).set(DRESSING.girl[0], this.convert);
    this.calls.set(DRESSING.load[0], ([general, graphics, outfit]) => this.load(general, graphics, outfit));
    this.calls.set(DRESSING.request[0], ([system, outfit]) => this.request(system, outfit));
    this.calls.set(DRESSING.release[0], ([system, outfit]) => this.release(system, outfit));
    Object.assign(this.memory, {
      write: (_: string, address: number, bytes: Uint8Array) => this.used(address, bytes.length) && (this.put(address, bytes), true),
      writeCode: (_: string, pieces: readonly MemoryPiece[]) =>
        (this.codeWrites++, this.canWriteCode) &&
        pieces.every((p) => this.used(p.address, p.bytes.length)) &&
        (pieces.forEach((p) => this.put(p.address, p.bytes)), true),
    });
    this.put(0x0010_0000, new Uint8Array(BLOCK - 0x0010_0000));
    this.w32(0x0010_0000, 0xea00_0000); // el programa empieza por un salto
    this.put(0x006a_5400, new Uint8Array(0x100));
    this.w32(0x006a_5300, 0x006a_5400);
    this.w32(0x006a_5304, 0x100);
    this.w32(DRESSING.load[0] + 0x2c, LOADER_AT);
    this.w32(LOADER_AT, LOADER);
    this.w32(LOADER + 0x3c, LOADS);
    this.put(LOADS, new Uint8Array(0x4000));
    this.w32(SYSTEM + 4, GENERAL);
    this.w32(SYSTEM + 0x0c, GRAPHICS);
    const functions: Record<string, readonly number[]> = version.programId === 'oras' ? { ...FUNCTIONS, ...ORAS_FUNCTIONS } : { ...FUNCTIONS, ...DRESSING };
    for (const [at, ...words] of Object.values(functions)) words.forEach((w, i) => this.w32(at + i * 4, w));
    this.put(version.loopSite - 8, assemble('push {r4, lr}\nmov r0, #7\nbl step\npop {r4, pc}', version.loopSite - 8, { step: version.loopStep }).bytes);
    this.put(BLOCK, new Uint8Array(0x53_c000 - BLOCK));
    this.put(STACK - 0x1000, new Uint8Array(0x2000));
    this.put(MANAGER, new Uint8Array(0x4000));
    this.w32(MANAGER + this.spot.camera, CAMERA);
    this.w32(MANAGER + this.spot.slots, POOL);
    this.w16(MANAGER + this.spot.slots + 4, SLOTS);
    this.w32(MANAGER + 0x14b0, SYSTEM);
    // Desde arriba, sin perspectiva: 10 unidades son un píxel.
    [1 / 2000, 0, 0, 0, 0, 0, -1 / 1200, 0, 0, 0, 0, 0, 0, 0, 0, 1].forEach((v, i) => this.f32(CAMERA + this.spot.matrix + i * 4, v));
    this.w32(GAME_OBJECT + 0x184, COUNTER);
    this.steps = 0;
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
    this.put(POOL, new Uint8Array(SLOTS * this.spot.size));
    this.closet();
    for (let i = 0; i <= others; i++) {
      const at = POOL + i * this.spot.size;
      this.w32(at + 4, 3);
      this.w32(at + 0x0c, (place.map << 16) | (i ? i : 0xff));
      this.w16(at + 0x10, i ? 30 : this.spot.player);
      this.w32(at + this.spot.drawing, MODEL);
    }
    this.place(place);
    this.w32(this.snapshot + 0x14, CONTROLLER);
    this.w32(CONTROLLER + 8, MANAGER);
    this.w32(CONTROLLER + 0x0c, POOL);
    this.w32(CONTROLLER + 0x20, 0);
    this.w32(CONTROLLER + 0x24, 0);
    this.w32(POOL, this.version.characterClass);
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
  /** En Rubí Omega, los pasos que se llevan andando desde el último encuentro, con las marcas y la probabilidad de ahora. */
  set steps(n: number) {
    this.w32(COUNTER, n);
    this.put(COUNTER + 4, [1, 2, 9, 0]);
  }
  get steps(): number {
    return this.r32(COUNTER);
  }
  /** La tabla de salvajes de ese archivo. */
  get wildTable(): number {
    return ZONE_FILE + this.r32(ZONE_FILE + 0x10);
  }
  /** Uno que está al acecho, con lo que ve. */
  lurker(id: number, model: number, range: number, movement = 9): number {
    const at = POOL + (id + 1) * this.spot.size;
    this.w32(at + 4, 3);
    this.w32(at + 0x0c, (259 << 16) | id);
    this.w16(at + 0x10, model);
    this.w16(at + 0x14, movement);
    this.w16(at + 0x4e, range);
    return at;
  }
  at = (x: number, height: number, z: number) => [x, height, z].forEach((v, i) => this.f32(this.snapshot + 0x38 + i * 4, v));
  event = (on: boolean) => (this.w32(this.snapshot + 0x0c, EVENTS), this.w32(EVENTS, on ? GAME_EVENT : 0), this.w32(EVENTS + 4, GAME), this.w32(EVENTS + 8, 0));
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
  facing = (n: number) => this.w16(this.snapshot + 0x1c, n);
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
    heap(HEAP + 0x100, this.spot.heaps[0], HEAP + 0x200, 0, b);
    heap(HEAP + 0x200, this.spot.heaps[1], HEAP + 0x300, 0, c);
    heap(HEAP + 0x300, 0x5d, 0, 0, this.room[1]);
    heap(GENERAL + 0x38, 0x5a, 0, 0, this.room[0]);
  }
  /** Además del trozo grande, otro en cada montón de la ropa. */
  holes(general: number, graphics: number) {
    this.hole = general;
    for (const [at, size] of [
      [GENERAL + 0x38, general],
      [HEAP + 0x300, graphics],
    ]) {
      this.w32(at + 0x6c, at + 0x70);
      [0x4652, size, 0, 0].forEach((v, i) => this.w32(at + 0x70 + i * 4, v));
    }
  }
  private spend([general, graphics]: readonly number[]) {
    // Las piezas van primero a los huecos.
    const inHole = Math.min(Math.max(general, 0), this.hole);
    if (inHole) this.w32(GENERAL + 0x38 + 0x74, (this.hole -= inHole));
    general -= inHole;
    this.room = [this.room[0] - general, this.room[1] - graphics];
    if (Math.min(...this.room) < 0) throw new Error('el juego se para: no queda memoria');
    this.w32(GENERAL + 0x38 + 0x64, this.room[0]);
    this.w32(HEAP + 0x300 + 0x64, this.room[1]);
  }
  /** Deja libre eso en los montones de la ropa. */
  spare = (general: number, graphics: number) => (this.spend([this.room[0] - general, this.room[1] - graphics]), void (this.all = this.room));

  /** La ropa que lleva el jugador, en su partida. */
  wear = (outfit: string) =>
    this.put(
      GAME_DATA + 0x129b0 + 0x30,
      Uint8Array.from(outfit.match(/../g)!, (b) => parseInt(b, 16)),
    );

  /** El juego suelta toda la ropa, con lo que gastaba, y vuelve a cargar la del jugador. */
  closet() {
    this.returning = [];
    this.hole = 0;
    this.models.clear();
    this.spend([this.room[0] - this.all[0], this.room[1] - this.all[1]]);
    this.put(SYSTEM + 0x1df8, new Uint8Array(DRESS_SLOTS * 16));
    this.put(LOADS, new Uint8Array(4 + DRESS_SLOTS * 4));
    this.loading.clear();
    this.playerOutfit(3);
  }
  /** El hueco de la ropa del jugador; 2, mientras se cambia. */
  playerOutfit = (state: number) => this.put(SYSTEM + 0x1df8, [0, state, 0, 0, 0, 1, 0xff, 1]);
  /** Los conjuntos que no son del jugador: cuántos hay cargados y cuántos a medias, o sin devolverle su hueco. */
  get outfits() {
    const slots = this.dressSlots.filter((at) => this.r16(at) && this.bytes(at + 7, 1)[0] === 0);
    const loads = this.loadList.filter((at) => this.r32(at + 0x10) === 1);
    return { loaded: slots.filter((at) => this.r16(at) === 0x300).length, half: slots.filter((at) => this.r16(at) !== 0x300).length, taken: loads.length };
  }
  private get dressSlots() {
    return Array.from({ length: DRESS_SLOTS }, (_, i) => SYSTEM + 0x1df8 + i * 16);
  }
  private get loadList() {
    return Array.from({ length: DRESS_SLOTS }, (_, i) => this.r32(LOADS + 4 + i * 4)).filter(Boolean);
  }
  private outfitAt = (sheet: number) => {
    const body = this.r32(sheet + 8);
    return [this.bytes(sheet, 8), body ? this.bytes(body, BODY) : []].map(String).join('/');
  };
  private slotOf = (outfit: number) => this.dressSlots.find((at) => this.r16(at) && this.outfitAt(at + 4) === this.outfitAt(outfit));

  private load(general: number, graphics: number, outfit: number) {
    if (general !== GENERAL || graphics !== GRAPHICS) throw new Error('el juego se cuelga: esos montones no son');
    const i = Array.from({ length: DRESS_SLOTS }, (_, n) => n).find((n) => !this.r32(LOADS + 4 + n * 4))!;
    const at = LOAD + i * 0x80;
    this.w32(LOADS + 4 + i * 4, at);
    this.w32(at, 1);
    this.w32(at + 0x10, 0xffff_ffff);
    this.put(at + 0x14, this.bytes(outfit, SHEET));
    this.w32(at + 0x1c, at + 0x40);
    this.put(at + 0x40, this.bytes(this.r32(outfit + 8), BODY));
  }
  private request(system: number, outfit: number) {
    if (system !== SYSTEM || this.slotOf(outfit)) return;
    const i = this.dressSlots.findIndex((at) => !this.r16(at));
    const at = this.dressSlots[i];
    this.w16(at, 1);
    this.put(at + 4, this.bytes(outfit, SHEET));
    this.w32(at + 12, BODIES + i * BODY);
    this.put(BODIES + i * BODY, this.bytes(this.r32(outfit + 8), BODY));
    this.loading.set(at, this.ticks + this.loadFrames);
    this.loaded++;
  }
  private release(_: number, outfit: number) {
    const [at, name] = [this.slotOf(outfit), this.outfitAt(outfit)];
    if (!at) return;
    if (this.ticks - (this.removedAt.get(name) ?? -Infinity) < 50) throw new Error('el juego se cuelga: esa ropa aún se está usando');
    const load = this.loadList.find((one) => this.outfitAt(one + 0x14) === name)!;
    if (this.r32(load + 0x10) === 1) throw new Error('se vacía el hueco del jugador');
    this.w32(LOADS + 4 + ((load - LOAD) / 0x80) * 4, 0);
    this.w16(at, 0);
    this.released++;
    this.spend(COST.load.map((n) => -n));
  }
  /** Las cargas avanzan: la vuelta siguiente a pedirlas ya no son nuevas. */
  private dressTick() {
    this.ticks++;
    for (; this.returning[0] <= this.ticks; this.returning.shift()) this.spend(COST.create.map((n) => -n));
    for (const at of this.loadList) {
      if (this.bytes(at, 1)[0] !== 1) continue;
      if (this.bytes(at + 0x17, 1)[0] === 0 && this.r32(at + 0x10) !== 1) throw new Error('las chicas saldrían sin pelo');
      this.w32(at, 0x100);
    }
    for (const [slot, when] of this.loading) {
      if (this.ticks < when) continue;
      this.loading.delete(slot);
      this.w16(slot, 0x300);
      this.w32(
        this.loadList.find((one) => this.outfitAt(one + 0x14) === this.outfitAt(slot + 4))!,
        0x200,
      );
      this.spend(COST.load);
    }
  }
  /** Lo que se estaba cargando, cargado: un estado guardado no sabe cuánto le quedaba. */
  finishLoads() {
    for (const at of this.dressSlots) if (this.r16(at) === 1) this.loading.set(at, this.ticks);
  }
  /** Al volver de un combate no queda más ropa que la del jugador, y a los demás les falta el modelo. */
  strip = () => (this.closet(), this.undress());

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
    return Array.from({ length: SLOTS }, (_, i) => POOL + i * this.spot.size)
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
        up: [0, 4, 8].map((o) => this.rf(at + 0x108 + o)),
        facing: this.r16(at + this.spot.facing),
        action: this.r16(at + this.spot.action),
        saved: !(this.r32(at + 8) & 0x10_0000),
        collides: !(this.r32(at + 4) & 0x100),
        drawn: this.r32(at + this.spot.drawing) !== 0,
        outfit: this.r32(at + this.spot.worn + 8)
          ? [...this.bytes(this.r32(at + this.spot.worn + 8), 16)].map((b) => b.toString(16).padStart(2, '0')).join('')
          : null,
      }));
  }
  get friends(): FakeCharacter[] {
    return this.characters.filter((c) => c.id >= 0x8000);
  }

  private spawn(header: number, zone: number, outfit = 0): number {
    const slot = Array.from({ length: SLOTS }, (_, i) => POOL + i * this.spot.size).find((at) => !(this.r32(at + 4) & 1));
    if (!slot) throw new Error('el juego se para: no quedan huecos');
    this.created++;
    this.put(slot, new Uint8Array(this.spot.size));
    this.w32(slot + 4, this.slowModels ? 1 : 3);
    this.w16(slot + 0x0c, this.r16(header));
    this.w16(slot + 0x0e, zone);
    this.w16(slot + 0x10, this.r16(header + 2));
    this.w16(slot + this.spot.facing, this.r16(header + 0x0c));
    this.w32(slot + this.spot.drawing, MODEL);
    const model = this.r16(header + 2);
    if (!outfit && !this.models.has(model)) {
      this.models.add(model);
      this.spend([0, COST.plainModel]);
    }
    if (outfit) {
      const at = this.slotOf(outfit);
      if (!at || this.r16(at) !== 0x300) throw new Error('no se dibujaría: su ropa no está cargada');
      const first = model !== this.r16(POOL + 0x10) && !this.models.has(model);
      this.models.add(model);
      this.spend([COST.create[0], COST.create[1] + (first ? COST.firstOfModel : 0)]);
      this.put(slot + this.spot.worn, this.bytes(outfit, SHEET));
      this.w32(slot + this.spot.worn + 8, slot + this.spot.worn + 0x0c);
      this.put(slot + this.spot.worn + 0x0c, this.bytes(this.r32(outfit + 8), BODY));
    }
    this.f32(slot + 0xc0, this.r16(header + 0x28));
    this.f32(slot + 0xc8, this.r16(header + 0x2a));
    this.grounds.set(slot, this.tileOf(slot));
    [this.r16(header + 0x28) * 18 + 9, this.rf(header + 0x2c), this.r16(header + 0x2a) * 18 + 9].forEach((v, i) => this.f32(slot + 0xec + i * 4, v));
    this.slope(this.rf(slot + 0xec), this.rf(slot + 0xf4)).forEach((v, i) => this.f32(slot + 0x108 + i * 4, v));
    return slot;
  }

  modelsReady() {
    this.slowModels = false;
    for (const { at } of this.friends) this.w32(at + 4, this.r32(at + 4) | 2);
  }

  /** La acción en marcha termina: no se repite sola. */
  finish = () => this.friends.forEach(({ at, action }) => action && this.w32(at + this.spot.state, 2));

  /** Al volver de un combate, el juego solo carga los modelos de los suyos. */
  undress = () => this.friends.forEach(({ at }) => this.w32(at + this.spot.drawing, 0));
  /** Fuera de la pantalla el juego no los dibuja, y lo apunta. */
  cull = () => this.friends.forEach(({ at }) => this.w32(at + 8, this.r32(at + 8) | 0x80_0000));

  /** Una vuelta del bucle del juego. */
  tick() {
    const r = new Uint32Array(16);
    r[13] = STACK;
    this.dressTick();
    runArm({ r, load32: this.r32, store32: this.w32, calls: this.calls }, this.version.loopSite - 8, { maxSteps: 5000 });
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
      [POOL, SLOTS * this.spot.size],
      [SYSTEM + 0x1000, 0x1000],
      [LOADS, 0x4000],
      [BLOCK, 0x53_c000 - BLOCK],
      [this.version.loopSite, 4],
      [EVENTS, 0x10],
      [0x0f00_0000, 0x1000],
      [0x0f20_0000, 0x1000],
      [GAME_EVENT, 0x200],
      [SCRIPTS, 0x40],
    ].map(([at, size]) => [at, this.memory.read('main', { address: at, length: size })?.raw] as const);
    const [all, models, loading, hole] = [this.all, [...this.models], [...this.loading], this.hole];
    const [room, returning, ticks] = [this.room, [...this.returning], this.ticks];
    return () => {
      kept.forEach(([at, bytes]) => (bytes ? this.put(at, bytes) : this.drop(at)));
      const passed = this.ticks - ticks;
      this.models.clear();
      for (const model of models) this.models.add(model);
      this.loading.clear();
      for (const [slot, when] of loading) this.loading.set(slot, when + passed);
      [this.all, this.hole, this.returning] = [all, hole, returning.map((when) => when + passed)];
      this.spend([this.room[0] - room[0], this.room[1] - room[1]]);
      this.hole = hole;
    };
  }
}
