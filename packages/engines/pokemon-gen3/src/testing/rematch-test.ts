// Lo que `tools/emerald/rematch.ts` necesita para probar la revancha (ADR 0071): con quién, dónde está y qué puede cambiar.
import type { Memory } from '@ss-link/core';
import { firstBlock, latest, LAYOUT, POCKETS } from './save-diff';

export interface RematchFoe {
  trainer: number;
  map: number;
  /** El que lleva su guion, si no empieza por el combate: su número en el mapa. */
  person?: number;
  /** Marcas que lo esconden. */
  hiddenBy?: number;
}

export const rematchEmerald = {
  /** En la Ruta 102, y con una sola Pokémon. */
  ordinary: { trainer: 318, map: 0x0011 },
  /** Dos que luchan juntas, en la Ruta 104. */
  twins: { trainer: 483, map: 0x0013 },
  /** Una con revancha del PokéNav, en la Ruta 118, y su sitio en la lista de las que esperan. */
  pokenav: { trainer: 37, map: 0x0021, waiting: 0 },
  leaders: [
    { trainer: 265, map: 0x0b03 },
    { trainer: 266, map: 0x0303 },
    // Tras la quinta medalla se va del gimnasio una temporada.
    { trainer: 267, map: 0x0a00, hiddenBy: 0x391 },
    { trainer: 268, map: 0x0401 },
    { trainer: 269, map: 0x0801, person: 1 },
    { trainer: 270, map: 0x0c01 },
    { trainer: 271, map: 0x0e00 },
    { trainer: 272, map: 0x0f00 },
  ] as readonly RematchFoe[],
  trainerFlag: LAYOUT.trainer,
  /** La marca de haber ganado la Liga. */
  leagueWon: 0x864,
} as const;

const AT = { block1: 0x03005d8c, header: 0x02037318 };
/** En el primer bloque: los pasos y las revanchas pendientes del PokéNav. */
const WAITING = { steps: 0x9c8, at: 0x9ca, size: 100 };

/** Dónde está, en el mapa cargado, quien ofrece ese combate. */
export function findFoeEmerald(emu: Memory, { trainer, person }: RematchFoe): { x: number; y: number } {
  const view = (address: number, length: number) => {
    const raw = emu.read('main', { address, length })!.raw;
    return new DataView(raw.buffer, raw.byteOffset, length);
  };
  const events = view(view(AT.header + 4, 4).getUint32(0, true), 8);
  const list = events.getUint32(4, true);
  for (let i = 0; i < events.getUint8(0); i++) {
    const row = view(list + i * 24, 24);
    const script = row.getUint32(16, true);
    const mine =
      person !== undefined ? row.getUint8(0) === person : script && view(script, 4).getUint8(0) === 0x5c && view(script, 4).getUint16(2, true) === trainer;
    if (mine) return { x: row.getInt16(4, true), y: row.getInt16(6, true) };
  }
  throw new Error(`El entrenador ${trainer} no está en ese mapa`);
}

/** Deja una revancha del PokéNav esperando, o ninguna. */
export function waitRematchEmerald(emu: Memory, index: number | null): void {
  const raw = emu.read('main', { address: AT.block1, length: 4 })!.raw;
  const block = new DataView(raw.buffer, raw.byteOffset, 4).getUint32(0, true);
  const list = new Uint8Array(WAITING.size);
  if (index !== null) list[index] = 1;
  emu.write('main', block + WAITING.at, list);
}

/** En el segundo bloque, la clave y el polvo de bayas; en el primero, el dinero y las fichas. */
const KEY = { at: 0xac, powder: 0x1f4, money: 0x490, coins: 0x494 };
/** Lo que cambia al combatir, y al andar y guardar: el resto de la partida tiene que quedar igual. */
const MINE: readonly (readonly [string, number, number])[] = [
  ['la casilla y el mapa', 0x0000, 0x0234],
  ['el equipo', 0x0234, 0x0490],
  ['el dinero', 0x0490, 0x0494],
  ['los vistos', 0x0988, 0x09bc],
  ['los pasos del PokéNav', WAITING.steps, WAITING.at],
  ['los personajes del mapa', 0x0a30, 0x0c70 + 64 * 24],
  ['los pasos del veneno', 0x13f2, 0x13f4],
  ['las estadísticas', 0x159c, 0x169c],
  ['los vistos, otra vez', 0x3b24, 0x3b58],
];
/** Y en el segundo bloque: el tiempo jugado y la Pokédex. */
const MINE2: readonly (readonly [string, number, number])[] = [
  ['el tiempo jugado', 0x0e, 0x13],
  ['la Pokédex', 0x18, 0x90],
];

/** El juego cambia de clave en cada combate: el dinero, las fichas y las cantidades de la bolsa se comparan sin ella. */
function withoutKey(parts: readonly Uint8Array[]): { one: Uint8Array; two: Uint8Array } {
  const [one, two] = [firstBlock(parts), parts[0].slice()];
  const key = two.slice(KEY.at, KEY.at + 4);
  const open = (block: Uint8Array, at: number, size: number) => {
    for (let i = 0; i < size; i++) block[at + i] ^= key[i];
  };
  open(one, KEY.money, 4);
  open(one, KEY.coins, 2);
  for (const [at, slots] of Object.values(POCKETS)) for (let i = 0; i < slots; i++) open(one, at + 4 * i + 2, 2);
  open(two, KEY.powder, 4);
  two.fill(0, KEY.at, KEY.at + 4);
  return { one, two };
}

/** Qué ha cambiado entre dos guardados: lo que es de combatir y lo que no. */
export function battleChangesEmerald(before: Uint8Array, after: Uint8Array): { usual: string[]; strange: string[] } {
  const [was, is] = [latest(before), latest(after)];
  const usual = new Set<string>();
  const strange: string[] = [];
  const compare = (a: Uint8Array, b: Uint8Array, where: string, known: readonly (readonly [string, number, number])[]) => {
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      const mine = known.find(([, from, to]) => i >= from && i < to);
      if (mine) usual.add(mine[0]);
      else strange.push(`${where} 0x${i.toString(16)}: ${a[i]} → ${b[i]}`);
    }
  };
  const [a, b] = [was, is].map((x) => withoutKey(x.parts));
  compare(a.one, b.one, 'primer bloque', MINE);
  compare(a.two, b.two, 'segundo bloque', MINE2);
  for (let id = 5; id < was.parts.length; id++) compare(was.parts[id], is.parts[id], `cajas ${id}`, []);
  return { usual: [...usual], strange };
}
