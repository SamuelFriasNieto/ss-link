import type { RomReader } from '@ss-link/core';
import { decodeMessages6, type LearnedMove, type Learnsets, MAX_SPECIES_GEN6, type MoveType } from '@ss-link/family-pokemon';
import type { Language } from './language';
import type { Archives } from './programs';
import { moveData, romStore } from './rom-files';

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
  'fairy',
];
const CATEGORIES = ['status', 'physical', 'special'] as const;
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

export function learnsets(rom: RomReader, archives: Archives, language: Language): Learnsets {
  const store = romStore(rom);
  const descriptions = (path: string) =>
    store.once(path, async () => {
      const bytes = await store.file(path, archives.descriptions);
      const list = bytes && decodeMessages6(bytes);
      return list?.length === archives.texts.move.count ? list : null;
    });

  // PersonalInfo6XY de PKHeX. Las formas solo visuales comparten la lista base.
  const index = async (species: number, form: number) => {
    if (!Number.isInteger(form) || form <= 0) return species;
    const info = await store.file(archives.personal, species);
    if (!info || info.length < 0x21) return null;
    const first = view(info).getUint16(0x1c, true);
    return first && form < info[0x20] ? first + form - 1 : species;
  };

  const move = (id: number) =>
    store.once(`movimiento ${id}`, async () => {
      const data = await moveData(store, archives, id);
      if (!data || !data[5] || !TYPES[data[0]] || !CATEGORIES[data[2]]) return null;
      const [type, , category, power, accuracy, pp] = data;
      return {
        id,
        type: TYPES[type],
        category: CATEGORIES[category],
        pp,
        power: power > 1 ? power : null,
        accuracy: accuracy && accuracy <= 100 ? accuracy : null,
      };
    });

  const read = async (species: number, form: number): Promise<LearnedMove[] | null> => {
    if (!Number.isInteger(species) || species < 1 || species > MAX_SPECIES_GEN6) return null;
    const file = await index(species, form);
    if (file === null) return null;
    const bytes = await store.file(archives.learnsets, file);
    if (!bytes || bytes.length < 8 || bytes.length % 4) return null;
    const list = view(bytes);
    if (list.getUint32(bytes.length - 4, true) !== 0xffffffff) return null;
    const path = archives.messages[language.now() ?? 0];
    const info = path && (await descriptions(path));
    const moves: LearnedMove[] = [];
    for (let at = 0; at < bytes.length - 4; at += 4) {
      const id = list.getUint16(at, true);
      const level = list.getUint16(at + 2, true);
      if (!id || id >= archives.texts.move.count || !level || level > 100) return null;
      const data = await move(id);
      if (!data) return null;
      moves.push({ ...data, level, description: info?.[id]?.trim() || null });
    }
    return moves.sort((a, b) => a.level - b.level);
  };
  return { of: (species, form) => read(species, form).catch(() => null) };
}
