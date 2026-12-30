// Memoria solo nuestra dentro de un juego de 3DS, para el código y los datos que no caben en lo que sobra del programa
// (ADR 0074). Se la pide el propio juego a la consola, con la función que ya usa para la suya: no hay que demostrar que
// esté libre. Viaja en los estados guardados, y en uno de antes de pedirla no está: se vuelve a pedir.
import type { Memory } from '@ss-link/core';
import { type ArmFinder, fingerprint } from './arm-finder';
import { type CallPlace, GameCaller } from './game-call';

const PAGE = 0x1000;
const MARK = 0x4d4f5353; // "SSOM"
/** `svcControlMemory`: reservar memoria nueva, que se pueda leer y escribir. */
const [COMMIT, READ_WRITE] = [3, 3];
/** Si la consola no la da, cuántas llamadas se espera para volver a pedirla. */
const RETRY_AFTER = 60;

/** La función de Nintendo que reserva memoria: entera, igual en todos los juegos que la lleven. */
const CONTROL_MEMORY = fingerprint('e92d0011 e59d0008 e59d400c ef000001 e59d2000 e5821000 e28dd004 e49d4004 e12fff1e');
/** Dónde está en ese programa, o null. */
export const controlMemory = (program: ArmFinder): number | null => program.only(CONTROL_MEMORY);

export class OwnMemory {
  /** Uno propio: con el de otro, lo que contesta la consola parecería la respuesta a una llamada suya. */
  private readonly caller: GameCaller;
  private wait = 0;

  /**
   * `at` y `size`: dónde y cuánta, por páginas enteras, en direcciones que el juego nunca use. La primera palabra es la marca.
   * Si una versión de la app pide más que la anterior, que sea en otro sitio: un estado guardado puede traer la de antes.
   * `func`, lo que da `controlMemory`.
   */
  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    call: CallPlace,
    private readonly place: { at: number; size: number; func: number },
  ) {
    if (place.at % PAGE || place.size % PAGE || !place.size) throw new Error('la memoria se pide por páginas enteras');
    this.caller = new GameCaller(memory, region, call);
  }

  /** Si ya está y lleva nuestra marca, sin pedirla. */
  taken(): boolean {
    const { at } = this.place;
    return this.memory.read(this.region, { address: at, length: 4 })?.u32(at) === MARK;
  }

  /**
   * True si la memoria está y es nuestra; si no está, la pide. Llámalo antes de usarla y en cada fotograma: cargar un estado
   * puede quitarla. False también si en ese sitio hay algo de otro.
   */
  ready(): boolean {
    const { at, size, func } = this.place;
    const now = this.memory.read(this.region, { address: at, length: 4 })?.u32(at) ?? null;
    if (now !== null) this.wait = 0;
    if (now === MARK) return this.memory.read(this.region, { address: at + size - 4, length: 4 }) !== null;
    if (now !== null) {
      // La consola la da a cero. Un estado guardado puede traerla así, si se guardó antes de marcarla.
      const all = this.memory.read(this.region, { address: at, length: size });
      return !!all && all.raw.every((b) => b === 0) && this.memory.write(this.region, at, new Uint8Array(Uint32Array.of(MARK).buffer));
    }
    if (this.wait > 0) return (this.wait--, false);
    if (this.caller.start({ func, args: [this.caller.scratch, at, 0, size, COMMIT, READ_WRITE] })) this.wait = RETRY_AFTER;
    return false;
  }
}
