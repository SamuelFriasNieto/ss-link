import type { TestData } from '../../testing/data';

// Los números salen de la propia ROM (`zone_event_release.narc` y `trdata.narc`), con el juego en marcha para comprobarlos.
const story = { ausente: 'la historia compartida de Diamante aún no está hecha (#273)' };
const duo = { ausente: 'los combates en pareja de Diamante aún no están hechos (#274)' };

export const dp: TestData = {
  program: 'dp',
  continueFlag: 0x966, // la misma que en Platino: aparece en la Ruta 203
  VARS: 0xfb0,
  FLAGS: 0xfb0 + 288 * 2,
  NOWHERE: 0,
  linkRecord: { ausente: 'los combates entre jugadores de Diamante aún no están hechos (#275)' },
  clear: 0x964,
  maps: 559,
  samples: [3, 342, 411],
  storyBoss: story,
  scenes: story,
  // Pueblo Arena: delante de una criadora que no se mueve, y en medio del pueblo.
  dialogue: { map: 418, x: 183, y: 853 },
  outside: { map: 418, x: 189, y: 856 },
  grass: { ausente: 'los salvajes en pareja de Diamante aún no están hechos (#275)' },
  roles: {
    // El joven Tonio, en la Ruta 203: Bidoof y Zubat.
    approaching: { trainer: 4, map: 344, x: 201, y: 750, size: 2, walk: 'RIGHT' },
    single: duo,
    defeat: duo,
    boss: duo,
    companion: duo,
    secondCompanion: duo,
    league: duo,
    champion: duo,
  },
};
