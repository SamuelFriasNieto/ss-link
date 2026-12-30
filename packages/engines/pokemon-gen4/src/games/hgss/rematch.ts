import type { RematchData } from '../../rematch/data';

// Las órdenes, de github.com/pret/pokeheartgold; los líderes, leídos en los guiones de la ROM y comprobados con el juego (#396).
export const REMATCH: RematchData = {
  vars: 0x8c,
  ops: {
    setVar: 0x29,
    subVar: 0x28,
    waitButton: 0x32,
    openMsg: 0x34,
    closeMsg: 0x35,
    encounterMusic: 0xda,
    trainerMsgParams: 0xd7,
    trainerMessage: 0xd6,
    trainerIsDouble: 0xd9,
    partyCheckForDouble: 0xde,
    trainerBattle: 0xd5,
    checkBattleWon: 0xdc,
    whiteOut: 0xdb,
  },
  battleEnd: [0, 0],
  beforeBattle: [0x1c6], // `ScrCmd_454`: solo cambia cómo se ve el personaje
  leaders: [
    [135, 2, 20, 0], // Pegaso
    [180, 2, 21, 1], // Antón
    [137, 1, 30, 2], // Blanca
    [80, 2, 31, 3], // Morti
    [139, 1, 34, 4], // Aníbal
    [138, 1, 33, 5], // Yasmina
    [140, 1, 32, 6], // Fredo
    [141, 1, 35, 7], // Débora
    [473, 1, 253, 8], // Brock
    [427, 1, 254, 9], // Misty
    [365, 24, 255, 10], // Teniente Surge
    [395, 1, 256, 11], // Erika
    [480, 2, 257, 12], // Sachiko
    [410, 1, 258, 13], // Sabrina
    [457, 1, 259, 14], // Blaine
    [496, 1, 261, 15], // Azul
  ],
};
