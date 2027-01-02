// Qué cambia de una partida guardada a otra, para comprobar que solo se escribe lo que se debe. Lo usan las herramientas. Los
// sitios de la partida van escritos aparte de los del motor, para no repetir sus errores.
import { type Boss, crc16 } from '@ss-link/family-pokemon';

export interface SaveChange {
  what: string;
  /** Lo dan esos jefes. */
  expected: boolean;
}

/** Lo que se le ha dado a la partida: un jefe, o solo parte de lo que tiene. Lo de su `exit` no llega con él, pero sí la marca de que falta. */
export type Given = Partial<Pick<Boss, 'set' | 'clear' | 'vars' | 'take' | 'gym'>> & {
  badge?: { bit: number };
  tm?: { item: number };
  items?: { item: number }[];
  bonus?: { item: number; quantity?: number }[];
  exit?: { leader: number };
};

const MAGIC = 0x42454546;
/** Por lo que mide el archivo: dónde está la tabla de sumas, los bloques donde está la historia y los bolsillos. */
const SAVES = {
  0x65600: {
    table: 0x65410,
    lastTrainer: 613,
    blocks: [
      { id: 1, at: 0x400, size: 0xb88 },
      { id: 11, at: 0x4200, size: 0x140 },
      { id: 19, at: 0x14a00, size: 0x504 },
    ],
    pockets: { objetos: [0x400, 400], 'objetos clave': [0xa40, 96], 'MT y MO': [0xbc0, 106], medicinas: [0xd68, 64], bayas: [0xe68, 72] },
  },
  // Rubí Omega y Zafiro Alfa.
  0x76000: {
    table: 0x75e10,
    lastTrainer: 949,
    blocks: [
      { id: 1, at: 0x400, size: 0xb90 },
      { id: 11, at: 0x4200, size: 0x130 },
      { id: 19, at: 0x14a00, size: 0x504 },
    ],
    pockets: { objetos: [0x400, 400], 'objetos clave': [0xa40, 96], 'MT y MO': [0xbc0, 108], medicinas: [0xd70, 64], bayas: [0xe70, 72] },
  },
} as Record<number, { table: number; lastTrainer: number; blocks: { id: number; at: number; size: number }[]; pockets: Record<string, [number, number]> }>;
const [BADGES, VARS, FIRST_VAR, FLAGS, FLAG_COUNT, TRAINER_FLAG] = [0x420c, 0x14a00, 16384, 0x14cf0, 0xd00, 1740];
/**
 * Lo que cambia de un guardado a otro sin haber dado nada: el tiempo de juego y la hora del guardado (`0x120c` y `0x1800`), dos
 * datos que siguen a la hora de la consola (`0x1401` y `0x140a`), un número que el juego sortea al guardar (`0x4200`) y lo que
 * va delante de la tabla de sumas (se añade abajo). Visto en los dos juegos, guardando varias veces desde el mismo momento.
 */
const ALWAYS = [
  [0x120c, 4],
  [0x1401, 1],
  [0x140a, 2],
  [0x1800, 8],
  [0x4200, 4],
] as const;

/** `before` y `after`: el archivo entero, guardado por el juego. `given`: lo que se le ha dado entre uno y otro. */
export function compareSaves(before: Uint8Array, after: Uint8Array, given: readonly Given[]): SaveChange[] {
  const [a, b] = [before, after].map((s) => new DataView(s.buffer, s.byteOffset, s.byteLength));
  const layout = SAVES[a.byteLength];
  if (!layout || [a, b].some((v) => v.byteLength !== a.byteLength || v.getUint32(layout.table, true) !== MAGIC))
    throw new Error('No son dos partidas enteras del mismo juego');
  const { table, lastTrainer, blocks, pockets } = layout;
  const changes: SaveChange[] = [];
  const add = (what: string, expected: boolean) => changes.push({ what, expected });
  const all = <T>(pick: (g: Given) => T[] | undefined) => given.flatMap((g) => pick(g) ?? []);

  /** Los bytes que ya se han mirado por lo que significan. */
  const known = new Set<number>();
  const claim = (from: number, size: number) => {
    for (let i = 0; i < size; i++) known.add(from + i);
  };
  const bits = (from: number, count: number, say: (bit: number, is: number) => void) => {
    for (let i = 0; i < count; i++) {
      const [was, is] = [a, b].map((v) => (v.getUint8(from + (i >> 3)) >> (i & 7)) & 1);
      if (was !== is) say(i, is);
    }
    claim(from, count / 8);
  };

  for (const { id, at, size } of blocks)
    if (crc16(after.subarray(at, at + size)) !== b.getUint16(table + 4 + id * 8 + 6, true)) add(`la suma del bloque ${id} no cuadra`, false);

  const badges = all((g) => g.badge && [g.badge.bit]);
  bits(BADGES, 8, (bit, is) => add(`medalla ${bit}: ${1 - is} → ${is}`, is === 1 && badges.includes(bit)));

  const [set, clear] = [
    [...all((g) => g.set), ...[...all((g) => g.gym), ...all((g) => g.exit && [g.exit.leader])].map((t) => TRAINER_FLAG + t)],
    all((g) => g.clear),
  ];
  bits(FLAGS, FLAG_COUNT, (flag, is) => {
    const trainer = flag - TRAINER_FLAG;
    add(`marca ${flag}${trainer > 0 && trainer <= lastTrainer ? ` (entrenador ${trainer})` : ''}: ${1 - is} → ${is}`, (is ? set : clear).includes(flag));
  });

  const vars = all((g) => g.vars);
  for (let at = VARS; at < FLAGS; at += 2) {
    const [was, is] = [a, b].map((v) => v.getUint16(at, true));
    const id = FIRST_VAR + (at - VARS) / 2;
    if (was !== is)
      add(
        `variable ${id}: ${was} → ${is}`,
        vars.some(([v, value]) => v === id && value === is),
      );
  }
  claim(VARS, FLAGS - VARS);

  const gifts = new Map<number, number>();
  for (const { item, quantity = 1 } of [...all((g) => g.items), ...all((g) => g.tm && [g.tm]), ...all((g) => g.bonus)] as { item: number; quantity?: number }[])
    gifts.set(item, (gifts.get(item) ?? 0) + quantity);
  for (const item of all((g) => g.take)) gifts.set(item, (gifts.get(item) ?? 0) - 1);
  for (const [name, [at, slots]] of Object.entries(pockets)) {
    const [was, is] = [a, b].map((v) => {
      const held = new Map<number, number>();
      for (let i = 0; i < slots; i++) {
        const item = v.getUint16(at + i * 4, true);
        if (item) held.set(item, (held.get(item) ?? 0) + v.getUint16(at + i * 4 + 2, true));
      }
      return held;
    });
    const told = changes.length;
    for (const item of new Set([...was.keys(), ...is.keys()])) {
      const [n, m] = [was.get(item) ?? 0, is.get(item) ?? 0];
      if (n !== m) add(`objeto ${item} (${name}): ${n} → ${m}`, m - n === gifts.get(item));
    }
    const moved = before.subarray(at, at + slots * 4).some((x, i) => x !== after[at + i]);
    if (moved && changes.length === told) add(`orden o huecos de ${name}`, false);
    claim(at, slots * 4);
  }

  for (const [at, size] of [...ALWAYS, [table - 0x10, 4]]) claim(at, size);

  // Lo demás, por su sitio: hasta la tabla de sumas, que cambia con lo que cambie.
  const differs = (i: number) => i < table && before[i] !== after[i] && !known.has(i);
  for (let i = 0; i < table; i++) {
    if (!differs(i)) continue;
    const start = i;
    while (differs(i + 1)) i++;
    add(`0x${start.toString(16)}${i > start ? ` a 0x${i.toString(16)}` : ''}`, false);
  }
  return changes;
}
