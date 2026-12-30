// La Liga de Blanco y Negro (ADR 0057), sacada de sus guiones (mapas 136 a 146 y 278) e idéntica en los dos juegos. Al Alto
// Mando se le reta en cualquier orden. La primera vez acaba en el Palacio de N, contra N y Ghechis; desde entonces, contra Mirto.
import type { League } from '../../duo-battle/league';

/** Cada miembro, por su número normal y el de revancha. N lleva a Reshiram en Blanco (586) y a Zekrom en Negro (587): es el mismo. */
const members: Readonly<Record<string, readonly number[]>> = {
  'league-shauntal': [228, 563], // Anís
  'league-marshal': [229, 564], // Lotto
  'league-grimsley': [230, 565], // Aza
  'league-caitlin': [231, 566], // Catleya
  'league-n': [586, 587],
  'league-ghetsis': [232],
  'league-alder': [407], // Mirto
};

export const LEAGUE: League = {
  members,
  cleared: 2400,
  // Al llegar a la entrada, su guion borra las cuatro marcas. La de cada uno se pone al hablarle, antes del combate.
  elite: [
    { seat: 'league-shauntal', flag: 2409, map: 140 },
    { seat: 'league-grimsley', flag: 2410, map: 141 },
    { seat: 'league-marshal', flag: 2411, map: 142 },
    { seat: 'league-caitlin', flag: 2412, map: 143 },
  ],
  // El 4 de esa variable es N vencido; con el 5 ya espera Ghechis, y vencerlo es ganar la Liga.
  first: { seats: ['league-n', 'league-ghetsis'], variable: 0x40b6, beaten: 4 },
  champion: 'league-alder',
  maps: [
    [136, 146],
    [264, 278],
  ],
};
