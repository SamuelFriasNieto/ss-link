// Lo que se le pide al juego en el mapa: crear un personaje, quitarlo y mover a todos los nuestros. Son funciones suyas
// (por su huella) y dos trozos de código nuestro que las llaman, en memoria propia (ADR 0074).
import type { Memory } from '@ss-link/core';
import { ArmFinder, assemble, type CallPlace, CALLER_SIZE, controlMemory, fingerprint, GameCaller, OwnMemory, type Vec3 } from '@ss-link/system-3ds';
import { program } from '../game';
import type { MapCharacter } from './field';

const { character: C, slots: SLOTS } = program.map;

/**
 * Las funciones, por sus primeras instrucciones: la que crea un personaje y carga su modelo si no lo está, como hace el
 * juego en sus escenas (la otra, `0x3D41D8`, se para si falta); la que lo quita, y el juego suelta su modelo poco después
 * (la que además lo descarga, `0x3D5818`, se queda esperando con uno cargado así); las que lo ponen en un sitio, lo
 * giran y le dan una acción; y las que miran el suelo de su casilla, dicen si ahí hay sombra (en la hierba alta, no) y se
 * la hacen si no tenía.
 */
const PRINTS = {
  create: fingerprint('e92d41f0 e1a04000 e2847b06'),
  remove: fingerprint('e92d40f0 e1a04000 e3a01001 e59008ac'),
  place: fingerprint('e92d4010 e1a04000 ec910a08 e28000e8'),
  turn: fingerprint('e92d4070 e1a04000 e1a05001 e2841028'),
  tread: fingerprint('e92d40f0 e1a04000 e3e00000 ed2d8b02 e24dd084'),
  shade: fingerprint('e52d4004 e59018ac e2802b02'),
  shadow: fingerprint('e92d4010 e1a04000 e59f3080 e59418ac'),
  animate: fingerprint('e92d4070 e3520008 e1a04000'),
};
type Functions = Record<keyof typeof PRINTS | 'reserve', number>;

/** Nuestra memoria: una página, en direcciones que el juego no usa. */
const OWN = { at: 0x0f00_0000, size: 0x1000, code: 0x40, header: 0x400, list: 0x500, event: 0x800, countdown: 0x840, functions: 0x850 } as const;

/**
 * Recibe el gestor, la ficha, la zona y cuántos huecos libres tiene que haber. Todo seguido: entre que existe y que lleva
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
  mov r3, #0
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
/** Recibe la lista: cuántos son, y lo de cada uno. Si en ese hueco ya no está quien era, lo salta. */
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

function ourCode(functions: Functions): { bytes: Uint8Array; create: number; update: number; wait: Uint8Array } {
  const { status, used, ready, noCollision, stays, more, unsaved, id, tileX, tileZ } = C;
  const { size: entrySize, tag, facing, action, actionFacing, transform, newX, newZ } = ENTRY;
  const { bytes, labels } = assemble(`${CREATE}\n${UPDATE}\n${WAIT}`, OWN.at + OWN.code, {
    slots: SLOTS,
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
    createCharacter: functions.create,
    placeCharacter: functions.place,
    turnCharacter: functions.turn,
    animateCharacter: functions.animate,
    countdown: OWN.at + OWN.countdown,
    treadTile: functions.tread,
    shadeCharacter: functions.shade,
    shadowCharacter: functions.shadow,
  });
  const table = [labels.nothing, labels.nothing, labels.start, labels.nothing, labels.wait, labels.nothing];
  if (bytes.length > OWN.header - OWN.code) throw new Error('el código no cabe en su sitio');
  return { bytes, create: labels.create, update: labels.update, wait: words(table) };
}

const words = (values: readonly number[]) => new Uint8Array(Uint32Array.from(values).buffer);
/** La animación quiere la dirección al revés. */
const OPPOSITE = [1, 0, 3, 2, 7, 6, 5, 4];
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Las órdenes del mapa. Una cada vez: el juego la cumple en la vuelta siguiente. */
export class MapCommands {
  private readonly caller: GameCaller;
  private readonly own: OwnMemory;
  private readonly code: ReturnType<typeof ourCode>;

  private constructor(
    private readonly memory: Memory,
    private readonly region: string,
    place: CallPlace,
    private readonly functions: Functions,
  ) {
    this.caller = new GameCaller(memory, region, place);
    this.own = new OwnMemory(memory, region, place, { at: OWN.at, size: OWN.size, func: functions.reserve });
    this.code = ourCode(functions);
  }

  /** Con las funciones del juego en marcha, o null si falta alguna. `place.block` es donde acaba su programa. */
  static find(memory: Memory, region: string, place: CallPlace): MapCommands | null {
    const view = memory.read(region, { address: program.start, length: place.block - program.start });
    if (!view) return null;
    const finder = new ArmFinder(view);
    const found = {
      ...Object.fromEntries(Object.entries(PRINTS).map(([name, print]) => [name, finder.only(print)])),
      reserve: controlMemory(finder),
    } as Record<keyof Functions, number | null>;
    return Object.values(found).every((at) => at !== null) ? new MapCommands(memory, region, place, found as Functions) : null;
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

  create(manager: number, zone: number, who: Newcomer): boolean {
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
      this.caller.start({ func: this.code.create, args: [manager, header, zone, program.map.spare + 1] })
    );
  }

  remove = (who: MapCharacter): boolean =>
    this.caller.start({ func: this.functions.remove, args: [who.at], onlyIf: { address: who.at + C.id, value: who.tag } });

  /** Para al jugador con un evento nuestro. Solo cuando el juego no tiene otro. */
  hold(events: number): boolean {
    const event = new Uint8Array(program.event.size);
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
      position.forEach((v, axis) => view.setFloat32(at + ENTRY.transform + C.position + axis * 4, v, true));
      view.setFloat32(at + ENTRY.newX, Math.floor(position[0] / program.tile), true);
      view.setFloat32(at + ENTRY.newZ, Math.floor(position[2] / program.tile), true);
    });
    const list = OWN.at + OWN.list;
    return !this.running() && this.memory.write(this.region, list, raw) && this.caller.start({ func: this.code.update, args: [list] });
  }
}

/** Si el final del programa da para lo que necesita `GameCaller`. */
export const fits = (from: number, to: number) => to - from >= CALLER_SIZE;
