// Pide al juego que ejecute una de sus funciones, sin tocar el emulador (ADR 0028). En la memoria que el juego declara
// libre van un trocito de código y un buzón con lo que hay que llamar. El código se engancha a una tarea del juego, que
// lo ejecuta una vez dentro de su bucle normal: lo primero que hace es dejar la tarea como estaba, y al acabar sigue con
// lo que la tarea tenía que hacer.
import type { Memory } from '@ss-link/core';

export interface GameCall {
  func: number;
  /** Siete como mucho. */
  args: number[];
  /** Solo se llama si, en ese momento, en esa dirección sigue habiendo ese valor. */
  onlyIf?: { address: number; value: number };
  /** Para lo que crea un personaje: en cuanto existe, recibe este número y estas marcas, antes de que el juego siga. */
  tag?: { id: number; flags: number; /** Las de la palabra siguiente, en los juegos que las reparten en dos. */ more?: number };
}

/**
 * Dónde apunta el sistema de la consola el principio y el final de la memoria que el juego no usa (`OS_GetMainArenaLo/Hi`).
 * Es del sistema de Nintendo: está en el mismo sitio en todos los juegos.
 */
export interface FreeArea {
  freeFrom: number;
  freeTo: number;
  /** Entre qué direcciones puede estar. */
  ram: { from: number; to: number };
}

/** Lo que ocupa `GameCaller`, al final de esa memoria: la marca, el código y el buzón. */
export const CALLER_SIZE = 0x100;
const SIZE = CALLER_SIZE;
const CODE_AT = 4;
const BOX_AT = 0x80;
const MARK = 0x4b4c5353; // "SSLK"

/** Los campos del buzón, en palabras. Si cambian, cambia el código. */
const BOX = { func: 0, args: 1, ifAddress: 8, ifValue: 9, tagId: 10, tagFlags: 11, original: 12, result: 13, busy: 14, tagMore: 15 } as const;
const BOX_WORDS = BOX.tagMore + 1;
const MAX_ARGS = 7;

/** En una tarea (`SysTask`): la función que se ejecuta en cada fotograma. */
const TASK_FUNC = 20;

// prettier-ignore
const CODE = [
  0xb5f0, 0xb083,         // push {r4-r7, lr}; sub sp, #12
  0x1c04, 0x1c0d,         // r4 = tarea, r5 = sus datos
  0x4e16,                 // r6 = buzón
  0x6b30, 0x6160,         // tarea.func = original
  0x63b4,                 // buzón.ocupado = tarea
  0x6a30, 0x2800, 0xd003, // ¿hay condición?
  0x6800, 0x6a71, 0x4288, //   [ifAddress] == ifValue
  0xd11a,                 //   si no, al final
  0x6970, 0x69b1, 0x69f2, // args 4, 5 y 6, a la pila
  0x9000, 0x9101, 0x9202,
  0x6870, 0x68b1, 0x68f2, 0x6933, // args 0 a 3
  0x6837, 0x47b8,         // func(…)
  0x6370,                 // buzón.resultado = lo que contesta
  0x2800, 0xd00b,         // ¿ha creado algo?
  0x6ab1, 0x2900, 0xd008, //   ¿hay que marcarlo?
  0x6081,                 //   objeto.id = tagId
  0x6802, 0x6af1, 0x430a, 0x6002, // objeto.flags |= tagFlags
  0x6842, 0x6bf1, 0x430a, 0x6042, // y las de la palabra siguiente
  0x6b33,                 // r3 = original
  0x2000, 0x63b0,         // buzón.ocupado = 0: desde aquí puede llegar otra llamada
  0x1c20, 0x1c29, 0x4798, // original(tarea, datos)
  0xb003, 0xbdf0,         // add sp, #12; pop {r4-r7, pc}
];

const words = (values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);

/** La memoria que el juego de `area` declara libre, o null si los límites no tienen sentido. */
export function freeMemory(read: (address: number) => number | null, { freeFrom, freeTo, ram }: FreeArea): { from: number; to: number } | null {
  const [from, to] = [read(freeFrom), read(freeTo)];
  return from === null || to === null || from < ram.from || to > ram.to || from > to ? null : { from, to };
}

export class GameCaller {
  /** Dónde está lo nuestro, cuando ya se sabe. */
  private base: number | null = null;
  private task = 0;

  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    private readonly area: FreeArea,
  ) {}

  /**
   * Deja pedida una llamada, que el juego hará en cuanto avance. `task` es la tarea a la que engancharse. False, sin
   * haber pedido nada, si hay otra a medias, si la tarea no es válida o si no hay sitio para el código.
   */
  start(task: number, call: GameCall): boolean {
    if (call.args.length > MAX_ARGS) throw new Error(`Una función del juego recibe ${MAX_ARGS} datos como mucho`);
    if (this.running()) return false;
    const original = this.u32(task + TASK_FUNC);
    if (original === null || original < this.area.ram.from || original >= this.area.ram.to) return false;
    const base = this.freePlace();
    // Otro GameCaller, o el de antes de cargar un estado, puede tener una llamada a medio ejecutar.
    if (base !== null && this.busy(base)) return false;
    // Un enganche a nuestro bloque (de esta versión del código o de otra) se llamaría a sí mismo, y mientras esté no se
    // puede cambiar el código.
    if (base === null || (original >= base && original < base + SIZE) || !this.install(base)) return false;
    const box = new Array<number>(BOX_WORDS).fill(0);
    box[BOX.func] = call.func | 1;
    call.args.forEach((v, i) => (box[BOX.args + i] = v));
    if (call.onlyIf) [box[BOX.ifAddress], box[BOX.ifValue]] = [call.onlyIf.address, call.onlyIf.value];
    if (call.tag) [box[BOX.tagId], box[BOX.tagFlags]] = [call.tag.id, call.tag.flags];
    box[BOX.tagMore] = call.tag?.more ?? 0;
    box[BOX.original] = original;
    this.write(base + BOX_AT, box);
    this.write(task + TASK_FUNC, [this.hook(base)]);
    this.task = task;
    return true;
  }

  /**
   * Si la última llamada sigue pendiente. Deja de estarlo al acabar o si el juego ha deshecho la tarea. Un fotograma puede
   * terminar con el juego en mitad de ella (crear un personaje en un mapa con muchos tarda): hasta que acabe, el buzón es suyo.
   */
  running(): boolean {
    return this.task !== 0 && this.base !== null && (this.u32(this.task + TASK_FUNC) === this.hook(this.base) || this.busy(this.base));
  }

  /** ¿Está el juego ejecutando ahora nuestro código? Solo vale si lo que hay ahí es nuestro. */
  private busy = (base: number) => this.u32(base) === MARK && (this.u32(base + BOX_AT + BOX.busy * 4) ?? 0) !== 0;

  /**
   * Lo que ha contestado la función de la última llamada, o null si sigue pendiente o no se ha pedido ninguna. También es
   * 0 si no llegó a llamarse: su condición no se cumplía o el juego deshizo la tarea.
   * Míralo en cuanto deje de estar pendiente: el buzón es de todos los `GameCaller`, y otra llamada o un estado lo cambian.
   */
  result(): number | null {
    return this.task === 0 || this.base === null || this.running() ? null : this.u32(this.base + BOX_AT + BOX.result * 4);
  }

  private hook = (base: number) => (base + CODE_AT) | 1;

  /** Dónde va lo nuestro: al final de la memoria que el juego declara libre. Null si no hay sitio. */
  private freePlace(): number | null {
    const free = freeMemory(this.u32, this.area);
    return free && free.to - free.from >= SIZE ? (free.to - SIZE) & ~3 : null;
  }

  /** Pone el código si no está. False si ahí hay algo que no es nuestro. */
  private install(base: number): boolean {
    const now = this.memory.read(this.region, { address: base, length: SIZE });
    if (!now) return false;
    const code = words([MARK, ...this.code(base)]);
    if (now.u32(base) === MARK) {
      // Un estado guardado puede traer el de otra versión de la app.
      if (code.some((b, i) => b !== now.raw[i])) this.memory.write(this.region, base, code);
    } else if (now.raw.every((b) => b === 0)) this.memory.write(this.region, base, code);
    else return false;
    this.base = base;
    return true;
  }

  /** El código en palabras, con la dirección del buzón detrás. */
  private code(base: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < CODE.length; i += 2) out.push((CODE[i] | (CODE[i + 1] << 16)) >>> 0);
    return [...out, base + BOX_AT];
  }

  private u32 = (address: number) => this.memory.read(this.region, { address, length: 4 })?.u32(address) ?? null;
  private write = (address: number, values: number[]) => this.memory.write(this.region, address, words(values));
}
