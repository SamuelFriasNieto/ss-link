// De la ROM, lo que necesita un combate en pareja: los equipos de los entrenadores, de quién evoluciona cada especie, lo que da al caer, su
// curva de experiencia y lo que aprende. Se lee de la memoria, donde la consola la tiene entera. Las especies van con el número del juego.
import type { Previous, TrainerTeam } from '@ss-link/family-pokemon';
import { cartridge } from '../game';
import { type Game, u32, view } from '../readers';
import type { Yield } from './gains';

const ROM = 0x0800_0000;
const TRAINER = { class: 0x01, count: 0x20, party: 0x24 };
/** Con movimientos suyos, ocupa el doble. */
const MON = { size: 8, withMoves: 16, level: 2, species: 4 };
const OWN_MOVES = 1;
const MOST_MONS = 6;
/** Cinco por especie: cómo, con qué y en quién. */
const EVOLUTION = { each: 5, size: 8 };
/** Las que dicen el nivel. Las demás cuentan como si fueran al 30, como en `previousOf`. */
const BY_LEVEL = [4, 8, 9, 10, 11, 12, 13, 14];
const OTHERS_AT = 30;
const SPECIES = { exp: 9, evs: 10, curve: 19 };
const STATS = 6;
const LEVELS = 101;
const LEARNSET = { end: 0xffff, moveBits: 9, most: 64 };

export interface Trainers {
  teams: readonly (TrainerTeam | null)[];
  previous: Previous;
}

/** Null si aún no hay memoria. */
export function readTrainers(game: Game): Trainers | null {
  const { namedAt } = game.version;
  const { count, row } = cartridge.trainers;
  const table = view(game, u32(game, ROM + namedAt.trainers), count * row)?.raw;
  const { count: species } = cartridge.species;
  const evolutions = view(game, u32(game, ROM + namedAt.evolutions), species * EVOLUTION.each * EVOLUTION.size)?.raw;
  if (!table || !evolutions) return null;
  const rows = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const teams = Array.from({ length: count }, (_, id): TrainerTeam | null => {
    const at = id * row;
    const moves = (table[at] & OWN_MOVES) !== 0;
    const size = moves ? MON.withMoves : MON.size;
    const many = table[at + TRAINER.count];
    const raw = many && many <= MOST_MONS ? view(game, rows.getUint32(at + TRAINER.party, true), many * size)?.raw : null;
    if (!raw) return null;
    const mons = Array.from({ length: many }, (_, i) => ({
      level: raw[i * size + MON.level],
      species: raw[i * size + MON.species] | (raw[i * size + MON.species + 1] << 8),
      form: 0,
    }));
    return { trainerClass: table[at + TRAINER.class], moves, mons };
  });
  const previous = new Map<number, { species: number; level: number }>();
  const steps = new DataView(evolutions.buffer, evolutions.byteOffset, evolutions.byteLength);
  for (let from = 1; from < species; from++)
    for (let i = 0; i < EVOLUTION.each; i++) {
      const at = (from * EVOLUTION.each + i) * EVOLUTION.size;
      const [how, level, to] = [0, 2, 4].map((field) => steps.getUint16(at + field, true));
      if (how && to > 0 && to < species) previous.set(to, { species: from, level: BY_LEVEL.includes(how) ? level : OTHERS_AT });
    }
  return { teams, previous };
}

const speciesRow = (game: Game, species: number) => {
  const { count, row } = cartridge.species;
  return species > 0 && species < count ? (view(game, u32(game, ROM + cartridge.tables.species) + species * row, row)?.raw ?? null) : null;
};

export function readYield(game: Game, species: number): Yield | null {
  const row = speciesRow(game, species);
  if (!row) return null;
  const bits = row[SPECIES.evs] | (row[SPECIES.evs + 1] << 8);
  return { exp: row[SPECIES.exp], evs: Array.from({ length: STATS }, (_, i) => (bits >> (i * 2)) & 3) };
}

/** La experiencia con la que empieza ese nivel. Null si la especie no existe. */
export function expAt(game: Game, species: number, level: number): number | null {
  const row = speciesRow(game, species);
  return row && u32(game, u32(game, ROM + game.version.namedAt.experience) + (row[SPECIES.curve] * LEVELS + level) * 4);
}

/** Lo que aprende al subir, en orden. */
export function learnedBy(game: Game, species: number): { id: number; level: number }[] {
  if (!speciesRow(game, species)) return [];
  const list = view(game, u32(game, u32(game, ROM + game.version.namedAt.learnsets) + species * 4), LEARNSET.most * 2)?.raw ?? [];
  const learned: { id: number; level: number }[] = [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    const word = list[i] | (list[i + 1] << 8);
    if (word === LEARNSET.end) break;
    learned.push({ id: word & ((1 << LEARNSET.moveBits) - 1), level: word >> LEARNSET.moveBits });
  }
  return learned;
}
