import type { EngineGame } from '@ss-link/core';

/** Los juegos del motor (ADR 0008). La app aún no enseña esta carátula, porque solo admite PNG: queda para cuando ofrezca el juego (#486). */
export const games: readonly EngineGame[] = [
  { id: 'emerald', name: 'Pokémon Esmeralda', prefixes: ['BPE'], coverUrl: 'https://images.wikidexcdn.net/mwuploads/wikidex/0/02/latest/20211108123052/Caratula_Esmeralda.jpg' },
];

/** Cómo son por dentro las estructuras del programa. Dónde empiezan, en `versions/*.json`. */
export const program = {
  world: 'emerald',
  /** En `main`: la rutina de cada VBlank. Es nula mientras el juego cambia de sitio los bloques de la partida, y en algunas cargas. */
  vblank: 0x0c,
  /** En el primer bloque: la casilla (X e Y, de 16 bits con signo) y el mapa (grupo y número). */
  place: { at: 0x00, size: 6, x: 0, y: 2, group: 4, map: 5 },
  /** En el segundo bloque: un bit por especie, por su número de la Pokédex nacional. */
  dex: { size: 52, caught: 0x28, seen: 0x5c },
} as const;
