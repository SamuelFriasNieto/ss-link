// Los juegos del motor y los datos del programa de X e Y. Los de Rubí Omega y Zafiro Alfa, que es otro, en `oras.ts`.
import type { EngineGame } from '@ss-link/core';

const covers = 'https://images.wikidexcdn.net/mwuploads/wikidex/';
/** Cada pareja es un solo programa (ADR 0008): cuál es el de cada juego lo dice `programs.ts`. */
export const games: readonly EngineGame[] = [
  { id: 'x', name: 'Pokémon X', prefixes: ['EKJ'], coverUrl: covers + '8/81/latest/20130621162341/Pokémon_X_Carátula.png' },
  { id: 'y', name: 'Pokémon Y', prefixes: ['EK2'], coverUrl: covers + '6/6f/latest/20130621162348/Pokémon_Y_Carátula.png' },
  { id: 'omega-ruby', name: 'Pokémon Rubí Omega', prefixes: ['ECR'], coverUrl: covers + '5/5d/latest/20150827182103/Carátula_Pokémon_Rubí_Omega.png' },
  { id: 'alpha-sapphire', name: 'Pokémon Zafiro Alfa', prefixes: ['ECL'], coverUrl: covers + 'a/a6/latest/20150827181525/Carátula_Pokémon_Zafiro_Alfa.png' },
];

/** Cómo son por dentro los objetos del programa de X e Y. Dónde empiezan, en `versions/*.json`. */
export const program = {
  /** Donde empieza, en todos los juegos de 3DS. */
  start: 0x0010_0000,
  world: 'kalos' as string,
  /** En lo que señala `gamePointer`, el puntero al juego en marcha. */
  running: 0x1c,
  /** En el juego en marcha: el puntero a los datos de la partida (es de clase `gameDataClass`) y al equipo. */
  gameData: 0x00,
  party: 0x14,
  /** El equipo: seis punteros a Pokémon y cuántos hay. */
  partyCount: 0x18,
  partySize: 6,
  /** En el juego en marcha, el puntero a la zona cargada; en ella, su mapa y el puntero a su archivo (`map-file.ts`), ya descomprimido. */
  zone: { at: 0x28, map: 0x0c, file: 0x94c0 },
  /** Un Pokémon (de clase `pokemonClass`): los punteros a sus datos y a los de combate, que van aparte. Juntos son un PK6. */
  pokemon: { data: 0x04, battle: 0x08, dataSize: 232, battleSize: 28 },
  /** La pieza del programa (CRO) que lleva el mapa. No está en los combates ni en las pantallas que lo tapan. */
  fieldModule: 'DllField',
  /** DllBattle, equipos en orden de campo y por hueco original (ADR 0024). */
  battle: {
    module: 'DllBattle',
    context: 0x472c,
    /** En el evento de un combate (`EVENT`, en `duo-battle/`): su preparación, el escenario, y el equipo salvaje del que se hace, que es suyo; este, a 0 con un entrenador y con el salvaje de un guion. */
    event: { setup: 0x2c, scene: 0x230, wilds: 0x258 },
    owner: 0x70,
    header: 0x18,
    setup: 8,
    field: 0x74,
    group: 0x1c,
    count: 0x18,
    slots: 0xf4,
    perSide: 0x30,
    trainer: 0x70,
    name: 0x28,
    string: 4,
    nameLength: 32,
    active: [1, 2, 3, 3, 5],
    horde: 4,
    mon: {
      size: 0x154,
      species: 0x0c,
      maxHp: 0x0e,
      hp: 0x10,
      item: 0x12,
      level: 0x18,
      stats: 0xf6,
      moves: 0x116,
      stride: 0x0e,
      ability: 0x14e,
      form: 0x153,
    },
  },
  /** Las que solo están antes de entrar en la partida. */
  titleModules: ['DllTitle', 'DllStartMenu'],
  /** En los datos de la pieza del mapa, la copia de cómo está el jugador, que el juego rehace en cada fotograma. */
  player: {
    at: 0x7e4,
    size: 0x44,
    /** El puntero a quien mueve al jugador; en él, el puntero a su personaje (de clase `characterClass`). */
    controller: 0x14,
    character: 0x0c,
    map: 0x18,
    /** X, altura y Z, en coma flotante. */
    position: 0x38,
    /** El puntero a quien lleva los eventos (hablar, el menú, una puerta), que empieza por el que hay en marcha (0 si el jugador puede moverse); en `next`, el que va después. */
    event: 0x0c,
    facing: 0x1c,
  },
  /**
   * Un evento: su tabla de funciones (dos para borrarlo, si puede empezar, al empezar, en cada fotograma y al acabar), quién lo
   * abrió, si ha empezado y la memoria que suelta al acabar. `next` es del gestor. El juego los lleva en `0x117BB8` (#449).
   */
  event: { next: 0x08, size: 0x28, parent: 0x04 },
  /**
   * Los guiones, en lo que señala `gamePointer`: el puntero a quien los lleva; en él, el que hay en marcha, y en ese, sus datos: si es
   * del mapa o de los comunes, y su número.
   */
  scripts: { at: 0x54, running: 0x34, data: 0x90, kind: 0x24, number: 0x28, ofMap: 1, common: 2 },
  /** Los botones que se están pulsando, donde los deja la consola; el bit 0 es la A. */
  pad: { at: 0x1000_001c, a: 1 },
  /** En quien mueve al jugador: el gestor de personajes, una marca que lleva mientras corre y cómo va (`FORMS`). */
  controller: { manager: 0x08, flags: 0x20, running: 0x20, form: 0x24 },
  /**
   * Los personajes del mapa. En el gestor: la cámara, los huecos y cuántos hay. Fuente: RE-DEX (MIT),
   * `docs/re/x-field-move-models.md`, y lo que se vio en el juego (#449).
   */
  map: {
    camera: 0x18,
    /** En la cámara, la matriz con la que se dibuja. */
    matrix: 0xb94,
    slots: 0x1490,
    slotCount: 0x1494,
    character: {
      size: 0xaa8,
      status: 0x04,
      /** Está en uso; ya montado, se puede mover; no choca con nadie. */
      used: 1,
      ready: 2,
      noCollision: 0x100,
      /** Va por un raíl, como el jugador en las calles de Luminalia: `transform` no está en coordenadas del mapa. */
      onRails: 0x400_0000,
      /**
       * Sigue ahí al pasar andando de una zona a otra. A los demás el juego los quita y descarga su modelo en el fotograma
       * siguiente, cuando aún lo está dibujando: con uno cargado como los nuestros, se cuelga.
       */
      stays: 0x40,
      more: 0x08,
      /** No se guarda en la partida. */
      unsaved: 0x10_0000,
      /** Su número y, en la misma palabra, su zona. */
      id: 0x0c,
      model: 0x10,
      /** Cómo se mueve, y lo lejos que ve al jugador: con 0, nunca. */
      movement: 0x14,
      sight: 0x4e,
      /** La casilla en la que el juego cree que está: X y Z, las dos `float`. */
      tileX: 0xc0,
      tileZ: 0xc8,
      /** Cómo está puesto, y dentro, dónde: X, altura y Z. */
      transform: 0xe8,
      transformSize: 0x2c,
      position: 0x04,
      /** Hacia dónde apunta el suelo que pisa: así de inclinada se dibuja su sombra. */
      up: 0x20,
      /** Por un raíl, hacia dónde queda en el mapa su «abajo»: X y Z. */
      railX: 0x14,
      railZ: 0x1c,
      /** Lo que está haciendo, hacia dónde mira, y si ya ha acabado (2). */
      action: 0x8fc,
      facing: 0x8fe,
      actionState: 0x900,
      /** Su modelo, ya montado para dibujarlo; 0 si no lo tiene. Que esté fuera de la pantalla va en otro sitio. */
      drawing: 0x97c,
      /** El conjunto que lleva, si su modelo es de los que se visten: la ficha (`dress.outfit`) y, detrás, el cuerpo. */
      worn: 0x998,
      finished: 2,
    },
    /** Sin moverse del sitio: de pie, andar (dura 16 fotogramas) y correr (8). La 0 para la animación donde esté, a medio paso. */
    actions: { stand: 1, walk: 26, run: 27 },
    /** El modelo que lleva el jugador. */
    looks: { 2: 'boy', 1: 'girl' } as Partial<Record<number, 'boy' | 'girl'>>,
    /** Con qué modelo se ve a un amigo sin vestir: Calem y Serena como rivales, sin gorro. */
    models: { boy: 147, girl: 148 },
    /** Y vestido: los del jugador, que se montan por piezas con el conjunto que se diga (`wardrobe.ts`). */
    dressed: { boy: 2, girl: 1 },
    /** El primer montón de memoria del juego, los tres de los que salen los modelos y lo que tiene que quedar libre para uno más. */
    heaps: { root: 0x1400_0038, needs: { 0x14b: 0x34000, 0x14c: 0x24000, 0x5d: 0x50000 } as Record<number, number> },
    /** Huecos que se le dejan siempre al juego: al entrar en una zona crea a los suyos, y sin sitio se para. */
    spare: 6,
  },
  /**
   * La ropa en el mapa (#581). Fuente: RE-DEX (MIT), `docs/re/x-field-move-models.md`, y lo que se midió en el juego.
   * `system`, en el gestor de personajes: el puntero a quien lleva los modelos. En él, los dos montones para cargar ropa y los huecos.
   */
  dress: {
    system: 0x14b0,
    heaps: { general: 0x04, graphics: 0x0c },
    /** Un hueco: lo que se le ha pedido, cómo está y su conjunto. */
    slots: { at: 0x1df8, count: 20, size: 16, outfit: 4, ask: { load: 1, drop: 4 }, state: { free: 0, loaded: 3, dropping: 5 } },
    /**
     * Un conjunto: 12 bytes con la forma del cuerpo (1, chico), de quién son las piezas (1, del jugador; 0, de los demás) y el
     * puntero al cuerpo, que son 0x40 bytes con la piel y el número de cada prenda.
     */
    outfit: { size: 12, shape: 1, mark: 3, body: 8, bodySize: 0x40 },
    /**
     * Quien carga las piezas: el puntero a su lista y, en ella, las cargas. En cada una, `fresh` es 1 recién pedida, y `state`
     * es 1 mientras carga y 2 (`loaded`) cuando está. `place` es el hueco del jugador en el que va, o -1.
     */
    loader: { list: 0x3c, first: 4, count: 20, load: { size: 0x20, fresh: 0, state: 1, loaded: 2, place: 0x10, outfit: 0x14 } },
    /** El montón general: dónde empieza desde el que da el sistema, y su número. El de los gráficos sí cuelga de `heaps.root`. */
    general: { from: 0x38, id: 0x5a },
    graphics: 0x5d,
  },
  /**
   * La historia compartida (ADR 0030). `blocks`: los bloques de la partida donde está, con su número y su sitio en el archivo
   * (`at`) y en los datos de la partida (`memory`). Lo demás se cuenta desde el principio de su bloque.
   */
  story: {
    id: 'xy' as string,
    blocks: {
      bag: { id: 1, at: 0x400, size: 0xb88, memory: 0x2d8 },
      misc: { id: 11, at: 0x4200, size: 0x140, memory: 0x3418 },
      trainer: { id: 17, at: 0x14000, size: 0x170, memory: 0x129b0 },
      events: { id: 19, at: 0x14a00, size: 0x504, memory: 0x1314c },
    },
    /** En `trainer`: el ID con su parte secreta, si es chica (1) y el nombre. */
    profile: { trainerId: 0, gender: 0x05, name: 0x48, nameChars: 12 },
    /** En `trainer`: la ropa, el peinado, el color del pelo y la piel, en cuatro palabras de campos de bits. */
    outfit: { at: 0x30, size: 16 },
    /** En `misc`: un bit por medalla. */
    badges: 0x0c,
    /** En `misc`: el dinero, de 32 bits. */
    money: 0x08,
    /** En `events`: primero las variables, de 16 bits, y detrás las marcas (cuántas se usan, en `mapItems.flags`). */
    vars: { first: 16384 },
    flags: 0x2f0,
    /** La marca de vencido de cada entrenador es esta más su número. */
    trainerFlag: 1740,
    /** En `bag`: los bolsillos. Cada hueco, el objeto y cuántos, de 16 bits. */
    pockets: {
      items: { at: 0, slots: 400 },
      key: { at: 0x640, slots: 96 },
      machines: { at: 0x7c0, slots: 106 },
      medicine: { at: 0x968, slots: 64 },
      berries: { at: 0xa68, slots: 72 },
    },
  },
  /** En los datos de la partida, los pasos que le quedan al Repelente. */
  repel: 0x15fae,
  /** Aquí lo que apaga los encuentros al andar va en la tabla de cada mapa (`wild/table.ts`). */
  grace: null,
  /** En los datos de la partida, el idioma en que se juega: el que se eligió al empezarla. */
  language: 0x129dd,
  /** Pokédex en vivo. Tras lo capturado van cuatro mapas de vistos (sexo y variocolor). */
  dex: { at: 0x13654, magic: 0x2f120f17, size: 0x6a0, caught: 8, stride: 0x60, foreign: 0x64c, lastForeign: 649 },
  /** Lo que mide una casilla. */
  tile: 18,
} as const;

/**
 * Las calles de Luminalia, donde el jugador va sobre raíles, y un edificio de cada una: dónde se aparece, a dos pasos de la
 * puerta que da a esa misma calle. Así nadie llega a una parte de la ciudad que la historia aún tiene cerrada.
 */
export const streets: Partial<Record<number, { map: number; x: number; z: number }>> = {
  63: { map: 88, x: 135, z: 207 },
  64: { map: 91, x: 171, z: 261 },
  65: { map: 114, x: 171, z: 261 },
  66: { map: 109, x: 153, z: 513 },
  67: { map: 122, x: 153, z: 207 },
  68: { map: 117, x: 117, z: 207 },
};

/** El archivo de la partida: bloques sueltos y, al final, una tabla con el tamaño, el número y la suma de cada uno. */
export const saveFile = {
  size: 0x65600,
  /** «FEEB», delante de la tabla. */
  magic: 0x42454546,
  table: 0x65410,
  entrySize: 8,
  /** Dónde está el jugador, dos veces: el mapa, hacia qué lado mira y su sitio. */
  place: {
    id: 4,
    at: 0x1400,
    size: 0x150,
    copies: [
      { map: 0x02, facing: 0x06, spot: 0x0c },
      { map: 0xf4, facing: 0xf6, spot: 0x100 },
    ],
    floor: 3,
    movement: 0x143,
  },
  /** Los personajes que había en el mapa. */
  characters: { id: 10, at: 0x2000, size: 0x2100 },
} as const;

/** Los archivos de la ROM, y lo que se usa de cada uno. Iguales en X y en Y. */
export const archives = {
  personal: 'a/2/1/8',
  learnsets: 'a/2/1/4',
  /** `packed`: todos en un solo archivo, y no uno en cada uno. */
  moves: { archive: 'a/2/1/2', packed: false },
  descriptions: 15,
  evolutions: 'a/2/1/5',
  /** Los entrenadores: su ficha y su equipo. `wide`: la ficha lleva el tipo y la clase en dos bytes. */
  trainers: { data: 'a/0/3/8', teams: 'a/0/4/0', count: 785, wide: false },
  /** Los textos, un paquete por idioma: el que toca lo dice el número de idioma de la partida. El japonés, en sílabas y no en kanji. */
  messages: { 1: 'a/0/7/2', 2: 'a/0/7/4', 3: 'a/0/7/5', 4: 'a/0/7/6', 5: 'a/0/7/7', 7: 'a/0/7/8', 8: 'a/0/7/9' } as Partial<Record<number, string>>,
  /** Cada lista: su archivo en el paquete y cuántos textos tiene. */
  texts: { move: { file: 13, count: 618 }, ability: { file: 34, count: 189 }, item: { file: 96, count: 718 }, place: { file: 72, count: 170 } },
  /** Los datos de cada mapa; `table`, el archivo que junta los de todos, de `size` bytes cada uno, con el número de su sitio en `place`, el de su trozo de mundo en `matrix` y, en `sky`, si está al aire libre. */
  maps: { archive: 'a/0/1/2', table: 360, count: 360, size: 56, place: 0x1c, placeMask: 0x1ff, matrix: 0x02, sky: 0x20, skyFlag: 0x2000 },
  /** Los iconos, y el del huevo. Cuál es el de cada Pokémon lo dice el código del juego (`0x0053EA98`): está copiado en `icons.json`. */
  icons: { archive: 'a/0/9/3', egg: 944 },
} as const;

/** Las listas de los que están al acecho (arbustos, sombras y techos): cada una, siete huecos con especie, nivel y tanto por ciento. */
export const ambushes = { file: 'DllField.cro', at: 0xf40d0, count: 62, size: 60, holes: 7 } as const;

/**
 * Los cubos de basura, por mapa: la Aldea Pokémon y el Hotel Desolación. Se rellenan cada día, y los que llevan `weekday`
 * (0, domingo), solo ese. `rate`: cuántas veces traen un Pokémon y no un objeto. Están copiados del código (`0x003B4C14`), que
 * en la ROM va comprimido; `n3ds` los compara con las listas que hay en la memoria (`GameVersion.trashLists`).
 */
export const trashCans: {
  rate: number;
  maps: Partial<Record<number, readonly { list: number; weekday?: number; mons: readonly { species: number; min: number; max: number; chance: number }[] }[]>>;
} = {
  rate: 40,
  maps: {
    318: [
      { list: 0, mons: [{ species: 569, min: 46, max: 50, chance: 100 }] },
      { list: 1, weekday: 4, mons: [{ species: 354, min: 46, max: 50, chance: 100 }] },
    ],
    349: [
      {
        list: 2,
        mons: [
          { species: 568, min: 35, max: 35, chance: 90 },
          { species: 569, min: 36, max: 38, chance: 10 },
        ],
      },
      { list: 3, weekday: 2, mons: [{ species: 479, min: 38, max: 38, chance: 100 }] },
    ],
  },
};

/** De dónde sale cada objeto del mapa, y cómo se sabe si ya se tiene. */
export const mapItems = {
  /**
   * Los guiones comunes que dan los del suelo y los ocultos. Qué dan va en sus datos, desde `firstCell`: el objeto, cuántos y su número.
   * `hidden`, null si el objeto va en la ficha del oculto. `stones`: el archivo y el número del que da las megapiedras que brillan.
   */
  common: {
    archive: 'a/0/3/1' as string,
    ground: 17,
    hidden: 26 as number | null,
    firstCell: 9,
    groundScripts: 7000,
    stones: null as { file: number; script: number } | null,
  },
  /** Dónde está cada oculto: una lista del programa (`GameVersion.hiddenItems`). Su `flag`, que cuenta desde `flags.hidden`, es su puesto más uno. */
  hidden: { count: 151, size: 14, fields: { item: null as number | null, flag: 2, x: 4, y: 8, map: 10 } },
  /** El brillo de una megapiedra: no la da nadie, se coge del suelo. */
  megaStoneModel: 0x2042,
  /** Las marcas de la partida, de un bit, en los datos de la partida. Las primeras son de un momento, y las de `daily` se borran cada día. */
  flags: { count: 0xd00, temporary: 100, daily: { from: 2960, to: 3120 }, hidden: 1100 },
} as const;
