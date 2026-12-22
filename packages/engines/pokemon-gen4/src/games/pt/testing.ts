import type { TestData } from '../../testing/data';

/** Sin mapa en marcha no se puede llevar al jugador a ningún sitio (#217). */
const NO_MAP = { ausente: 'en Platino aún no se puede llevar al jugador a otro mapa' };
const NO_STORY = { ausente: 'la historia de Platino aún no está hecha' };
const NO_BATTLE = { ausente: 'los combates de Platino aún no están hechos' };

// Los números salen de los datos de github.com/pret/pokeplatinum.
export const pt: TestData = {
  program: 'pt',
  VARS: 0xdc0,
  FLAGS: 0xdc0 + 288 * 2,
  NOWHERE: 0,
  clear: 0x964,
  maps: 593,
  samples: [3, 411],
  storyBoss: NO_STORY,
  scenes: NO_STORY,
  dialogue: NO_MAP,
  outside: NO_MAP,
  roles: {
    approaching: NO_BATTLE,
    single: NO_BATTLE,
    defeat: NO_BATTLE,
    boss: NO_BATTLE,
    companion: NO_BATTLE,
    secondCompanion: NO_BATTLE,
    league: NO_BATTLE,
    champion: NO_BATTLE,
  },
};
