import type { RematchData } from '../../rematch/data';

// Las órdenes, de github.com/pret/pokediamond; los líderes, leídos en los guiones de la ROM y comprobados con el juego (#396).
export const REMATCH: RematchData = {
  vars: 0x88,
  ops: {
    setVar: 0x28,
    subVar: 0x27,
    waitButton: 0x31,
    openMsg: 0x33,
    closeMsg: 0x34,
    encounterMusic: 0xea,
    trainerMsgParams: 0xe7,
    trainerMessage: 0xe6,
    trainerIsDouble: 0xe9,
    partyCheckForDouble: 0xee,
    trainerBattle: 0xe5,
    checkBattleWon: 0xec,
    whiteOut: 0xeb,
  },
  battleEnd: [],
  beforeBattle: [],
  leaders: [
    [47, 1, 246, 0], // Roco
    [68, 3, 315, 1], // Gardenia
    [133, 2, 317, 2], // Brega
    [122, 5, 316, 3], // Mananti
    [100, 1, 318, 4], // Fantina
    [35, 2, 250, 5], // Acerón
    [167, 2, 319, 6], // Inverna
    [156, 4, 320, 7], // Lectro
  ],
};
