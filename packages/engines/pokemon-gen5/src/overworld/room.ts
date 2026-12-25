// Lo nuestro en la memoria que el juego declara libre (ADR 0028), delante de lo de `GameCaller`: la cabecera con la que se
// crea un personaje y la función que dibuja bien a varios Pokémon de Surf.
//
// El juego tiene un solo modelo para todos los Pokémon de Surf, porque nunca enseña más de uno: primero los coloca y luego
// los dibuja, así que con dos salen los dos donde el último, también el del propio jugador. Nuestra función coloca y dibuja
// cada uno. No se cambia el código del juego: se apunta a ella desde cada efecto.
import type { Memory } from '@ss-link/core';
import { CALLER_SIZE, type FreeArea, freeMemory } from '@ss-link/system-nds';
import type { GameCode } from './game-code';

const MARK = 0x354c5353; // "SSL5"
const SIZE = 0x80;
const HEADER_AT = 0x10;
const DRAW_AT = 0x40;
/** push {r3, r4, r5, lr}; colocar(r0, r1); dibujar(r0, r1); pop {r3, r4, r5, pc}, con las dos direcciones detrás. */
const DRAW = [0xb538, 0x1c04, 0x1c0d, 0x4b03, 0x4798, 0x1c20, 0x1c29, 0x4b02, 0x4798, 0xbd38];

/** Los efectos del mapa: `list` señala cuántos caben y dónde están. En cada uno, la función que lo dibuja. */
const EFFECTS = { list: 0x20, count: 0x00, first: 0x08, size: 0xd4, draw: 0xc8, max: 256 };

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

  /** Dónde está lo nuestro. Null si no hay sitio o si ahí hay algo que no es nuestro. */
  private base(): number | null {
    const free = freeMemory(this.u32, this.area);
    if (!free) return null;
    const at = (free.to - CALLER_SIZE - SIZE) & ~3;
    if (at < free.from) return null;
    const now = this.memory.read(this.region, { address: at, length: SIZE });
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

  /** Hace que cada Pokémon de Surf que haya se dibuje en su sitio. */
  drawEachMount(effects: number, code: GameCode): void {
    const list = this.u32(effects + EFFECTS.list);
    const count = list ? this.u32(list + EFFECTS.count) : null;
    const first = list ? this.u32(list + EFFECTS.first) : null;
    if (!count || !first || count > EFFECTS.max) return;
    const all = this.memory.read(this.region, { address: first, length: count * EFFECTS.size });
    if (!all) return;
    const plain = Array.from({ length: count }, (_, i) => first + i * EFFECTS.size + EFFECTS.draw).filter((at) => all.u32(at) === (code.drawMount | 1));
    if (plain.length === 0) return;
    const base = this.base();
    if (base === null) return;
    const at = base + DRAW_AT;
    const bytes = Uint8Array.from([...halves(...DRAW), ...words(code.placeMount | 1, code.drawMount | 1)]);
    const now = this.memory.read(this.region, { address: at, length: bytes.length })!.raw;
    if (bytes.some((b, i) => b !== now[i])) this.memory.write(this.region, at, bytes);
    for (const draw of plain) this.memory.write(this.region, draw, words(at | 1));
  }
}
