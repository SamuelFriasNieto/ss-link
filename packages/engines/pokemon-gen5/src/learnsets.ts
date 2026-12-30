// Lo que aprende cada especie por nivel y los datos de esos movimientos, de la ROM (ADR 0066).
import type { RomReader } from '@ss-link/core';
import type { LearnedMove, Learnsets, MoveType } from '@ss-link/family-pokemon';
import { program } from './game';
import { romStore } from './rom-files';
import { formOf, isSpecies } from './species';

const END = 0xffff;
const DATA = { type: 0, category: 2, power: 3, accuracy: 4, pp: 5 };
const CATEGORIES = ['status', 'physical', 'special'] as const;
/** En el orden de los números del juego: el de la 4.ª generación, sin su «???». */
const TYPES: readonly MoveType[] = [
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
];
/** Los movimientos que no fallan llevan más de 100. */
const NEVER_MISSES = 101;
/** El salto de línea de los textos del juego. */
const NEW_LINE = /\ufffe/g;

/** La lista de un archivo: el movimiento y el nivel, dos bytes cada uno. */
function parseList(bytes: Uint8Array): { id: number; level: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const list: { id: number; level: number }[] = [];
  for (let at = 0; at + 4 <= bytes.length; at += 4) {
    const id = view.getUint16(at, true);
    if (id === END) break;
    list.push({ id, level: view.getUint16(at + 2, true) });
  }
  // Una ROM modificada puede no traerlas en orden.
  return list.sort((a, b) => a.level - b.level);
}

function parseMove(data: Uint8Array): Omit<LearnedMove, 'id' | 'level' | 'description'> {
  const [power, accuracy] = [data[DATA.power], data[DATA.accuracy]];
  return {
    type: TYPES[data[DATA.type]] ?? 'unknown',
    category: CATEGORIES[data[DATA.category]] ?? 'status',
    // El 1 es de los que no tienen una fija (Magnitud, Fisura): el juego tampoco enseña ninguna.
    power: power > 1 ? power : null,
    accuracy: accuracy > 0 && accuracy < NEVER_MISSES ? accuracy : null,
    pp: data[DATA.pp],
  };
}

export function learnsetReader(rom: RomReader): Learnsets {
  const store = romStore(rom);
  const { learnsets, moves } = program.archives;

  const read = async (species: number, form: number): Promise<LearnedMove[] | null> => {
    const own = (await formOf(store, species, form)).data;
    const bytes = await store.file(learnsets, own ?? species);
    if (!bytes?.length) return null;
    const info = await store.texts('moveInfo');
    const learned = await Promise.all(
      parseList(bytes).map(async ({ id, level }) => {
        const data = await store.file(moves, id);
        return data && data.length > DATA.pp ? { id, level, ...parseMove(data), description: info?.[id]?.replace(NEW_LINE, ' ').trim() || null } : null;
      }),
    );
    const known = learned.filter((m) => m !== null);
    return known.length ? known : null;
  };
  return { of: async (species, form) => (isSpecies(species) ? read(species, form).catch(() => null) : null) };
}
