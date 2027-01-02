// Lo que se le pide al juego en el mapa: crear un personaje, quitarlo y mover a todos los nuestros. Son funciones suyas
// (por su huella) y dos trozos de código nuestro que las llaman, en memoria propia (ADR 0074).
import type { Memory } from '@ss-link/core';
import type { ActorLook } from '@ss-link/family-pokemon';
import { ArmFinder, assemble, type CallPlace, CALLER_SIZE, controlMemory, fingerprint, GameCaller, OwnMemory, type Vec3 } from '@ss-link/system-3ds';
import { program as xy } from '../game';
import type { Program, ProgramData } from '../programs';
import type { Game } from '../readers';
import type { MapCharacter } from './field';
import { bodyOf, lookOf, type Outfit, outfitSheet } from './outfit';

/** La ropa es de X e Y: en los otros dos, las funciones de vestir no están. */
const { loader: LOADER, heaps: HEAPS, outfit: OUTFIT } = xy.dress;

/**
 * Las funciones, por sus primeras instrucciones: la que crea un personaje y carga su modelo si no lo está, como hace el
 * juego en sus escenas (la otra, `0x3D41D8`, se para si falta); la que lo quita, y el juego suelta su modelo poco después
 * (la que además lo descarga, `0x3D5818`, se queda esperando con uno cargado así); las que lo ponen en un sitio, lo
 * giran y le dan una acción; la que dice cómo de alto e inclinado está el suelo en un punto; y las que miran el suelo de su casilla, dicen si ahí hay sombra (en la hierba alta, no) y se
 * la hacen si no tenía. En Rubí Omega y Zafiro Alfa son las mismas, con otros desplazamientos.
 */
const SHARED = {
  place: fingerprint('e92d4010 e1a04000 ec910a08 e28000e8'),
  turn: fingerprint('e92d4070 e1a04000 e1a05001 e2841028'),
  animate: fingerprint('e92d4070 e3520008 e1a04000'),
  slope: fingerprint('e92d40f0 e1a06001 e1a04000 e1a05002 ed2d8b04'),
};
const PRINTS = {
  xy: {
    ...SHARED,
    create: fingerprint('e92d41f0 e1a04000 e2847b06'),
    remove: fingerprint('e92d40f0 e1a04000 e3a01001 e59008ac'),
    tread: fingerprint('e92d40f0 e1a04000 e3e00000 ed2d8b02 e24dd084'),
    shade: fingerprint('e52d4004 e59018ac e2802b02'),
    shadow: fingerprint('e92d4010 e1a04000 e59f3080 e59418ac'),
  },
  oras: {
    ...SHARED,
    create: fingerprint('e92d41f0 e1a04000 e2847a03'),
    remove: fingerprint('e92d40f0 e1a04000 e3a01001 e59008b4'),
    tread: fingerprint('e92d4070 e1a04000 ed2d8b02 e24ddf7e'),
    shade: fingerprint('e52d4004 e59018b4 e2802b02'),
    shadow: fingerprint('e59018b4 e2802b02 e2822084 e2811a03 e2811e6b e3a03008'),
  },
} satisfies Record<ProgramData['programId'], unknown>;
type Functions = Record<keyof (typeof PRINTS)['xy'] | 'reserve', number>;
/**
 * Las de vestir: las que pasan la ropa de la partida al cuerpo de un conjunto, una por aspecto, y la que empieza a cargar sus
 * piezas. Sin ellas no se viste a nadie, y lo demás sigue igual.
 */
const DRESS_PRINTS = {
  boy: fingerprint('e92d4070 e24dd050 e1a04000 e28d0020'),
  girl: fingerprint('e92d4070 e24dd048 e1a04000 e1a0000d'),
  load: fingerprint('e1a0c000 e59f0020 e5900000 e3500000 0a000004'),
};
/** Y las de la pieza del mapa: pedir un conjunto y soltarlo. Las dos reciben a quien lleva la ropa y el conjunto. */
const FIELD_PRINTS = {
  request: fingerprint('e92d41f0 e1a05000 e1a06001 e3a04000 e3a07001'),
  release: fingerprint('e92d41f0 e1a05000 e1a06001 e3a04000 e1a01006'),
};
/** `loader`: dónde está el puntero a quien carga las piezas. */
type Dressing = Record<keyof typeof DRESS_PRINTS | 'loader', number>;
/** A cuánto del principio del código de la pieza del mapa. */
type FieldFunctions = Record<keyof typeof FIELD_PRINTS, number>;

/** Nuestra memoria: una página, en direcciones que el juego no usa. */
const OWN = {
  at: 0x0f00_0000,
  size: 0x1000,
  code: 0x40,
  header: 0x400,
  list: 0x500,
  event: 0x800,
  countdown: 0x840,
  functions: 0x850,
  outfit: 0x900,
  stamp: 0x980,
} as const;
/** En `OWN.outfit`: la ficha de un conjunto, su cuerpo y la ropa de la que sale. */
const SHEET = { body: 0x10, saved: 0x50, size: 0x60 } as const;

/**
 * Recibe el gestor, la ficha, la zona, cuántos huecos libres tiene que haber y el conjunto que lleva (o 0). Todo seguido: entre que existe y que lleva
 * su marca el juego no puede guardar la partida.
 */
const CREATE = `
create:
  push {r4, r5, r6, lr}
  ldr r12, =slots
  add r12, r0, r12
  ldr r5, [r12]
  ldrh r6, [r12, #4]
  mov r4, #0
count:
  cmp r6, #0
  beq counted
  ldr r12, [r5, #status]
  tst r12, #used
  addeq r4, r4, #1
  ldr r12, =slotSize
  add r5, r5, r12
  sub r6, r6, #1
  b count
counted:
  cmp r4, r3
  movlo r0, #0
  poplo {r4, r5, r6, pc}
  ldr r3, [sp, #16]
  ldr r12, =createCharacter
  blx r12
  cmp r0, #0
  popeq {r4, r5, r6, pc}
  ldr r1, [r0, #more]
  orr r1, r1, #unsaved
  str r1, [r0, #more]
  ldr r1, [r0, #status]
  orr r1, r1, #kept
  str r1, [r0, #status]
  pop {r4, r5, r6, pc}`;

/** Lo de cada uno en la lista de `UPDATE`: quién, su marca, hacia dónde mira (o nada), qué hace (o nada), dónde está y su casilla. */
const ENTRY = { size: 0x48, at: 0, tag: 4, facing: 8, action: 12, actionFacing: 16, transform: 20, newX: 64, newZ: 68 } as const;
const NOTHING = -1;
/**
 * Recibe la lista: cuántos son, y lo de cada uno. Si en ese hueco ya no está quien era, lo salta. La inclinación del suelo se
 * mira en cada paso, como hace el juego con los suyos: con la de donde nació, en otra cuesta el suelo le corta la sombra.
 */
const UPDATE = `
update:
  push {r4, r5, r6, lr}
  ldr r5, [r0]
  add r4, r0, #4
one:
  cmp r5, #0
  beq end
  ldr r6, [r4]
  ldr r0, [r6, #id]
  ldr r1, [r4, #tag]
  cmp r0, r1
  bne next
  ldr r0, [r6, #status]
  tst r0, #used
  beq next
  tst r0, #ready
  beq next
  mov r0, r6
  add r1, r4, #transform
  ldr r12, =placeCharacter
  blx r12
  sub sp, sp, #8
  mov r0, r6
  mov r1, sp
  add r2, r6, #up
  vldr s0, [r6, #placeX]
  vldr s1, [r6, #placeZ]
  ldr r12, =groundSlope
  blx r12
  add sp, sp, #8
  ldr r1, [r4, #newX]
  ldr r2, [r4, #newZ]
  ldr r3, [r6, #tileX]
  cmp r1, r3
  bne tread
  ldr r3, [r6, #tileZ]
  cmp r2, r3
  beq turn
tread:
  str r1, [r6, #tileX]
  str r2, [r6, #tileZ]
  mov r0, r6
  ldr r12, =treadTile
  blx r12
  mov r0, r6
  ldr r12, =shadeCharacter
  blx r12
  mov r0, r6
  ldr r12, =shadowCharacter
  blx r12
turn:
  ldr r1, [r4, #facing]
  cmn r1, #1
  beq act
  mov r0, r6
  ldr r12, =turnCharacter
  blx r12
act:
  ldr r1, [r4, #action]
  cmn r1, #1
  beq next
  mov r0, r6
  ldr r2, [r4, #actionFacing]
  ldr r12, =animateCharacter
  blx r12
next:
  add r4, r4, #entrySize
  sub r5, r5, #1
  b one
end:
  pop {r4, r5, r6, pc}`;

/**
 * Recibe a quien lleva la ropa, el conjunto y la función que lo pide. Se empieza a cargar aquí, y no cuando lo haría el juego,
 * para decirle que va en el segundo hueco del jugador antes de que lo mire: en cualquier otro caso, monta a las chicas sin
 * pelo y gasta tanto que con seis amigos se para. No llega a usar ese hueco, y `Wardrobe` lo devuelve cuando ha cargado.
 */
const WEAR = `
wear:
  push {r4, r5, r6, r7, r8, lr}
  mov r4, r0
  mov r5, r1
  mov r6, r2
  ldr r0, [r4, #general]
  ldr r1, [r4, #graphics]
  mov r2, r5
  ldr r12, =loadOutfit
  blx r12
  ldr r7, =loader
  ldr r7, [r7]
  ldr r7, [r7, #loads]
  mov r8, #loadCount
load:
  add r7, r7, #4
  ldr r0, [r7]
  cmp r0, #0
  beq another
  ldrb r1, [r0, #fresh]
  cmp r1, #1
  bne another
  ldrb r1, [r0, #loadMark]
  cmp r1, #0
  bne another
  mov r1, #1
  str r1, [r0, #place]
another:
  sub r8, r8, #1
  cmp r8, #0
  bne load
  mov r0, r4
  mov r1, r5
  blx r6
  pop {r4, r5, r6, r7, r8, pc}`;

/**
 * Las funciones de un evento que solo espera: puede empezar, no tiene nada que hacer al empezar, al acabar ni al borrarse, y
 * dura hasta que se agota la cuenta. La app la renueva en cada aviso: sin ella (o con otro estado guardado), acaba solo.
 */
const WAIT = `
start:
  mov r0, #1
  bx lr
nothing:
  bx lr
wait:
  ldr r1, =countdown
  ldr r0, [r1]
  cmp r0, #0
  moveq r0, #1
  bxeq lr
  sub r0, r0, #1
  str r0, [r1]
  mov r0, #0
  bx lr`;
/** La cuenta. Acelerada, la app solo ve uno de cada tantos fotogramas. */
const WAIT_FRAMES = 60;

/** La ficha de un personaje, como las de los mapas de la ROM. */
const HEADER = { size: 0x30, id: 0, model: 2, script: 0x0a, facing: 0x0c, width: 0x18, depth: 0x1a, item: 0x20, x: 0x28, z: 0x2a, height: 0x2c } as const;
/** El guion «no hace nada»: el juego no abre nada al hablarle, y el menú del amigo lo abre `talk.ts`. */
const NO_SCRIPT = 2000;

export interface Newcomer {
  id: number;
  model: number;
  facing: number;
  /** Su casilla y su altura. */
  x: number;
  z: number;
  height: number;
}
export interface Change {
  who: MapCharacter;
  position: Vec3;
  facing: number | null;
  action: number | null;
}

function ourCode(
  { map: { character: C, slots } }: Program,
  functions: Functions,
  dressing: Dressing | null,
): { bytes: Uint8Array; create: number; update: number; wear: number; wait: Uint8Array } {
  const { status, used, ready, noCollision, stays, more, unsaved, id, tileX, tileZ } = C;
  const place = C.transform + C.position;
  const { size: entrySize, tag, facing, action, actionFacing, transform, newX, newZ } = ENTRY;
  const { bytes, labels } = assemble(`${CREATE}\n${UPDATE}\n${WAIT}\n${WEAR}`, OWN.at + OWN.code, {
    slots,
    slotSize: C.size,
    status,
    used,
    ready,
    kept: noCollision | stays,
    more,
    unsaved,
    id,
    entrySize,
    tag,
    facing,
    action,
    actionFacing,
    transform,
    newX,
    newZ,
    tileX,
    tileZ,
    up: C.transform + C.up,
    placeX: place,
    placeZ: place + 8,
    createCharacter: functions.create,
    placeCharacter: functions.place,
    turnCharacter: functions.turn,
    animateCharacter: functions.animate,
    countdown: OWN.at + OWN.countdown,
    groundSlope: functions.slope,
    treadTile: functions.tread,
    shadeCharacter: functions.shade,
    shadowCharacter: functions.shadow,
    loadOutfit: dressing?.load ?? 0,
    loader: dressing?.loader ?? 0,
    general: HEAPS.general,
    graphics: HEAPS.graphics,
    loads: LOADER.list,
    loadCount: LOADER.count,
    fresh: LOADER.load.fresh,
    loadMark: LOADER.load.outfit + OUTFIT.mark,
    place: LOADER.load.place,
  });
  const table = [labels.nothing, labels.nothing, labels.start, labels.nothing, labels.wait, labels.nothing];
  if (bytes.length > OWN.header - OWN.code) throw new Error('el código no cabe en su sitio');
  return { bytes, create: labels.create, update: labels.update, wear: labels.wear, wait: words(table) };
}

const words = (values: readonly number[]) => new Uint8Array(Uint32Array.from(values).buffer);
/** La animación quiere la dirección al revés. */
const OPPOSITE = [1, 0, 3, 2, 7, 6, 5, 4];
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Las órdenes del mapa. Una cada vez: el juego la cumple en la vuelta siguiente. */
export class MapCommands {
  /** Lo último que se ha apuntado en `OWN.stamp`. Empieza al azar, para no coincidir con lo de otra sesión. */
  private stamp = Math.floor(Math.random() * 0x8000_0000);

  private readonly caller: GameCaller;
  private readonly own: OwnMemory;
  private readonly code: ReturnType<typeof ourCode>;

  private readonly memory: Memory;
  private readonly region: string;
  private readonly program: Program;

  private constructor(
    { memory, region, version: { program } }: Game,
    place: CallPlace,
    private readonly functions: Functions,
    private readonly dressing: Dressing | null,
  ) {
    [this.memory, this.region, this.program] = [memory, region, program];
    this.caller = new GameCaller(memory, region, place);
    this.own = new OwnMemory(memory, region, place, { at: OWN.at, size: OWN.size, func: functions.reserve });
    this.code = ourCode(program, functions, dressing);
  }

  /** Con las funciones del juego en marcha, o null si falta alguna. `place.block` es donde acaba su programa. */
  static find(game: Game, place: CallPlace): MapCommands | null {
    const { memory, region, version } = game;
    const { program, programId } = version;
    const view = memory.read(region, { address: program.start, length: place.block - program.start });
    if (!view) return null;
    const finder = new ArmFinder(view);
    const found = {
      ...Object.fromEntries(Object.entries(PRINTS[programId]).map(([name, print]) => [name, finder.only(print)])),
      reserve: controlMemory(finder),
    } as Record<keyof Functions, number | null>;
    if (!Object.values(found).every((at) => at !== null)) return null;
    const load = finder.only(DRESS_PRINTS.load);
    // La segunda instrucción lee dónde está quien carga.
    const [boy, girl, loader] = [finder.only(DRESS_PRINTS.boy), finder.only(DRESS_PRINTS.girl), load && finder.constantAt(load + 4)];
    return new MapCommands(game, place, found as Functions, boy && girl && load && loader ? { boy, girl, load, loader } : null);
  }

  running = () => this.caller.running();
  /** Lo que ha contestado la última orden: 0 si no se ha creado a nadie. */
  result = () => this.caller.result();

  /** Si se puede crear y mover: pide la memoria, si no está, y pone el código. Llámalo en cada fotograma mientras haga falta. */
  ready(): boolean {
    if (!this.own.ready()) return false;
    const at = { address: OWN.at + OWN.code, length: this.code.bytes.length };
    const now = this.memory.read(this.region, at)?.raw;
    // Un estado guardado puede traer el de otra versión de la app.
    return (
      !!now &&
      (same(now, this.code.bytes) ||
        this.memory.writeCode(this.region, [
          { address: at.address, bytes: this.code.bytes },
          { address: OWN.at + OWN.functions, bytes: this.code.wait },
        ]))
    );
  }

  /** Dónde está el puntero a quien carga las piezas de la ropa, o null si no se sabe vestir a nadie. */
  get loader(): number | null {
    return this.dressing?.loader ?? null;
  }

  /** Busca en el código de la pieza del mapa. Es un mega: basta con una vez, porque siempre están a la misma distancia. */
  findInField(code: { address: number; length: number }): FieldFunctions | null | undefined {
    const view = this.memory.read(this.region, code);
    if (!view) return undefined;
    const finder = new ArmFinder(view);
    const [request, release] = [finder.only(FIELD_PRINTS.request), finder.only(FIELD_PRINTS.release)];
    return request && release ? { request: request - code.address, release: release - code.address } : null;
  }

  /**
   * Si el juego viene del fotograma anterior: deja una cuenta en nuestra memoria, que un estado guardado también lleva, y mira
   * si sigue siendo la suya. Llámalo en cada fotograma.
   */
  continues(): boolean {
    const at = OWN.at + OWN.stamp;
    // Hasta que la memoria es nuestra tiene que seguir a cero.
    if (!this.own.taken()) return false;
    const same = this.memory.read(this.region, { address: at, length: 4 })?.u32(at) === this.stamp;
    this.stamp = (this.stamp + 1) >>> 0;
    this.memory.write(this.region, at, words([this.stamp]));
    return same;
  }

  /** Pasa la ropa de una partida al cuerpo de un conjunto, que queda en `converted`. */
  convert(look: ActorLook, saved: Uint8Array): boolean {
    if (!this.dressing || this.running()) return false;
    const raw = new Uint8Array(SHEET.size);
    raw.set(saved, SHEET.saved);
    const at = OWN.at + OWN.outfit;
    return this.memory.write(this.region, at, raw) && this.caller.start({ func: this.dressing[look], args: [at + SHEET.body, at + SHEET.saved] });
  }
  /** El cuerpo de la última `convert`, si ya ha acabado y no se ha pedido otra cosa. */
  converted(): Uint8Array | null {
    const at = OWN.at + OWN.outfit + SHEET.body;
    return this.result() === null ? null : (this.memory.read(this.region, { address: at, length: OUTFIT.bodySize })?.raw.slice() ?? null);
  }

  /** Empieza a cargar un conjunto. `request` y `release` son las direcciones de las funciones de la pieza del mapa. */
  wear = (system: number, request: number, outfit: Outfit): boolean =>
    this.dressing !== null && this.lay(outfit) && this.caller.start({ func: this.code.wear, args: [system, OWN.at + OWN.outfit, request] });
  release = (system: number, release: number, outfit: Outfit): boolean =>
    this.lay(outfit) && this.caller.start({ func: release, args: [system, OWN.at + OWN.outfit] });

  /** Deja un conjunto donde lo va a leer el juego. */
  private lay(outfit: Outfit): boolean {
    const [raw, at] = [new Uint8Array(SHEET.size), OWN.at + OWN.outfit];
    raw.set(outfitSheet(lookOf(outfit), at + SHEET.body));
    raw.set(bodyOf(outfit), SHEET.body);
    return !this.running() && this.memory.write(this.region, at, raw);
  }

  /** `outfit`, solo con un modelo de los que se visten y con sus piezas ya cargadas. */
  create(manager: number, zone: number, who: Newcomer, outfit: Outfit | null): boolean {
    const raw = new Uint8Array(HEADER.size);
    const view = new DataView(raw.buffer);
    const fields: [number, number][] = [
      [HEADER.id, who.id],
      [HEADER.model, who.model],
      [HEADER.script, NO_SCRIPT],
      [HEADER.facing, who.facing],
      [HEADER.width, 1],
      [HEADER.depth, 1],
      [HEADER.item, 0xffff],
      [HEADER.x, who.x],
      [HEADER.z, who.z],
    ];
    for (const [at, value] of fields) view.setUint16(at, value, true);
    view.setFloat32(HEADER.height, who.height, true);
    const header = OWN.at + OWN.header;
    return (
      !this.running() &&
      this.memory.write(this.region, header, raw) &&
      (outfit === null || this.lay(outfit)) &&
      this.caller.start({ func: this.code.create, args: [manager, header, zone, this.program.map.spare + 1, outfit === null ? 0 : OWN.at + OWN.outfit] })
    );
  }

  remove = (who: MapCharacter): boolean =>
    this.caller.start({ func: this.functions.remove, args: [who.at], onlyIf: { address: who.at + this.program.map.character.id, value: who.tag } });

  /** Para al jugador con un evento nuestro. Solo cuando el juego no tiene otro. */
  hold(events: number): boolean {
    const event = new Uint8Array(this.program.event.size);
    event.set(words([OWN.at + OWN.functions]));
    return (
      this.ready() &&
      this.count(WAIT_FRAMES) &&
      this.memory.write(this.region, OWN.at + OWN.event, event) &&
      this.memory.write(this.region, events, words([OWN.at + OWN.event]))
    );
  }
  holding = (event: number): boolean => event === OWN.at + OWN.event;
  /** Que siga parado. */
  wait = () => void this.count(WAIT_FRAMES);
  letGo = () => void this.count(0);
  private count = (frames: number): boolean => this.memory.write(this.region, OWN.at + OWN.countdown, words([frames]));

  update(changes: readonly Change[]): boolean {
    const raw = new Uint8Array(4 + changes.length * ENTRY.size);
    const view = new DataView(raw.buffer);
    view.setUint32(0, changes.length, true);
    changes.forEach(({ who, position, facing, action }, i) => {
      const at = 4 + i * ENTRY.size;
      view.setUint32(at + ENTRY.at, who.at, true);
      view.setUint32(at + ENTRY.tag, who.tag, true);
      view.setInt32(at + ENTRY.facing, facing ?? NOTHING, true);
      view.setInt32(at + ENTRY.action, action ?? NOTHING, true);
      view.setUint32(at + ENTRY.actionFacing, OPPOSITE[facing ?? who.facing] ?? 0, true);
      raw.set(who.transform, at + ENTRY.transform);
      position.forEach((v, axis) => view.setFloat32(at + ENTRY.transform + this.program.map.character.position + axis * 4, v, true));
      view.setFloat32(at + ENTRY.newX, Math.floor(position[0] / this.program.tile), true);
      view.setFloat32(at + ENTRY.newZ, Math.floor(position[2] / this.program.tile), true);
    });
    const list = OWN.at + OWN.list;
    return !this.running() && this.memory.write(this.region, list, raw) && this.caller.start({ func: this.code.update, args: [list] });
  }
}

/** Si el final del programa da para lo que necesita `GameCaller`. */
export const fits = (from: number, to: number) => to - from >= CALLER_SIZE;
