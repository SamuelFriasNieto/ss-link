// Lo que aprende cada especie por nivel y los datos de esos movimientos, de la ROM (ADR 0066).
import { internalSpecies3, type LearnedMove, type Learnsets, type MoveType } from '@ss-link/family-pokemon';
import type { Cartridge } from './cartridge';
import { cartridge as header } from './game';

/** Cada uno en dos bytes: el movimiento en los nueve bits bajos y el nivel en los demás. */
const [END, MOVE_BITS] = [0xffff, 9];
/** Más que la más larga. */
const LIST_MAX = 64;
/** En el orden de los números del juego. */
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
  'unknown',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
];
/** Los de antes hacen daño físico, y los de después, especial. */
const MYSTERY = TYPES.indexOf('unknown');

function parseMove(row: DataView): Omit<LearnedMove, 'id' | 'level' | 'description'> {
  const at = header.move;
  const [power, type, accuracy] = [at.power, at.type, at.accuracy].map((o) => row.getUint8(o));
  return {
    type: TYPES[type] ?? 'unknown',
    category: !power ? 'status' : type < MYSTERY ? 'physical' : 'special',
    // El 1 es de los que no tienen una fija (Magnitud, Fisura).
    power: power > 1 ? power : null,
    accuracy: accuracy || null,
    pp: row.getUint8(at.pp),
  };
}

export function learnsetReader(rom: Cartridge): Learnsets {
  const move = (id: number) =>
    rom.once(`movimiento ${id}`, async () => {
      const { row } = header.move;
      const data = parseMove(await rom.bytes((await rom.table('moveData')) + id * row, row));
      // La lista de las descripciones empieza por el movimiento 1. Sin la suya, lo demás vale igual.
      const description = await rom
        .table('moveInfo')
        .then((at) => rom.pointer(at + (id - 1) * 4))
        .then((at) => rom.text(at))
        .catch(() => null);
      return { ...data, description };
    });

  return {
    of: (national) =>
      rom.once(`nivel ${national}`, async () => {
        const species = internalSpecies3(national);
        if (species === null) return null;
        const list = await rom.bytes(await rom.pointer((await rom.table('learnsets')) + species * 4), LIST_MAX * 2);
        const words = Array.from({ length: LIST_MAX }, (_, i) => list.getUint16(i * 2, true));
        const end = words.indexOf(END);
        if (end < 1) return null;
        const learned = await Promise.all(
          words.slice(0, end).map(async (word) => {
            const id = word & ((1 << MOVE_BITS) - 1);
            if (id === 0 || id >= header.names.move.count) return null;
            const data = await move(id);
            // Sin él, la lista a medias se quedaría para toda la sesión.
            if (!data) throw new Error(`No se puede leer el movimiento ${id}`);
            return { id, level: word >> MOVE_BITS, ...data };
          }),
        );
        const known = learned.filter((m) => m !== null).sort((a, b) => a.level - b.level);
        return known.length ? known : null;
      }),
  };
}
