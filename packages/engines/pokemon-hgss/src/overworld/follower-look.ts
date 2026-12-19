// El variocolor y el tamaño del Pokémon de un amigo (ADR 0049). El juego solo los dibuja si el número del personaje es el
// 253, el de tu Pokémon, y ese no se puede usar: para el juego, «tu Pokémon» es el primero con ese número. Así que en las
// cinco comprobaciones del trozo 1 de la ROM (el del mapa), el salto a `MapObject_GetID` pasa a una función nuestra que
// dice 253 para los números 239 a 245, y el número de siempre para los demás. Nada más del juego ve otra cosa.
// Los nombres son los de github.com/pret/pokeheartgold (`ov01_0220553C`, `ov01_02205584`, `ov01_022055B0`,
// `ov01_022055DC` y `ov01_02205808`, en `asm/overlay_01_022053EC.s`).
import { type Memory, MemoryView, type MemoryPiece } from '@ss-link/core';
import type { Overlay } from '@ss-link/system-nds';
import { CodeFinder, fingerprint } from '../code-finder';
import { BLOCK_SIZE as DUO_BLOCK_SIZE } from '../duo-battle/program';
import { BLOCK_SIZE as EXP_BLOCK_SIZE } from '../exp-share/code';
import { assemble } from '../thumb-asm';
import { CALLER_SIZE, freeMemory } from './game-call';

/** Lo que ocupa nuestro bloque: la marca y la función. */
export const LOOK_SIZE = 0x20;
const CODE_AT = 4;
export const MARK = 0x4b4f4c53; // "SLOK"

/** Las funciones, y en qué media palabra de cada una está el salto a `MapObject_GetID` que va antes de `cmp r0, #0xfd`. */
const FUNCTIONS = [
  { print: 'b510 1c04 .... .... 28fd d005 28fa d003 28fb d001 2000 bd10 1c20 2102 .... .... 2101 4008 bd10', calls: [2] },
  {
    // Las tres que leen el tamaño, una detrás de otra.
    print:
      'b538 2101 1c04 .... .... 0400 0c05 1c20 .... .... 28fd d001 2000 bd38 0628 0e00 1101 200f 4008 0600 0e00 bd38 ' +
      'b538 2101 1c04 .... .... 0400 0c05 1c20 .... .... 28fd d001 2000 bd38 0628 0e01 200f 4008 0600 0e00 bd38 0000 ' +
      'b538 2101 1c04 .... .... 0400 0c05 1c20 .... .... 28fd d001 2000 bd38 1229 200f 4008 0600 0e00 bd38',
    calls: [8, 30, 52],
  },
  { print: 'b5f8 b08a 1c0d 1c06 1c28 1c14 .... .... 1c07 1c28 .... .... 1c01 1c38 aa00 .... .... 1c28 .... .... 28fd d003 28fa d001 28fb d116 1c30', calls: [18] },
];

const FIRST = 239;
const LAST = 245;
const FOLLOW_MON_ID = 253;

// Como `MapObject_GetID` (`ldr r0, [r0, #8]`), pero con nuestros números cambiados. Solo toca r0 y r1, que quien llama
// no espera que se conserven.
const SOURCE = `
look_id:
  ldr r0, [r0, #8]
  movs r1, r0
  subs r1, #${FIRST}
  cmp r1, #${LAST - FIRST}
  bhi look_out
  movs r0, #${FOLLOW_MON_ID}
look_out:
  bx lr
`;

export interface Check {
  at: number;
  /** Lo que hay ahí en el juego: el salto a `MapObject_GetID`. */
  game: Uint8Array;
}

/** Los cinco saltos, o null si alguna función no aparece justo una vez o si no van todos al mismo sitio. */
export function findChecks({ base, code }: Overlay): Check[] | null {
  const finder = new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code));
  const checks: Check[] = [];
  for (const { print, calls } of FUNCTIONS) {
    const found = finder.only(fingerprint(print));
    if (found === null) return null;
    for (const half of calls) {
      const at = found + half * 2;
      checks.push({ at, game: code.slice(at - base, at - base + 4) });
    }
  }
  const targets = new Set(checks.map(({ at }) => finder.callAt(at)));
  return targets.size === 1 && !targets.has(null) ? checks : null;
}

/** `bl`: llama a `to` desde `at`. */
function callTo(at: number, to: number): Uint8Array {
  const offset = (to - (at + 4)) >> 1;
  return new Uint8Array(Uint16Array.of(0xf000 | ((offset >> 11) & 0x7ff), 0xf800 | (offset & 0x7ff)).buffer);
}

export interface Look {
  block: MemoryPiece;
  /** Los saltos, en el mismo orden que las comprobaciones. */
  sites: MemoryPiece[];
}

/** Nuestra función, colocada en `base` (múltiplo de 4), y los saltos a ella. */
export function buildLook(checks: readonly Check[], base: number): Look {
  const { bytes, labels } = assemble(SOURCE, base + CODE_AT);
  if (CODE_AT + bytes.length > LOOK_SIZE) throw new Error(`La función del Pokémon que sigue no cabe en su sitio: ocupa ${CODE_AT + bytes.length} bytes`);
  const block = new Uint8Array(LOOK_SIZE);
  new DataView(block.buffer).setUint32(0, MARK, true);
  block.set(bytes, CODE_AT);
  return { block: { address: base, bytes: block }, sites: checks.map(({ at }) => ({ address: at, bytes: callTo(at, labels.look_id) })) };
}

/** Si el emulador no puede cambiar el código, cuántas llamadas se espera para volver a intentarlo: cada vez es una pausa. */
const RETRY_AFTER = 60;

export interface FollowerLookDeps {
  memory: Memory;
  region: string;
  /** El trozo del mapa de esta ROM, o null si no lo tiene donde debe. */
  fieldCode(): Promise<Overlay | null>;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Pone el cambio y lo mantiene mientras haya algún Pokémon de un amigo que enseñar: el juego carga el trozo del mapa de
 * nuevo al volver de un combate o de algunos menús. El trozo ya se ha ejecutado cuando se ve, así que va con `writeCode`
 * (ADR 0037): una pausa corta cada vez.
 */
export class FollowerLook {
  private checks: Check[] | 'reading' | null = 'reading';
  private look: Look | null = null;
  private retryIn = 0;

  constructor(private readonly deps: FollowerLookDeps) {
    deps.fieldCode().then(
      (code) => (this.checks = code && findChecks(code)),
      () => (this.checks = null),
    );
  }

  /** Se llama en cada fotograma en el que hay algún Pokémon de un amigo. */
  keep(): void {
    const { checks } = this;
    if (checks === 'reading' || !checks) return;
    const base = this.place();
    const block = base === null ? null : this.read(base, LOOK_SIZE);
    if (base === null || !block) return;
    const ours = new DataView(block.buffer, block.byteOffset).getUint32(0, true) === MARK;
    if (!ours && block.some((b) => b !== 0)) return; // ese sitio lo usa otro
    if (this.look?.block.address !== base) this.look = buildLook(checks, base);
    const look = this.look;

    const now = checks.map((c) => this.read(c.at, 4));
    const each = now.map((b, i) => (b === null ? 'other' : same(b, look.sites[i].bytes) ? 'ours' : same(b, checks[i].game) || jumpsInto(checks[i].at, b, base) ? 'game' : 'other'));
    if (each.includes('other')) return; // el trozo del mapa no está cargado
    if (each.every((e) => e === 'ours') && same(block, look.block.bytes)) return;
    if (this.retryIn > 0) return void this.retryIn--;
    const done = this.deps.memory.writeCode(this.deps.region, [look.block, ...look.sites]);
    this.retryIn = done ? 0 : RETRY_AFTER;
  }

  /** En la memoria libre, delante del bloque del reparto de experiencia. */
  private place(): number | null {
    const free = freeMemory((address) => {
      const b = this.read(address, 4);
      return b && new DataView(b.buffer, b.byteOffset).getUint32(0, true);
    });
    const base = free && ((free.to - CALLER_SIZE - DUO_BLOCK_SIZE - EXP_BLOCK_SIZE) & ~0xf) - LOOK_SIZE;
    return free && base !== null && base >= free.from ? base : null;
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
}

/** Un `bl` que cae dentro de nuestro bloque: lo puso otra versión de la app. */
function jumpsInto(at: number, bytes: Uint8Array, block: number): boolean {
  const [high, low] = [bytes[0] | (bytes[1] << 8), bytes[2] | (bytes[3] << 8)];
  if (high >> 11 !== 0b11110 || low >> 11 !== 0b11111) return false;
  const to = at + 4 + (((high << 21) >> 21) << 12) + ((low & 0x7ff) << 1);
  return to >= block && to < block + LOOK_SIZE;
}
