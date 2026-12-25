import { findAlternative } from '../patterns';
import type { ExpProgram } from '../game';
import { MemoryView, unavailable, type Memory, type RomReader } from '@ss-link/core';
import { MAX_SPECIES, type LevelCap, type LevelCapInfo } from '@ss-link/family-pokemon';
import { assemble, CodeFinder, inRam, openNarc, romFiles, type Overlay } from '@ss-link/system-nds';
import { BLOCK_SIZE as DUO_SIZE } from '../duo-battle/program';
import { LOOK_SIZE } from '../overworld/follower-look';
import { CALLER_SIZE, freeMemory } from '../overworld/game-call';
import { BLOCK_SIZE as SHARE_SIZE, callTo } from './code';
import { type Leaders, leadersOf } from './leaders';

export function capFor(leaders: Leaders, badges: number, offset: number | null): LevelCapInfo {
  let count = 0;
  for (let bits = badges & 0xffff; bits; bits &= bits - 1) count++;
  const [leader, level] = leaders[count];
  const highest = Math.max(...leaders.slice(0, count + 1).map(([, n]) => n));
  return { leader, level, limit: offset === null ? null : Math.max(1, Math.min(100, highest + offset)) };
}

// `personal` indica la curva de la especie. `growth` da la experiencia acumulada de cada nivel.
async function growth(rom: RomReader, archives: ExpProgram['archives']) {
  const files = await romFiles(rom);
  const personal = files.open(archives.personal);
  const growth = files.open(archives.growth);
  const mons = personal && await openNarc(personal);
  const tables = growth && await openNarc(growth);
  if (!mons || !tables) return null;
  const curves: DataView[] = [];
  for (let i = 0; i < 6; i++) {
    const bytes = await tables.file(i);
    if (!bytes || bytes.length < 404) return null;
    const curve = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let level = 2; level <= 100; level++) {
      if (curve.getUint32(level * 4, true) <= curve.getUint32(level * 4 - 4, true)) return null;
    }
    curves.push(curve);
  }
  const species: DataView[] = [];
  for (let i = 1; i <= MAX_SPECIES; i++) {
    const group = (await mons.file(i))?.[19];
    if (group === undefined || !curves[group]) return null;
    species[i] = curves[group];
  }
  return (level: number) => Uint32Array.from({ length: MAX_SPECIES + 1 }, (_, i) => species[i]?.getUint32(level * 4, true) ?? 0);
}

// La primera, la de HG/SS y Platino; la segunda, la de Diamante.
const GATE = [
  { print: '1c30 21a1 2200 .... .... 2864 d100 e085 6860 9009 1c28', reads: { getMon: 6, patch: 10, distance: 0xc2 } },
  { print: '1c30 21a0 2200 .... .... 2864 d07e 6860 9008 1c28', reads: { getMon: 6, patch: 10, distance: 0xc0 } },
];
/** En la pila de `Task_GetExp`: lo que se le da ahora (también se imprime y se anima) y la experiencia con la que se queda. */
interface Stack {
  amount: number;
  total: number;
}
const SUM = [
  { print: '9913 1a08 63e0 9913 980e 180a 9213 6863', reads: { patch: 10, stack: { amount: 0x38, total: 0x4c } } },
  { print: '9912 1a08 63e0 9912 980d 180a 9212 6863', reads: { patch: 10, stack: { amount: 0x34, total: 0x48 } } },
];

export function findCap({ base, code }: Overlay) {
  const finder = new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code));
  const gate = findAlternative(finder, GATE);
  const sum = findAlternative(finder, SUM);
  if (!gate || !sum || sum.at - gate.at !== gate.reads.distance) return null;
  const check = gate.at;
  const add = sum.at;
  const getMon = finder.callAt(check + gate.reads.getMon);
  const bytes = (at: number) => code.slice(at - base, at - base + 4);
  return getMon && inRam(getMon) ? {
    gate: check + gate.reads.patch, sum: add + sum.reads.patch, getMon, stack: sum.reads.stack,
    originalGate: bytes(check + gate.reads.patch),
    originalSum: bytes(add + sum.reads.patch),
    before: code.slice(check - base, check - base + gate.reads.patch),
    after: code.slice(check - base + gate.reads.patch + 4, check - base + gate.reads.patch + 12),
    adding: code.slice(add - base, add - base + sum.reads.patch),
  } : null;
}

// Task_GetExp, después de todos los multiplicadores. r6 es el Pokémon. Se actualiza también
// el importe que se imprime y anima. El juego espera el total en r2 y en la pila. `PUSHED` es lo que ocupa aquí la nuestra.
const PUSHED = 0x18;
export function clipCode(base: number, table: number, getMon: number, stack: Stack) {
  return assemble(`
    push {r4, r5, r6, r7, lr}
    sub sp, #4
    movs r4, r0
    movs r5, r1
    movs r0, r6
    movs r1, #5
    movs r2, #0
    ldr r3, =getMon
    blx r3
    ldr r3, =maxSpecies
    cmp r0, r3
    bhi skip
    lsls r0, r0, #2
    ldr r3, =table
    adds r3, r3, r0
    ldr r3, [r3]
    movs r1, r5
    cmp r3, r1
    bls skip
    subs r3, r3, r1
    movs r0, r4
    cmp r0, r3
    bls done
    movs r0, r3
    b done
  skip:
    movs r0, #0
  done:
    movs r1, r5
    str r0, [sp, #${stack.amount + PUSHED}]
    adds r2, r1, r0
    str r2, [sp, #${stack.total + PUSHED}]
    add sp, #4
    pop {r4, r5, r6, r7, pc}
  `, base, { table, getMon: getMon | 1, maxSpecies: MAX_SPECIES }).bytes;
}

const MARK = 0x5041434c;
const TABLE = 0x60;
export const SIZE = 0x820;
/**
 * `cmp r0, #100` y su salto, con otro nivel y contando también a quien lo pasa: `bne` pasa a `blo`, y `beq`, a `bhs`. En los
 * dos casos es la condición dos números más allá, con el mismo destino.
 */
const gateAt = (level: number, [, compare, to, jump]: Uint8Array) => Uint8Array.of(level, compare, to, jump + 2);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export class GameLevelCap implements LevelCap {
  private cached: { base: number; level: number; bytes: Uint8Array } | null = null;
  private refresh = 0;
  private mask: number | null = null;
  private sites: ReturnType<typeof findCap> = null;
  private thresholds: Awaited<ReturnType<typeof growth>> = null;
  private current: { level: number; values: Uint32Array } | null = null;

  private leaders: Leaders | null;

  constructor(private program: ExpProgram, private memory: Memory, private region: string, private badges: () => number | null, rom: RomReader, overlay: Promise<Overlay | null>) {
    this.leaders = leadersOf(program);
    Promise.all([overlay, growth(rom, program.archives)]).then(([code, thresholds]) => {
      this.sites = code && findCap(code);
      this.thresholds = thresholds;
    }, () => {});
  }

  room(species: number, level: number, exp: number) {
    if (!this.current) return undefined;
    return level >= this.current.level ? 0 : Math.max(0, this.current.values[species] - exp);
  }

  apply(offset: number | null) {
    const { leaders, sites, thresholds } = this;
    if (!leaders || !sites || !thresholds) return unavailable('No hay datos para el tope de nivel');
    // Un estado puede cambiar las medallas justo antes de una entrega. Solo se permite
    // espaciar la lectura cuando el dato se usa exclusivamente para mostrar el líder.
    if (offset !== null || this.refresh++ % 30 === 0) this.mask = this.badges();
    const info = capFor(leaders, this.mask ?? 0, this.mask === null ? null : offset);
    const { limit } = info;
    if (limit === null) this.current = null;
    else if (limit !== this.current?.level) this.current = { level: limit, values: thresholds(limit) };

    const read = (address: number, length = 4) => this.memory.read(this.region, { address, length })?.raw;
    const { originalGate, originalSum } = sites;
    const gate = read(sites.gate);
    if (!gate || (!same(gate, originalGate) && !same(gate, gateAt(gate[0], originalGate)))) return info;
    if (!this.current && same(gate, originalGate)) return info;
    // No basta con que coincidan los dos pares de instrucciones. Puede haber otro trozo cargado.
    const check = (at: number, expected: Uint8Array) => {
      const now = read(at, expected.length);
      return now && same(now, expected);
    };
    if (!check(sites.gate - 10, sites.before) || !check(sites.gate + 4, sites.after) || !check(sites.sum - 10, sites.adding)) return info;
    const free = freeMemory((address) => this.memory.read(this.region, { address, length: 4 })?.u32(address) ?? null, this.program);
    const base = ((free?.to ?? 0) - CALLER_SIZE - DUO_SIZE - SHARE_SIZE - LOOK_SIZE - SIZE) & ~15;
    if (!free || base < free.from) return unavailable('Sin espacio para el tope');
    const jump = callTo(sites.sum, base + 4);
    const ours = check(sites.sum, jump);
    if (same(gate, originalGate) ? !check(sites.sum, originalSum) : !ours) return info;
    const block = read(base, SIZE);
    if (!block || (new DataView(block.buffer, block.byteOffset).getUint32(0, true) !== MARK && block.some(Boolean))) return unavailable('Memoria ocupada');

    const pieces = [];
    if (this.current) {
      if (this.cached?.base !== base || this.cached.level !== limit) {
        const bytes = new Uint8Array(SIZE);
        new DataView(bytes.buffer).setUint32(0, MARK, true);
        bytes.set(clipCode(base + 4, base + TABLE, sites.getMon, sites.stack), 4);
        bytes.set(new Uint8Array(this.current.values.buffer), TABLE);
        this.cached = { base, level: this.current.level, bytes };
      }
      if (ours && gate[0] === limit && same(block, this.cached.bytes)) return info;
      pieces.push({ address: base, bytes: this.cached.bytes });
    }
    pieces.push({ address: sites.sum, bytes: limit === null ? originalSum : jump },
      { address: sites.gate, bytes: limit === null ? originalGate : gateAt(limit, originalGate) });
    return this.memory.writeCode(this.region, pieces) ? info : unavailable('No se pudo aplicar el tope');
  }
}
