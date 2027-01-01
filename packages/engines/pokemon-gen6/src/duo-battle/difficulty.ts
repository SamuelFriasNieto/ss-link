// La dificultad de los combates de entrenador (ADR 0047): los jefes y de quién salen sus Pokémon de más. Son números de entrenador de
// la ROM, iguales en los dos juegos de cada programa y en todos los idiomas.
import { bossSources, type DuoSettings, extras, MAX_SPECIES_GEN6, type Previous, type TrainerTeam } from '@ss-link/family-pokemon';
import type { ProgramData } from '../programs';

/** Con un solo equipo en todo el juego no hay de dónde sacar Pokémon de más: solo cuenta el ajuste de niveles. */
const BOSSES_ALONE: readonly number[] = [
  345, // Xero
  302, // Alejandro
  602, // A. Z.
];

/** Cada combate, de los siguientes del mismo personaje. El rival y Xana, por el inicial con el que juegan. */
const LINES: readonly (readonly number[])[] = [
  // Los líderes, con sus equipos del Castillo de Batalla. Corelia, antes, en Pueblo Crómlech; con Lucario en la torre no gana ninguno.
  [6, 254, 262], // Violeta
  [76, 261, 279], // Lino
  [613, 21, 255, 263, 188], // Corelia
  [22, 256, 264], // Amaro
  [23, 257, 265], // Lem
  [24, 258, 266], // Valeria
  [25, 259, 267], // Ástrid
  [26, 260, 268], // Édel
  // El Alto Mando y la campeona, que en el Castillo llevan las mismas especies.
  [187, 272], // Tileo
  [269, 273, 507], // Malva
  [270, 274], // Drácena
  [271, 275], // Narciso
  [276, 277], // Dianta
  // El rival, con el inicial de fuego, de agua y de planta.
  [435, 130, 329, 184, 332, 604, 335, 338, 341, 519], // Kalm
  [436, 131, 330, 185, 333, 605, 336, 339, 342, 520],
  [437, 132, 331, 186, 334, 606, 337, 340, 343, 521],
  [596, 575, 581, 578, 584, 607, 587, 590, 593, 599], // Serena
  [597, 576, 582, 579, 585, 608, 588, 591, 594, 600],
  [598, 577, 583, 580, 586, 609, 589, 592, 595, 601],
  // Los amigos.
  [139, 323], // Xana, con el inicial de fuego
  [137, 321], // de agua
  [138, 322], // de planta
  [573, 438, 324], // Beni
  [439, 325], // Trovato
  [327, 328], // Ciprés
  // El Team Flare.
  [303, 525, 526], // Lysson
  [175, 344], // Amapola
  [346, 347], // Melia
  [348, 349], // Caléndula
  [350, 351], // Begonia
];

// ---- Rubí Omega y Zafiro Alfa. De la ROM de Rubí Omega, por sus nombres, sus clases y sus equipos.

/** Los líderes solo tienen un equipo: no hay ni revancha ni Castillo de Batalla. */
const ORAS_ALONE: readonly number[] = [
  561, // Petra
  563, // Marcial
  567, // Erico
  569, // Candela
  570, // Norman
  571, // Alana
  552, // Vito y Leti
];
/** El rival, por el inicial con el que juega: planta, fuego y agua. */
const ORAS_LINES: readonly (readonly number[])[] = [
  [1, 289, 674, 292, 527, 699], // Bruno
  [2, 290, 675, 293, 528, 700],
  [3, 291, 676, 294, 529, 701],
  [4, 295, 677, 298, 530, 906], // Aura
  [5, 296, 678, 299, 531, 907],
  [6, 297, 679, 300, 532, 908],
  [518, 583, 944, 946], // Blasco
  [572, 943], // Plubio, líder y después de la Liga
  // El Alto Mando y el campeón, también en la segunda vuelta.
  [553, 909], // Sixto
  [554, 910], // Fátima
  [555, 911], // Nívea
  [556, 912], // Dracón
  [557, 913], // Máximo
  // Los equipos Aqua y Magma.
  [231, 178], // Aquiles
  [236, 235], // Magno
  [683, 684, 685, 686, 687], // Matías
  [688, 689, 690], // Silvina
  [691, 692, 693], // Tatiano
  [694, 695, 696, 697, 698], // Carola
  [898, 713], // Tristana
];

export const BOSSES = {
  xy: bossSources({ BOSSES_ALONE, REMATCHES: [], LINES, CIRCLES: [] }),
  oras: bossSources({ BOSSES_ALONE: ORAS_ALONE, REMATCHES: [], LINES: ORAS_LINES, CIRCLES: [] }),
} satisfies Record<ProgramData['programId'], unknown>;

/** Los Pokémon de más de ese entrenador, en orden. */
export const extrasFor = (
  program: ProgramData['programId'],
  teams: readonly (TrainerTeam | null)[],
  previous: Previous,
  trainer: number,
  difficulty: DuoSettings['difficulty'],
  capacity: 3 | 6,
) => extras(BOSSES[program], teams, previous, trainer, difficulty, capacity, (species) => species > 0 && species <= MAX_SPECIES_GEN6);
