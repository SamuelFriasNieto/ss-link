// La Liga (ADR 0057): quién es cada miembro, qué marca lo da por vencido y en qué mapas se juega. Sale de los guiones de sus mapas,
// idénticos en los dos juegos de cada programa.
//
// En X e Y, al Alto Mando se le reta en cualquier orden, después espera Dianta, y los entrenadores son los mismos siempre. En Rubí
// Omega y Zafiro Alfa se va en orden hasta Máximo, y cuando la historia abre la segunda vuelta son otros, con sus propias marcas.

import type { ProgramData } from '../programs';

type ProgramId = ProgramData['programId'];

/** Lo que hay que saber de una partida. */
export interface Progress {
  map: number;
  flag: (id: number) => boolean;
  variable: (id: number) => number;
  girl: boolean;
}

interface Member {
  seat: string;
  trainer: number;
  /** La marca de que ya no le queda a este intento. Sin ella, siempre vuelve a luchar. */
  beaten?: number;
}
interface League {
  /** De la entrada a la sala del último. Detrás está el Salón de la Fama, que ya no es de este intento. */
  maps: { first: number; last: number };
  /** La marca de que la partida ya ha ganado la Liga. La pone el Salón de la Fama. */
  cleared: number;
  rounds: readonly (readonly Member[])[];
  /** Por qué vuelta va; sin ella, solo hay una. */
  round?: (progress: Progress) => number;
}

/** En Rubí Omega y Zafiro Alfa, los del Alto Mando se dan por vencidos con la marca de cualquier entrenador. */
const marked = (seat: string, trainer: number): Member => ({ seat, trainer, beaten: 1740 + trainer });
/** La historia de después de la Liga, que lleva cada protagonista en su variable, y desde cuándo abre la segunda vuelta. */
const AFTER = { boy: 16498, girl: 16500, second: 6 } as const;

const LEAGUES: Record<ProgramId, League> = {
  xy: {
    maps: { first: 245, last: 256 },
    cleared: 2640,
    // Sus marcas las pone el guion de cada uno al ganar y las borra el de la entrada.
    rounds: [
      [
        { seat: 'league-malva', trainer: 269, beaten: 375 },
        { seat: 'league-siebold', trainer: 271, beaten: 376 }, // Narciso
        { seat: 'league-wikstrom', trainer: 187, beaten: 377 }, // Tileo
        { seat: 'league-drasna', trainer: 270, beaten: 378 }, // Drácena
        { seat: 'league-diantha', trainer: 276 }, // Dianta
      ],
    ],
  },
  oras: {
    maps: { first: 354, last: 364 },
    cleared: 2720,
    // Al perder, el guion de cada uno borra las marcas de los anteriores.
    rounds: [
      [
        marked('league-sidney', 553), // Sixto
        marked('league-phoebe', 554), // Fátima
        marked('league-glacia', 555), // Nívea
        marked('league-drake', 556), // Dracón
        // Máximo. Vencido, no vuelve a luchar hasta la segunda vuelta.
        marked('league-steven', 557),
      ],
      [
        marked('league-sidney', 909),
        marked('league-phoebe', 910),
        marked('league-glacia', 911),
        marked('league-drake', 912),
        { seat: 'league-steven', trainer: 913 },
      ],
    ],
    round: ({ variable, girl }) => (variable(girl ? AFTER.girl : AFTER.boy) >= AFTER.second ? 1 : 0),
  },
};

export const clearedFlag = (program: ProgramId): number => LEAGUES[program].cleared;

/** El miembro de la Liga de un combate, por sus entrenadores: retan siempre de uno en uno. */
export const seatOf = (program: ProgramId, trainers: readonly number[]): string | undefined =>
  trainers.length === 1 ? LEAGUES[program].rounds.flat().find(({ trainer }) => trainer === trainers[0])?.seat : undefined;

/** Los miembros que una partida aún tiene por delante sin salir de la Liga; fuera, ninguno. */
export function aheadOf(program: ProgramId, progress: Progress): string[] {
  const { maps, rounds, round } = LEAGUES[program];
  if (progress.map < maps.first || progress.map > maps.last) return [];
  return rounds[round?.(progress) ?? 0].filter(({ beaten }) => beaten === undefined || !progress.flag(beaten)).map(({ seat }) => seat);
}
