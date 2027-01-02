// La dificultad de los combates de entrenador (ADR 0047): los jefes y de quién salen sus Pokémon de más. Son números de entrenador de
// la ROM, iguales en todos los idiomas.
import { bossSources, type DuoSettings, extras } from '@ss-link/family-pokemon';
import { cartridge } from '../game';
import type { Trainers } from './trainers';

/** Con un solo equipo en todo el juego no hay de dónde sacar Pokémon de más: solo cuenta el ajuste de niveles. */
const BOSSES_ALONE: readonly number[] = [
  261, // Sixto
  262, // Fátima
  263, // Nívea
  264, // Dracón
  335, // Plubio
  30, // Matías
  34, // Aquiles
  804, // Máximo
];

/** Cada combate, de los siguientes del mismo personaje. El rival, por el inicial del jugador. */
const LINES: readonly (readonly number[])[] = [
  // Los líderes, con sus equipos de revancha.
  [265, 770, 771, 772, 773], // Petra
  [266, 774, 775, 776, 777], // Marcial
  [267, 778, 779, 780, 781], // Erico
  [268, 782, 783, 784, 785], // Candela
  [269, 786, 787, 788, 789], // Norman
  [270, 790, 791, 792, 793], // Alana
  [271, 794, 795, 796, 797], // Vito y Leti
  [272, 798, 799, 800, 801], // Galano
  // Bruno y Aura: Ruta 103, Férrica, Ruta 110, Ruta 119 y Calagua.
  [523, 592, 524, 525, 662], // Treecko
  [526, 599, 527, 528, 663], // Torchic
  [520, 593, 521, 522, 661], // Mudkip
  [532, 768, 533, 534, 665],
  [535, 769, 536, 537, 666],
  [529, 600, 530, 531, 664],
  [656, 519, 657, 658, 659, 660], // Blasco
  // Los equipos Aqua y Magma.
  [32, 33], // Silvina
  [602, 601, 734], // Magno
  [597, 732, 514], // Tatiano
];

const BOSSES = bossSources({ BOSSES_ALONE, REMATCHES: [], LINES, CIRCLES: [] });
export const isBoss = (trainer: number): boolean => BOSSES.has(trainer);

/** Los Pokémon de más de ese entrenador, en orden. */
export const extrasFor = ({ teams, previous }: Trainers, trainer: number, difficulty: DuoSettings['difficulty'], capacity: 3 | 6) =>
  extras(BOSSES, teams, previous, trainer, difficulty, capacity, (species) => species > 0 && species < cartridge.species.count);
