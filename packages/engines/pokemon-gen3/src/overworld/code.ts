// El código que se mete en Esmeralda para tener amigos en el mapa (ADR 0028). Va al final de la ROM, en lo que el juego no
// usa: la que hay en memoria, porque el archivo no se toca. Como la RAM no guarda ningún puntero a él, un estado de guardado
// con amigos se puede abrir en una sesión que aún no lo ha puesto. Salvo uno: el que se guardó con el juego en mitad de `frame`,
// que lleva en la pila por dónde seguir. Por eso se pone en cuanto hay memoria, sin esperar a que haya mapa.
//
// Cinco funciones del juego saltan a las nuestras, que las sustituyen enteras:
// - `frame`, la de cada fotograma del mapa: antes de lo suyo hace la llamada que haya pedida en el buzón. Lo suyo pasa por
//   `step`, que apunta la A que el juego no ha usado y, mientras se habla con un amigo, no le deja ver las teclas (`talk.ts`);
// - `save`, la que copia los personajes a la partida: deja vacío el sitio de los amigos;
// - `collide`, si alguien choca con otro, y `at`, quién hay en una casilla (al pulsar A): no ven a los amigos;
// - `free`, qué hueco le toca a un personaje nuevo: si no queda ninguno, un amigo cede el suyo a uno del juego.
import type { Memory, MemoryPiece } from '@ss-link/core';
import { assemble } from '@ss-link/system-nds';
import type { GameFunction, GameVersion, MapFunction } from '../versions';

/** Los números de los amigos entre los personajes del mapa. El juego no los usa. */
export const FIRST_ID = 200;
export const MAX_FRIENDS = 7;

/**
 * En la ROM, el juego acaba antes en todas las versiones, y desde ahí está rellena de `FILLER`. Al final de ese hueco van el texto instantáneo
 * (`BLOCK`, en `instant-text.ts`) y, en los últimos 476 bytes, el sonido (`system-gba`).
 */
export const CODE_AT = 0x08f0_0000;
/** Aparte de lo demás, para que no se mueva si `step` cambia: un estado guardado a mitad de `frame` lleva por dónde seguir. */
const STEP_AT = 0x08f0_0800;
const LOOKS_AT = 0x08f0_1000;
const FILLER = 0xff;
/** El buzón, en la parte de la RAM que el juego no usa. */
export const BOX_AT = 0x0203_f000;
/**
 * En palabras. `state`: 0, vacío; 1, pedida; 2, haciéndose. `pressed`: los fotogramas que aún vale la última A que el juego no
 * ha usado. `hold`: los que le quedan sin ver las teclas. Si cambian, cambia el código.
 */
export const BOX = { state: 0, func: 1, args: 2, ifAddress: 9, ifValue: 10, pressed: 11, hold: 12 } as const;
const MAX_ARGS = 7;
const CALL_WORDS = BOX.ifValue + 1;
/** Sin que se renueve la espera, el jugador vuelve a moverse tras estos fotogramas: la app puede haberse cerrado. */
const HOLD_FRAMES = 60;

const SOURCE = `
frame:
  push {r4, r5, r6, lr}
  sub sp, #16
  ldr r4, =main
  ldr r0, [r4, #4]
  ldr r1, =fieldScreen
  cmp r0, r1
  bne out
  ldr r5, =box
  ldr r0, [r5, #0]
  cmp r0, #1
  bne game
  movs r0, #2
  str r0, [r5, #0]
  ldr r0, [r5, #36]
  cmp r0, #0
  beq call
  ldr r0, [r0, #0]
  ldr r1, [r5, #40]
  cmp r0, r1
  bne finished
call:
  ldr r0, [r5, #24]
  str r0, [sp, #0]
  ldr r0, [r5, #28]
  str r0, [sp, #4]
  ldr r0, [r5, #32]
  str r0, [sp, #8]
  ldr r0, [r5, #8]
  ldr r1, [r5, #12]
  ldr r2, [r5, #16]
  ldr r3, [r5, #20]
  ldr r6, [r5, #4]
  bl far
finished:
  movs r0, #0
  str r0, [r5, #0]
game:
  movs r2, #46
  ldrh r0, [r4, r2]
  movs r2, #44
  ldrh r1, [r4, r2]
  ldr r6, =step
  bl far
out:
  add sp, #16
  pop {r4, r5, r6, pc}
.pool

save:
  push {r4, r5, r6, r7, lr}
  ldr r0, =objects
  ldr r1, =block1
  ldr r1, [r1, #0]
  ldr r2, =saved
  adds r1, r1, r2
  movs r2, #16
saveEach:
  ldrb r3, [r0, #0]
  lsls r3, r3, #31
  beq saveCopy
  ldrb r3, [r0, #8]
  subs r3, #200
  cmp r3, #7
  bhs saveCopy
  movs r3, #0
  movs r4, #0
saveClear:
  str r3, [r1, r4]
  adds r4, #4
  cmp r4, #36
  bne saveClear
  movs r3, #255
  strb r3, [r1, #8]
  strb r3, [r1, #9]
  strb r3, [r1, #10]
  strb r3, [r1, #28]
  b saveNext
saveCopy:
  movs r4, #0
saveWord:
  ldr r3, [r0, r4]
  str r3, [r1, r4]
  adds r4, #4
  cmp r4, #36
  bne saveWord
saveNext:
  adds r0, #36
  adds r1, #36
  subs r2, #1
  bne saveEach
  pop {r4, r5, r6, r7, pc}
.pool

collide: ; r0: quién se mueve; r1 y r2: adónde
  push {r4, r5, r6, r7, lr}
  lsls r1, r1, #16
  lsrs r1, r1, #16
  lsls r2, r2, #16
  lsrs r2, r2, #16
  ldrb r7, [r0, #11]
  lsls r7, r7, #28
  lsrs r7, r7, #28
  ldr r4, =objects
  movs r5, #16
collideEach:
  cmp r4, r0
  beq collideNext
  ldrb r3, [r4, #0]
  lsls r3, r3, #31
  beq collideNext
  ldrb r3, [r4, #8]
  subs r3, #200
  cmp r3, #7
  blo collideNext
  ldrh r3, [r4, #16]
  cmp r3, r1
  bne collideBefore
  ldrh r3, [r4, #18]
  cmp r3, r2
  beq collideHeight
collideBefore: ; la casilla de la que se está yendo
  ldrh r3, [r4, #20]
  cmp r3, r1
  bne collideNext
  ldrh r3, [r4, #22]
  cmp r3, r2
  bne collideNext
collideHeight:
  ldrb r3, [r4, #11]
  lsls r3, r3, #28
  lsrs r3, r3, #28
  beq collideYes
  cmp r7, #0
  beq collideYes
  cmp r3, r7
  beq collideYes
collideNext:
  adds r4, #36
  subs r5, #1
  bne collideEach
  movs r0, #0
  pop {r4, r5, r6, r7, pc}
collideYes:
  movs r0, #1
  pop {r4, r5, r6, r7, pc}
.pool

at: ; r0 y r1: la casilla; r2: la altura, o 0 si da igual
  push {r4, r5, r6, r7, lr}
  lsls r0, r0, #16
  lsrs r0, r0, #16
  lsls r1, r1, #16
  lsrs r1, r1, #16
  lsls r2, r2, #24
  lsrs r2, r2, #24
  ldr r4, =objects
  movs r5, #0
atEach:
  ldrb r3, [r4, #0]
  lsls r3, r3, #31
  beq atNext
  ldrb r3, [r4, #8]
  subs r3, #200
  cmp r3, #7
  blo atNext
  ldrh r3, [r4, #16]
  cmp r3, r0
  bne atNext
  ldrh r3, [r4, #18]
  cmp r3, r1
  bne atNext
  ldrb r3, [r4, #11]
  lsls r3, r3, #28
  lsrs r3, r3, #28
  beq atFound
  cmp r2, #0
  beq atFound
  cmp r3, r2
  beq atFound
atNext:
  adds r4, #36
  adds r5, #1
  cmp r5, #16
  bne atEach
atFound: ; 16: nadie
  movs r0, r5
  pop {r4, r5, r6, r7, pc}
.pool

free: ; r0 a r2: el número y el mapa del nuevo; r3: dónde dejar su hueco. Contesta 1 si no puede ser
  push {r4, r5, r6, r7, lr}
  sub sp, #4
  str r3, [sp, #0]
  ldr r4, =objects
  movs r5, #0
  movs r6, #16
  movs r7, #16
freeEach:
  ldrb r3, [r4, #0]
  lsls r3, r3, #31
  bne freeUsed
  cmp r6, #16
  bne freeNext
  movs r6, r5
  b freeNext
freeUsed:
  ldrb r3, [r4, #8]
  cmp r3, r0
  bne freeOther
  ldrb r3, [r4, #9]
  cmp r3, r1
  bne freeOther
  ldrb r3, [r4, #10]
  cmp r3, r2
  beq freeNone
freeOther:
  ldrb r3, [r4, #8]
  subs r3, #200
  cmp r3, #7
  bhs freeNext
  movs r7, r5
freeNext:
  adds r4, #36
  adds r5, #1
  cmp r5, #16
  bne freeEach
  cmp r6, #16
  bne freeGive
  subs r0, #200
  cmp r0, #7
  blo freeNone
  cmp r7, #16
  beq freeNone
  movs r0, #36
  muls r0, r7
  ldr r4, =objects
  adds r0, r0, r4
  ldr r6, =remove
  bl far
  movs r6, r7
freeGive:
  ldr r3, [sp, #0]
  strb r6, [r3, #0]
  movs r0, #0
  b freeDone
freeNone:
  movs r0, #1
freeDone:
  add sp, #4
  pop {r4, r5, r6, r7, pc}
.pool

far: ; la GBA no tiene blx: se llama con un bl a esto
  bx r6
`;

/** La A que se acaba de pulsar vale 30 fotogramas: acelerado, el motor no mira en todos. */
const STEP = `
step: ; r0: las teclas nuevas; r1: las pulsadas
  push {r4, r5, r6, lr}
  ldr r4, =box
  ldr r2, [r4, #48]
  cmp r2, #0
  beq stepGame
  subs r2, #1
  str r2, [r4, #48]
  movs r0, #0
  movs r1, #0
stepGame:
  movs r5, r0
  ldr r6, =fieldStep
  bl stepFar
  ldr r0, [r4, #44]
  cmp r0, #0
  beq stepFresh
  subs r0, #1
  str r0, [r4, #44]
stepFresh:
  lsls r5, r5, #31
  beq stepDone
  ldr r0, =locked ; el juego la ha usado
  ldrb r0, [r0, #0]
  cmp r0, #0
  bne stepDone
  ldr r0, =avatar ; a mitad de un paso, el juego no la mira
  ldrb r0, [r0, #3]
  cmp r0, #1
  beq stepDone
  movs r0, #30
  str r0, [r4, #44]
stepDone:
  pop {r4, r5, r6, pc}
stepFar:
  bx r6
`;

/** En el primer bloque de la partida, los personajes del mapa. */
const SAVED_OBJECTS = 0xa30;

/** Lo que ocupa cada función y su huella (`fingerprint`), iguales en todas las versiones. */
export const FINGERPRINTS: Record<MapFunction, readonly [size: number, hash: number]> = {
  fieldRoutine: [0x20, 0xb1d556b8],
  fieldScreen: [0x2c, 0x2162e2d9],
  fieldStep: [0x56, 0x3fbbd57a],
  saveObjects: [0x48, 0xb2df1e12],
  collides: [0x7a, 0x9e784e25],
  freeObject: [0xa0, 0xe73a8f2c],
  objectAt: [0x66, 0x1edb9ad6],
  spawn: [0x68, 0x4a2dc7ae],
  remove: [0x14, 0x33fde561],
  tintPalette: [0xe8, 0x8480ab66],
  surfMount: [0x78, 0x43245a8c],
  updateSurfMount: [0x58, 0xcc085f22],
  destroySprite: [0x68, 0x5cec9789],
};

const ROM = { from: 0x0800_0000, to: 0x0900_0000 };
const isCall = (a: number, b: number) => (a & 0xf800) === 0xf000 && (b & 0xf800) === 0xf800;

/** Resume el código de una función sin lo que cambia de una versión a otra: adónde llaman los `bl` y los punteros a la ROM. */
export function fingerprint(code: Uint8Array): number {
  const half = Array.from({ length: code.length >> 1 }, (_, i) => code[i * 2] | (code[i * 2 + 1] << 8));
  for (let i = 0; i + 1 < half.length; i++) if (isCall(half[i], half[i + 1])) half[i] = half[++i] = 0;
  for (let i = 0; i + 1 < half.length; i += 2) {
    const word = (half[i] | (half[i + 1] << 16)) >>> 0;
    if (word >= ROM.from && word < ROM.to) half[i] = half[i + 1] = 1;
  }
  return half.reduce((hash, h) => Math.imul(hash ^ h, 0x0100_0193) >>> 0, 0x811c_9dc5);
}

const halves = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);
const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);
const wordAt = (word: number) => BOX_AT + word * 4;
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** El salto, en el principio de la función: `ldr r3, [pc]; bx r3`. */
const jump = (to: number) => halves(0x4b00, 0x4718, to & 0xffff, to >>> 16);
/** El de una función con cuatro datos, que lleva el último en r3: `push {r3}; ldr r3, …; mov r12, r3; pop {r3}; bx r12`. */
const jumpKeepingR3 = (to: number) => halves(0xb408, 0x4b02, 0x469c, 0xbc08, 0x4760, 0x46c0, to & 0xffff, to >>> 16);

/** El código para esa versión y dónde empieza cada parte. */
export function buildCode({ functions, main, objects, saveBlock1, controlsLocked, avatar }: GameVersion) {
  const step = assemble(STEP, STEP_AT, { box: BOX_AT, fieldStep: functions.fieldStep | 1, locked: controlsLocked, avatar });
  const { bytes, labels } = assemble(SOURCE, CODE_AT, {
    main,
    objects,
    block1: saveBlock1,
    saved: SAVED_OBJECTS,
    box: BOX_AT,
    fieldScreen: functions.fieldScreen | 1,
    step: STEP_AT | 1,
    remove: functions.remove | 1,
  });
  if (bytes.length > STEP_AT - CODE_AT) throw new Error('El código no cabe antes de `step`');
  const all = new Uint8Array(STEP_AT - CODE_AT + step.bytes.length).fill(FILLER);
  all.set(bytes);
  all.set(step.bytes, STEP_AT - CODE_AT);
  return { bytes: all, labels };
}

/**
 * Los dibujos que el juego no usa (seis muñecos): en su lugar van copias de los del protagonista con otra paleta, para
 * quien no es como el jugador. Con los suyos, crear a la chica cambiaría los colores del chico que juega.
 */
export const COPIES = { boy: { of: [0, 1, 2], at: 76 }, girl: { of: [89, 90, 92], at: 79 } } as const;
/** La paleta de esas copias: es la del reflejo de unos pocos personajes especiales. */
export const COPY_PALETTE = 11;
/** `reflection`: sin paleta de reflejo. Junto al agua, el juego buscaría la de la 11, y al no haberla se queda parado para siempre. */
const LOOK = { size: 0x24, reflectionTag: 0x04, palette: 0x0c, noReflection: 0x11ff, noReflectionLoad: 0x80, paletteMask: 0x0f };

export interface GameCall {
  /** Por su nombre, o la dirección de una nuestra. */
  func: GameFunction | number;
  /** Siete como mucho. */
  args: readonly number[];
  /** Solo se llama si en esa dirección sigue habiendo ese valor. */
  onlyIf?: { address: number; value: number };
}

export class GameCode {
  private state: 'unknown' | 'installed' | null = null;

  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    private readonly version: GameVersion,
  ) {}

  /** Lo pone si no está. False, sin haber tocado nada, si el programa no es el que conocemos. */
  install(): boolean {
    // La consola no tiene memoria hasta su primer fotograma.
    if (this.state === null && this.view(CODE_AT, 4)) this.state = this.put() ? 'installed' : 'unknown';
    return this.state === 'installed';
  }

  get unknown(): boolean {
    return this.state === 'unknown';
  }

  /** Deja pedida una llamada, que el juego hará en el fotograma siguiente. False si hay otra sin hacer. */
  start({ func, args, onlyIf }: GameCall): boolean {
    if (args.length > MAX_ARGS) throw new Error(`Una función del juego recibe ${MAX_ARGS} datos como mucho`);
    if (this.state !== 'installed' || this.running()) return false;
    const box = new Array<number>(CALL_WORDS).fill(0);
    box[BOX.state] = 1;
    box[BOX.func] = (typeof func === 'number' ? func : this.version.functions[func]) | 1;
    args.forEach((v, i) => (box[BOX.args + i] = v));
    if (onlyIf) [box[BOX.ifAddress], box[BOX.ifValue]] = [onlyIf.address, onlyIf.value];
    this.memory.write(this.region, BOX_AT, words(...box));
    return true;
  }

  /** Si la última sigue sin acabar: un fotograma puede terminar con el juego en mitad de ella. */
  running(): boolean {
    return (this.view(BOX_AT, 4)?.u32(BOX_AT) ?? 0) !== 0;
  }

  /** Retira la pedida que el juego aún no ha empezado: se la encontraría en otro mapa. */
  cancel(): void {
    if (this.state === 'installed' && this.view(BOX_AT, 4)?.u32(BOX_AT) === 1) this.memory.write(this.region, BOX_AT, words(0));
  }

  /** Si se ha pulsado A y el juego no la ha usado. Solo se dice una vez. */
  takePress(): boolean {
    return this.take(BOX.pressed);
  }

  /** El juego deja de ver las teclas. Hay que repetirlo en cada aviso: si no, caduca. */
  hold(): void {
    if (this.state === 'installed') this.memory.write(this.region, wordAt(BOX.hold), words(HOLD_FRAMES));
  }

  /** Vuelve a verlas. */
  letGo(): void {
    this.take(BOX.hold);
  }

  private take(word: number): boolean {
    const at = wordAt(word);
    if (this.state !== 'installed' || !this.view(at, 4)?.u32(at)) return false;
    return this.memory.write(this.region, at, words(0));
  }

  private view = (address: number, length: number) => this.memory.read(this.region, { address, length });

  private put(): boolean {
    const { functions, namedAt } = this.version;
    const { bytes, labels } = buildCode(this.version);
    const hooks: MemoryPiece[] = [
      { address: functions.fieldRoutine, bytes: jump(labels.frame | 1) },
      { address: functions.saveObjects, bytes: jump(labels.save | 1) },
      { address: functions.collides, bytes: jump(labels.collide | 1) },
      { address: functions.objectAt, bytes: jump(labels.at | 1) },
      { address: functions.freeObject, bytes: jumpKeepingR3(labels.free | 1) },
    ];
    // Otra sesión con el mismo juego abierto ya lo ha puesto.
    const now = this.view(CODE_AT, bytes.length)?.raw;
    if (now && sameBytes(now, bytes) && hooks.every((h) => sameBytes(this.view(h.address, h.bytes.length)!.raw, h.bytes))) return true;

    const known = (Object.keys(FINGERPRINTS) as MapFunction[]).every((name) => {
      const [size, hash] = FINGERPRINTS[name];
      const code = this.view(functions[name], size);
      return code !== null && fingerprint(code.raw) === hash;
    });
    if (!known) return false;
    const table = this.view(ROM.from + namedAt.graphics, 4)?.u32(ROM.from + namedAt.graphics) ?? 0;
    const copies = Object.values(COPIES).flatMap(({ of, at }) => of.map((graphic, i) => ({ graphic, id: at + i })));
    const looks = copies.flatMap(({ graphic, id }, i): MemoryPiece[] => {
      const from = this.view(table + graphic * 4, 4)?.u32(table + graphic * 4) ?? 0;
      const look = this.view(from, LOOK.size)?.raw.slice();
      if (!look) return [];
      look.set(halves(LOOK.noReflection), LOOK.reflectionTag);
      look[LOOK.palette] = (look[LOOK.palette] & ~LOOK.paletteMask) | COPY_PALETTE | LOOK.noReflectionLoad;
      const address = LOOKS_AT + i * LOOK.size;
      return [
        { address, bytes: look },
        { address: table + id * 4, bytes: words(address) },
      ];
    });
    const room = this.view(CODE_AT, LOOKS_AT - CODE_AT + copies.length * LOOK.size)?.raw;
    if (looks.length !== copies.length * 2 || !room?.every((b) => b === FILLER)) return false;
    return this.memory.writeCode(this.region, [{ address: CODE_AT, bytes }, ...looks, ...hooks]);
  }
}
