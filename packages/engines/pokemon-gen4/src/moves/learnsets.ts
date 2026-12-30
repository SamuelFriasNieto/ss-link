// Lo que aprende cada especie por nivel y los datos de esos movimientos, de la ROM (ADR 0066): las listas (`wotbl` de pret,
// un archivo por especie), los datos (`waza_tbl`, 16 bytes por movimiento) y las descripciones, de los textos del juego.
import type { RomReader } from '@ss-link/core';
import { decodeMessages, type LearnedMove, type Learnsets, MAX_SPECIES, type MoveType } from '@ss-link/family-pokemon';
import { type Narc, openNarc, romFiles } from '@ss-link/system-nds';
import type { Game } from '../game';

const END = 0xffff;
const DATA = { category: 2, power: 3, type: 4, accuracy: 5, pp: 6 };
const CATEGORIES = ['physical', 'special', 'status'] as const;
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

/** Las formas con lista propia van detrás de todas las especies, seguidas: el archivo de la primera, y cuántas son. */
const FORMS: Readonly<Record<number, { first: number; count: number }>> = {
  386: { first: 496, count: 3 }, // Deoxys
  413: { first: 499, count: 2 }, // Wormadam
  487: { first: 501, count: 1 }, // Giratina (no en Diamante y Perla, como las dos siguientes)
  492: { first: 502, count: 1 }, // Shaymin
  479: { first: 503, count: 5 }, // Rotom
};

/** Las líneas del juego, en una: una palabra partida por su guion queda junta. */
const oneLine = (text: string) => text.replace(/-\n/g, '-').replace(/\s+/g, ' ').trim();

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** La lista de un archivo: en cada palabra, el movimiento en los 9 bits bajos y el nivel en los 7 altos. */
function parseList(bytes: Uint8Array): { id: number; level: number }[] {
  const list: { id: number; level: number }[] = [];
  for (let at = 0; at + 2 <= bytes.length; at += 2) {
    const word = view(bytes).getUint16(at, true);
    if (word === END) break;
    list.push({ id: word & 0x1ff, level: word >>> 9 });
  }
  // La ROM no las trae todas en orden.
  return list.sort((a, b) => a.level - b.level);
}

function parseMove(data: Uint8Array): Omit<LearnedMove, 'id' | 'level' | 'description'> {
  const power = data[DATA.power];
  return {
    type: TYPES[data[DATA.type]] ?? 'unknown',
    category: CATEGORIES[data[DATA.category]] ?? 'status',
    // El 1 es de los que no tienen una fija (Magnitud, Fisura): el juego tampoco enseña ninguna.
    power: power > 1 ? power : null,
    accuracy: data[DATA.accuracy] || null,
    pp: data[DATA.pp],
  };
}

export function learnsetReader(rom: RomReader, { archives, textFiles }: Pick<Game, 'archives' | 'textFiles'>): Learnsets {
  const narc = async (path: string): Promise<Narc | null> => {
    const file = (await romFiles(rom)).open(path);
    return file && openNarc(file);
  };
  let texts: string[] | null = null;
  /** Se leen una vez; un fallo no se recuerda. */
  const descriptions = async () => {
    if (texts) return texts;
    const bytes = await (await narc(archives.messages))?.file(textFiles.moveInfo);
    return (texts = bytes ? (decodeMessages(bytes, '\n')?.map(oneLine) ?? null) : null);
  };
  const read = async (species: number, form: number): Promise<LearnedMove[] | null> => {
    const [lists, moves, info] = await Promise.all([narc(archives.learnsets), narc(archives.moves), descriptions().catch(() => null)]);
    if (!lists || !moves) return null;
    const own = FORMS[species];
    const ofForm = own && form >= 1 && form <= own.count ? await lists.file(own.first + form - 1) : null;
    const bytes = ofForm ?? (await lists.file(species));
    if (!bytes) return null;
    const learned = await Promise.all(
      parseList(bytes).map(async ({ id, level }) => {
        const data = await moves.file(id);
        return data && data.length > DATA.pp ? { id, level, ...parseMove(data), description: info?.[id] || null } : null;
      }),
    );
    return learned.filter((m) => m !== null);
  };
  // Detrás de las especies están las formas: una de la 5.ª generación (de un amigo) no puede salir como una de ellas.
  return { of: async (species, form) => (species > MAX_SPECIES ? null : read(species, form).catch(() => null)) };
}
