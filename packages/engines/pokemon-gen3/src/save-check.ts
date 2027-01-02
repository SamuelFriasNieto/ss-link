// Reconocer una partida de Esmeralda (ADR 0081): basta con que una de sus dos copias esté entera (`story/saved-game.ts`).
import type { SaveCheck } from '@ss-link/core';
import { savedGame } from './game';
import { readCopy } from './story/saved-game';

const { copies, key, otherGames } = savedGame;

export const saveCheck: SaveCheck = {
  accepts: (save) =>
    copies.some((first) => {
      const copy = readCopy(save, first);
      // Los demás juegos de la generación dejan a cero lo que no usan, y sus sumas también cuadran.
      return !!copy && !otherGames.includes(new DataView(copy.block2.buffer).getUint32(key, true));
    }),
};
