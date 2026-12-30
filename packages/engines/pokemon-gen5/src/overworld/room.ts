// Lo nuestro en la memoria que el juego declara libre (ADR 0028), delante de lo de `GameCaller`: la cabecera con la que se
// crea un personaje, la función que dibuja bien a varios Pokémon de Surf (`mounts.ts`) y la espera al hablar con un amigo
// (`talk.ts`).
import type { Memory } from '@ss-link/core';
import { CALLER_SIZE, type FreeArea, freeMemory } from '@ss-link/system-nds';
import type { GameCode } from './game-code';

const MARK = 0x354c5353; // "SSL5"
export const ROOM_SIZE = 0x80;
/** De la espera: los fotogramas que le quedan y, detrás, la función del evento a la que vuelve. */
const COUNT_AT = 0x04;
const HEADER_AT = 0x10;
const DRAW_AT = 0x40;
/** push {r3, r4, r5, lr}; colocar(r0, r1); dibujar(r0, r1); pop {r3, r4, r5, pc}, con las dos direcciones detrás. */
const DRAW = [0xb538, 0x1c04, 0x1c0d, 0x4b03, 0x4798, 0x1c20, 0x1c29, 0x4b02, 0x4798, 0xbd38];
const WAIT_AT = 0x60;
/**
 * La función de un evento, `(evento, paso, datos)`: contesta 0, que es «sigo», hasta que la cuenta llega a 0. Entonces devuelve
 * al evento su función y sigue por ella. La cuenta la renueva la app: un estado cargado sin nadie que atienda se suelta solo.
 */
const WAIT = [
  0xb410,
  0x4b06, //         push {r4}; r3 = lo nuestro
  0x685c,
  0x2c00,
  0xd004, // ¿queda cuenta?
  0x3c01,
  0x605c, //         una menos
  0xbc10,
  0x2000,
  0x4770, // pop {r4}; return 0
  0x689b,
  0x6043, //         evento.func = la suya
  0xbc10,
  0x4718, //         pop {r4}; y sigue por ella
];
const WAIT_FRAMES = 60;

export interface NewCharacter {
  uid: number;
  sprite: number;
  facing: number;
  x: number;
  z: number;
  /** `fx32`, con una casilla en los 16 bits altos. */
  height: number;
}

const halves = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);
const words = (...values: number[]) => new Uint8Array(Int32Array.from(values).buffer);

export class Room {
  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    private readonly area: FreeArea,
  ) {}

  private u32 = (address: number) => this.memory.read(this.region, { address, length: 4 })?.u32(address) ?? null;

  private place(): number | null {
    const free = freeMemory(this.u32, this.area);
    const at = free && (free.to - CALLER_SIZE - ROOM_SIZE) & ~3;
    return free && at !== null && at >= free.from ? at : null;
  }

  /** Dónde va nuestra función de dibujo, esté o no. Un efecto que apunte ahí ya lleva la nuestra. */
  drawAt(): number | null {
    const at = this.place();
    return at === null ? null : (at + DRAW_AT) | 1;
  }

  /** Dónde está lo nuestro. Null si no hay sitio o si ahí hay algo que no es nuestro. */
  private base(): number | null {
    const at = this.place();
    if (at === null) return null;
    const now = this.memory.read(this.region, { address: at, length: ROOM_SIZE });
    if (!now) return null;
    if (now.u32(at) === MARK) return at;
    if (now.raw.some((b) => b !== 0)) return null;
    this.memory.write(this.region, at, words(MARK));
    return at;
  }

  /** Deja escrita la cabecera de un personaje sin guion, para la función que los crea. */
  header({ uid, sprite, facing, x, z, height }: NewCharacter): number | null {
    const base = this.base();
    if (base === null) return null;
    const at = base + HEADER_AT;
    this.memory.write(this.region, at, halves(uid, sprite, 0, 0, 0, 0, facing, 0, 0, 0, 0, 0, 0, 0, x, z));
    this.memory.write(this.region, at + 0x20, words(height));
    return at;
  }

  /** Dónde va la espera, esté o no. */
  waitAt(): number | null {
    const at = this.place();
    return at === null ? null : (at + WAIT_AT) | 1;
  }

  /** ¿Queda cuenta? Solo vale si hay un evento en la espera. */
  waiting(): boolean {
    const at = this.place();
    return at !== null && this.u32(at) === MARK && this.u32(at + COUNT_AT) !== 0;
  }

  /** Deja lista la espera para un evento con esa función. Null si no hay dónde. */
  hold(func: number): number | null {
    const base = this.base();
    if (base === null) return null;
    this.memory.write(this.region, base + COUNT_AT, words(WAIT_FRAMES, func));
    this.memory.write(this.region, base + WAIT_AT, Uint8Array.from([...halves(...WAIT), ...words(base)]));
    return (base + WAIT_AT) | 1;
  }

  /** Que siga esperando. */
  wait = () => this.count(WAIT_FRAMES);
  letGo = () => this.count(0);

  private count(frames: number): void {
    const at = this.place();
    if (at !== null && this.u32(at) === MARK) this.memory.write(this.region, at + COUNT_AT, words(frames));
  }

  /** Nuestra función de dibujo, ya puesta. Null si no hay dónde. */
  draw(code: GameCode): number | null {
    const base = this.base();
    if (base === null) return null;
    const at = base + DRAW_AT;
    const bytes = Uint8Array.from([...halves(...DRAW), ...words(code.placeMount | 1, code.drawMount | 1)]);
    const now = this.memory.read(this.region, { address: at, length: bytes.length })!.raw;
    if (bytes.some((b, i) => b !== now[i])) this.memory.write(this.region, at, bytes);
    return at | 1;
  }
}
