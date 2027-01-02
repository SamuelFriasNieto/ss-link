// Lo que lee el jugador, en español: de aquí sale la forma de los demás idiomas (ADR 0075).
/** Los jefes de la historia en pareja: cómo se llaman, y lo que dan, por su clave. */
export interface StoryTexts {
  bosses: Record<
    | 'gym-viola'
    | 'tierno-route-5'
    | 'gym-grant'
    | 'korrina-geosenge'
    | 'rival-tower-of-mastery'
    | 'gym-korrina'
    | 'rival-coumarine'
    | 'gym-ramos'
    | 'aliana-power-plant'
    | 'gym-clemont'
    | 'rival-route-14'
    | 'gym-valerie'
    | 'poke-ball-factory'
    | 'mable-frost-cavern'
    | 'rival-anistar'
    | 'gym-olympia'
    | 'lysandre-labs'
    | 'aliana-labs'
    | 'celosia-bryony-labs'
    | 'mable-labs'
    | 'xerosic-labs'
    | 'lysandre-hideout'
    | 'sycamore-couriway'
    | 'friends-route-19'
    | 'gym-wulfric'
    | 'rival-victory-road'
    | 'gym-roxanne'
    | 'gym-brawly'
    | 'gym-wattson'
    | 'gym-flannery'
    | 'gym-norman'
    | 'gym-winona'
    | 'gym-tate-liza'
    | 'gym-wallace'
    | 'rival-route-103'
    | 'rival-route-110'
    | 'wally-mauville'
    | 'team-meteor-falls'
    | 'team-mt-chimney'
    | 'team-weather-institute'
    | 'rival-route-119'
    | 'rival-lilycove'
    | 'team-mt-pyre'
    | 'team-hideout'
    | 'wally-victory-road',
    string
  >;
  badges: Record<
    | 'bug'
    | 'cliff'
    | 'rumble'
    | 'plant'
    | 'voltage'
    | 'fairy'
    | 'psychic'
    | 'iceberg'
    | 'stone'
    | 'knuckle'
    | 'dynamo'
    | 'heat'
    | 'balance'
    | 'feather'
    | 'mind'
    | 'rain',
    string
  >;
  items: Record<
    | 'honey'
    | 'fullRestores'
    | 'masterBall'
    | 'bigNugget'
    | 'elevatorKey'
    | 'waterfall'
    | 'maxRevives'
    | 'dowsingMachine'
    | 'rockSmash'
    | 'fly'
    | 'meteorite'
    | 'redOrb'
    | 'blueOrb'
    | 'dawnStone',
    string
  >;
  places: Record<'prismTower' | 'laverreGym' | 'anistarGym' | 'snowbelleGym' | 'rustboroGym' | 'lavaridgeGym' | 'petalburgGym' | 'mossdeepGym', string>;
  tm(number: string): string;
}

export interface Texts {
  noMemory: string;
  cannotRead: string;
  /** Lo que de momento solo va en X e Y. */
  notHere: string;
  notStarted: string;
  noParty: string;
  noBattle: string;
  noMap: string;
  noRom: string;
  noWild: string;
  readingWild: string;
  noItems: string;
  readingItems: string;
  noInstantText: string;
  noExp: string;
  noExpRoom: string;
  noDuo: string;
  noVersus: string;
  battleBusy: string;
  unknownBattle: string;
  noneAble: string;
  tradeBusy: string;
  noTrade: string;
  tradeLast: string;
  tradeBroken: string;
  tradeItem: string;
  tradeForm: string;
  /** En las calles de Luminalia, por el fallo de X e Y 1.0 al guardar en ellas. */
  tradeStreets: string;
  /** A quién se espera con cada número de medallas (ADR 0056). */
  leaders: Record<
    | 'viola'
    | 'grant'
    | 'korrina'
    | 'ramos'
    | 'clemont'
    | 'valerie'
    | 'olympia'
    | 'wulfric'
    | 'diantha'
    | 'roxanne'
    | 'brawly'
    | 'wattson'
    | 'flannery'
    | 'norman'
    | 'winona'
    | 'tateLiza'
    | 'wallace'
    | 'steven',
    string
  >;
  alreadyWide: string;
  lumioseStuck: string;
  story: StoryTexts;
}

export const es: Texts = {
  noMemory: 'La memoria del juego no está disponible',
  cannotRead: 'No se sabe leer esta versión del juego',
  notHere: 'Todavía no funciona en Rubí Omega ni en Zafiro Alfa',
  notStarted: 'La partida aún no ha empezado (¿estás en la pantalla de título?)',
  noParty: 'Todavía no hay equipo',
  noBattle: 'No hay combate en curso',
  noMap: 'Aún no has entrado en el mapa',
  noRom: 'No se puede leer la ROM',
  noWild: 'No se pueden leer los salvajes de este mapa',
  readingWild: 'Leyendo los salvajes del mapa',
  noItems: 'No se pueden leer los objetos de este mapa',
  readingItems: 'Leyendo los objetos del mapa',
  noInstantText: 'Esta versión del juego no permite el texto instantáneo',
  noExp: 'Esta versión del juego no permite cambiar la experiencia',
  noExpRoom: 'No queda sitio en la memoria del juego para cambiar la experiencia',
  noDuo: 'Esta versión del juego no permite los combates en pareja',
  noVersus: 'Esta versión del juego no permite combatir entre jugadores',
  battleBusy: 'No se puede combatir ahora',
  unknownBattle: 'Esta clase de combate aún no se sabe leer',
  noneAble: 'No te queda ningún Pokémon que pueda luchar',
  tradeBusy: 'No se puede intercambiar ahora',
  noTrade: 'Esta versión del juego no permite intercambiar',
  tradeLast: 'Es el último que puede luchar',
  tradeBroken: 'Sus datos no son válidos',
  tradeItem: 'Lleva un objeto que no existe en este juego',
  tradeForm: 'Este juego no conoce esa forma',
  tradeStreets: 'Aquí, guardar puede estropear la partida: sal de las calles de Ciudad Luminalia',
  leaders: {
    viola: 'Violeta',
    grant: 'Lino',
    korrina: 'Corelia',
    ramos: 'Amaro',
    clemont: 'Lem',
    valerie: 'Valeria',
    olympia: 'Ástrid',
    wulfric: 'Édel',
    diantha: 'Dianta',
    roxanne: 'Petra',
    brawly: 'Marcial',
    wattson: 'Erico',
    flannery: 'Candela',
    norman: 'Norman',
    winona: 'Alana',
    tateLiza: 'Vito y Leti',
    wallace: 'Plubio',
    steven: 'Máximo',
  },
  alreadyWide: 'Este juego ya se ve en panorámica',
  lumioseStuck:
    'Es un fallo conocido de Pokémon X e Y 1.0 al guardar en las calles de Ciudad Luminalia. Tu partida no se ha perdido: puedes seguir dentro de un edificio de esa misma calle, con tu equipo y todo lo demás como estaba.',
  story: {
    bosses: {
      'gym-viola': 'Violeta',
      'tierno-route-5': 'Beni en la Ruta 5',
      'gym-grant': 'Lino',
      'korrina-geosenge': 'Corelia en Pueblo Crómlech',
      'rival-tower-of-mastery': 'vuestro rival en la Torre Maestra',
      'gym-korrina': 'Corelia',
      'rival-coumarine': 'vuestro rival en Ciudad Témpera',
      'gym-ramos': 'Amaro',
      'aliana-power-plant': 'Amapola en la Central de Kalos',
      'gym-clemont': 'Lem',
      'rival-route-14': 'vuestro rival en la Ruta 14',
      'gym-valerie': 'Valeria',
      'poke-ball-factory': 'Caléndula y Begonia en la Fábrica de Poké Balls',
      'mable-frost-cavern': 'Melia en la Gruta Helada',
      'rival-anistar': 'vuestro rival en Ciudad Fluxus',
      'gym-olympia': 'Ástrid',
      'lysandre-labs': 'Lysson en los Laboratorios Lysson',
      'aliana-labs': 'Amapola en los Laboratorios Lysson',
      'celosia-bryony-labs': 'Caléndula y Begonia en los Laboratorios Lysson',
      'mable-labs': 'Melia en los Laboratorios Lysson',
      'xerosic-labs': 'Xero en los Laboratorios Lysson',
      'lysandre-hideout': 'Lysson en la Guarida Team Flare',
      'sycamore-couriway': 'el profesor Ciprés en Pueblo Mosaico',
      'friends-route-19': 'Xana, Beni y Trovato en la Ruta 19',
      'gym-wulfric': 'Édel',
      'rival-victory-road': 'vuestro rival en la Calle Victoria',
      'gym-roxanne': 'Petra',
      'gym-brawly': 'Marcial',
      'gym-wattson': 'Erico',
      'gym-flannery': 'Candela',
      'gym-norman': 'Norman',
      'gym-winona': 'Alana',
      'gym-tate-liza': 'Vito y Leti',
      'gym-wallace': 'Plubio',
      'rival-route-103': 'vuestro rival en la Ruta 103',
      'rival-route-110': 'vuestro rival en la Ruta 110',
      'wally-mauville': 'Blasco en Ciudad Malvalona',
      'team-meteor-falls': 'el Equipo Aqua o Magma en la Cascada Meteoro',
      'team-mt-chimney': 'el Equipo Aqua o Magma en el Monte Cenizo',
      'team-weather-institute': 'el Equipo Aqua o Magma en el Instituto Meteorológico',
      'rival-route-119': 'vuestro rival en la Ruta 119',
      'rival-lilycove': 'vuestro rival en Ciudad Calagua',
      'team-mt-pyre': 'el Equipo Aqua o Magma en el Monte Pírico',
      'team-hideout': 'el Equipo Aqua o Magma en su guarida',
      'wally-victory-road': 'Blasco en la Calle Victoria',
    },
    badges: {
      bug: 'Medalla Insecto',
      cliff: 'Medalla Muro',
      rumble: 'Medalla Lid',
      plant: 'Medalla Hoja',
      voltage: 'Medalla Voltaje',
      fairy: 'Medalla Hada',
      psychic: 'Medalla Psique',
      iceberg: 'Medalla Iceberg',
      stone: 'Medalla Piedra',
      knuckle: 'Medalla Puño',
      dynamo: 'Medalla Dinamo',
      heat: 'Medalla Calor',
      balance: 'Medalla Equilibrio',
      feather: 'Medalla Pluma',
      mind: 'Medalla Mente',
      rain: 'Medalla Lluvia',
    },
    items: {
      honey: '3 Mieles',
      fullRestores: '2 Restaurar Todo',
      masterBall: 'una Master Ball',
      bigNugget: 'una Maxipepita',
      elevatorKey: 'la Llave Ascensor',
      waterfall: 'la MO05 (Cascada)',
      maxRevives: '2 Revivir Máximo',
      dowsingMachine: 'el Zahorí',
      rockSmash: 'la MO06 (Golpe Roca)',
      fly: 'la MO02 (Vuelo)',
      meteorite: 'el Meteorito',
      redOrb: 'el Prisma Rojo',
      blueOrb: 'el Prisma Azul',
      dawnStone: 'una Piedra Alba',
    },
    places: {
      prismTower: 'la Torre Prisma',
      laverreGym: 'el gimnasio de Ciudad Romantis',
      anistarGym: 'el gimnasio de Ciudad Fluxus',
      snowbelleGym: 'el gimnasio de Ciudad Fractal',
      rustboroGym: 'el gimnasio de Ciudad Férrica',
      lavaridgeGym: 'el gimnasio de Pueblo Lavacalda',
      petalburgGym: 'el gimnasio de Ciudad Petalia',
      mossdeepGym: 'el gimnasio de Ciudad Algaria',
    },
    tm: (number) => `MT${number}`,
  },
};
