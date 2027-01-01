// Capacidades de la familia Pokémon (ADR 0009). Cambiar algo aquí es cambiar un contrato: necesita ADR y revisión.
import { defineKey, type Unavailable } from '@ss-link/core';
import type { Generation } from './generation';
import type { PartyMon } from './mon';

export interface PartyReader {
  /** `engine`: leído con los datos de la versión; `scan`: encontrado buscando en la memoria. */
  read(): { mons: PartyMon[]; source: 'engine' | 'scan' } | Unavailable;
}

export interface PositionReader {
  /**
   * `world` agrupa los mapas que comparten numeración (ADR 0006, 0015): dos jugadores solo se ven en el mapa si
   * están en el mismo mundo. Es dato del motor o de la versión, nunca de una funcionalidad.
   */
  read(): { world: string; mapId: number; x: number; y: number } | Unavailable;
}

/** Un bando del combate (ADR 0024): un entrenador con su equipo, o los salvajes. */
export interface BattleSide {
  /** El nombre del entrenador; null en un salvaje o si no se ha podido leer. */
  trainer: string | null;
  /** Su equipo entero, en el orden del juego. */
  mons: PartyMon[];
  /** Qué huecos de `mons` están ahora en el campo (uno, dos en un doble de un solo entrenador, o tres en un triple o un rotatorio, donde el primero es el que lucha, o hasta cinco salvajes en una horda); vacío si no se sabe. */
  active: number[];
}

export interface BattleReader {
  /**
   * El combate en marcha: si es contra salvajes o contra entrenadores, y cada bando rival (uno en los combates
   * individuales y en los dobles de un entrenador; dos con dos entrenadores o con unos salvajes en pareja). Sin combate,
   * no disponible con motivo. `engine`: leído con los datos de la versión; `scan`: estructura encontrada buscando. Dónde
   * está el combate depende de cada juego: no hay respaldo genérico de familia.
   *
   * `player`: tu bando, si el motor lo sabe leer. Es el equipo con el que lucha el combate, en su orden: en algunos juegos
   * (Gen 4) es una copia que solo se vuelca a `PARTY` al acabar, así que durante el combate los PS y el nivel de verdad
   * son los de aquí. `active`, solo tus huecos en el campo (no los de un compañero que luche a tu lado).
   */
  read(): { kind: 'wild' | 'trainer'; foes: BattleSide[]; player?: BattleSide; source: 'engine' | 'scan' } | Unavailable;
}

export type Facing = 'up' | 'down' | 'left' | 'right';
export type ActorLook = 'boy' | 'girl';
/**
 * `surf`: en el agua, con Surf. `skate`: en patines. `ride`: montado en un Pokémon que anda. A una app que no conoce uno,
 * le dice «no me dibujes» (ADR 0029).
 */
export type ActorPace = 'walk' | 'run' | 'bike' | 'surf' | 'skate' | 'ride';

/** Un jugador tal como se ve en el mapa del juego (ADR 0028). */
export interface Actor {
  /** Como en `PositionReader`. */
  world: string;
  mapId: number;
  x: number;
  y: number;
  /** Está en el mapa grande de exteriores, donde las coordenadas siguen de una zona a la de al lado. */
  outdoors: boolean;
  /** En un juego con varios mapas grandes de exteriores, en cuál: entre dos distintos, las coordenadas no siguen. */
  area?: number;
  facing: Facing;
  look: ActorLook;
  pace: ActorPace;
  /**
   * La ropa que lleva, en los juegos en que se elige: 16 bytes en hexadecimal, como los guarda el juego (ADR 0029). La
   * escribe otro jugador: el motor que la dibuja comprueba lo que dice, y quien no la entiende usa `look`.
   */
  outfit?: string;
  /** El Pokémon que le sigue, solo mientras el juego lo enseña (ADR 0049). Un motor que no sabe dibujarlo lo ignora. */
  follower?: Follower;
  /**
   * El sitio exacto, solo si la casilla no lo dice todo: en un mapa por el que no se anda por casillas, o a otra altura que
   * 0 (ADR 0029). Quien no lo entiende usa la casilla.
   */
  exact?: ExactPlace;
}

/** En dieciseisavos de casilla: el centro de la casilla n es `n * 16 + 8`. */
export interface ExactPlace {
  x: number;
  y: number;
  height: number;
}

/** El Pokémon que sigue a un jugador, tal como se ve (ADR 0049). */
export interface Follower {
  /** Número nacional. */
  species: number;
  form: number;
  female: boolean;
  shiny: boolean;
  /** Casilla, en el mismo mapa que su jugador. */
  x: number;
  y: number;
  facing: Facing;
}

/** El mapa del juego por dentro: tu personaje y los de tus amigos (ADR 0028). */
export interface Overworld {
  /**
   * Tu personaje. `hidden`: está, pero los demás no deben dibujarlo (Vuelo, o el juego lo esconde). `away`: ahora no hay mapa (un combate,
   * el título). No disponible, con motivo: en esta versión del juego no se puede, o aún está arrancando.
   */
  self(): Actor | 'hidden' | 'away' | Unavailable;
  /**
   * Los amigos que deben verse, por el id de cada jugador: la lista completa cada vez. Se llama en cada `frame`, también
   * vacía. Quien la implementa los crea, los mueve y los quita cuando es seguro para el juego, y cuida de que ninguno
   * acabe en la partida guardada. Devuelve los ids de los que se ven ahora mismo.
   */
  show(friends: ReadonlyMap<string, Actor>): string[];
}

/** Un punto de una de las pantallas de la consola (el índice de su `ScreenArea`), en sus píxeles. Puede caer fuera. */
export interface ScreenSpot {
  screen: number;
  x: number;
  y: number;
}

/** Dónde sale cada personaje en la pantalla, para dibujar encima del juego (ADR 0048). */
export interface OnScreen {
  /**
   * Encima de la cabeza de cada personaje de tu mapa: tú (`self`) y los amigos que se pasaron a `Overworld.show` y se ven
   * ahora (`friends`, por id de jugador). Un punto fuera de la pantalla dice hacia dónde está. Sin mapa en marcha, nadie.
   */
  where(): { self: ScreenSpot | null; friends: ReadonlyMap<string, ScreenSpot> };
}

/** De quién es una partida: la reconoce en otra sala, otro día o tras cargar un estado (ADR 0030). */
export interface StoryRun {
  /** La historia de la partida: dos partidas solo comparten jefes si es la misma (`hgss`, la de HeartGold y SoulSilver). */
  story: string;
  /** El nombre del entrenador, ya como texto. */
  name: string;
  /** El ID del entrenador con su parte secreta (32 bits sin signo). El que enseña el juego es la mitad baja. */
  trainerId: number;
}

/** Un jefe de la historia: su clave, igual en todas las versiones del juego, y su nombre para la interfaz. */
export interface StoryBoss {
  key: string;
  name: string;
}

/** Lo que una partida acaba de recibir por un jefe, para contarlo: `['la Medalla Céfiro', 'la MT51']`. */
export interface StoryGift {
  boss: StoryBoss;
  got: string[];
}

/**
 * Un jefe recibido cuya escena espera a que el jugador entre en un sitio y vuelva a salir: hasta entonces, la historia no
 * sigue. `place`, para decírselo: «el gimnasio de Ciudad Canal».
 */
export interface StoryPending {
  boss: StoryBoss;
  place: string;
}

/** Los jefes y los entrenadores corrientes vencidos, como en `Story.beaten` y `Story.trainers`. */
export interface StoryProgress {
  beaten: StoryBoss[];
  trainers: number[];
}

/** La historia de una partida: qué jefes ha vencido, y alcanzar a otra que va por delante (ADR 0030). */
export interface Story {
  /** De quién es la partida cargada. No disponible sin partida empezada, o con una versión que no se reconoce. */
  run(): StoryRun | Unavailable;
  /** Los jefes vencidos en esta partida, en el orden de la historia. */
  beaten(): StoryBoss[] | Unavailable;
  /**
   * Los entrenadores corrientes (los que están por las rutas y los gimnasios) que ha vencido esta partida, por el número
   * que les da su juego, en orden. No disponible en los mismos casos que `beaten` (ADR 0033).
   */
  trainers(): number[] | Unavailable;
  /**
   * Lo mismo, pero en lo último que se ha guardado dentro del juego: es lo que quedará si se sale ahora (ADR 0043). Todo
   * vacío si lo guardado es de otra partida o no hay nada. No disponible si no se sabe.
   */
  saved(): StoryProgress | Unavailable;
  /**
   * Lo recibido que espera a que el jugador vaya a un sitio, en el orden de la historia. Opcional: un motor en cuyos juegos
   * nada espera no lo ofrece. No disponible en los mismos casos que `beaten`.
   */
  pending?(): StoryPending[] | Unavailable;
  /** El jefe con esa clave en esta historia, o null si no es de ella. */
  boss(key: string): StoryBoss | null;
  /**
   * Los jefes que esta partida debe tener vencidos: la lista completa cada vez, también vacía (sin pareja), y a menudo.
   * Quien la implementa da lo que falte solo cuando es seguro para el juego, nunca quita nada y nunca da dos veces lo
   * mismo. Lo que no es de esta historia se ignora. Devuelve lo que ha dado en esta llamada.
   *
   * `trainers`: los entrenadores corrientes que esta partida debe tener vencidos, con las mismas reglas. Dejan de retarla,
   * sin nada que contar: no salen en lo que devuelve.
   */
  catchUp(keys: readonly string[], trainers?: readonly number[]): StoryGift[];
}

/** La entrada al combate y su música, números del juego de quien lo ha encontrado. */
export interface DuoIntro {
  transition: number;
  music: number;
}

/** Dos salvajes que esperan a la pareja (ADR 0050), con la entrada y la música. Todo son números del juego de quien los ha encontrado. */
export interface DuoWild extends DuoIntro {
  /** Las especies: la del que ha salido y la del segundo. */
  species: number[];
}

/** Un combate de la historia que espera a que se decida si es a solas o en pareja (ADR 0038). */
export interface DuoChallenge {
  /** Los entrenadores, por el número que les da su juego: uno, o dos que retan juntos. Ninguno si son salvajes. */
  trainers: number[];
  /** Sus nombres, para la interfaz. */
  names: string[];
  /** El escenario del combate, del juego del retado: el fondo y, en el byte de arriba, el suelo. */
  scene?: number;
  /** Si son dos salvajes en vez de entrenadores (ADR 0050). */
  wild?: DuoWild;
  /**
   * Con entrenadores: la entrada y la música que el juego del retado eligió para ellos (la de un líder, por ejemplo). El
   * compañero las usa tal cual: su combate es por conexión y el juego le daría otras. Una app anterior no las manda.
   */
  intro?: DuoIntro;
  /**
   * Un contrario que reta a cada uno en su propio juego, como un miembro de la Liga (ADR 0057): si los dos de la pareja esperan
   * ante el mismo `seat`, un solo combate cuenta en las dos partidas. Es una clave del motor; quien la usa solo la compara.
   */
  seat?: string;
  /** Con `seat`: si esta partida ya lo ha superado antes (ha ganado la Liga). Decide el juego de quien no. */
  cleared?: boolean;
}

/** Un paquete entre los dos juegos de un combate en pareja. Solo el juego sabe qué dice. */
export interface DuoPacket {
  /** De quién es: 0, el retado; 1, el compañero. */
  from: number;
  type: number;
  data: Uint8Array;
}

/**
 * En qué está el combate en pareja de este juego:
 * - `idle`: en nada.
 * - `busy`: en otro combate que no es en pareja (un salvaje, un entrenador a solas…): no se le puede preguntar.
 * - `challenged`: un entrenador te ha retado y espera.
 * - `joining`: el compañero, esperando a que su mapa quede libre para entrar.
 * - `fighting`: en el combate, desde que se prepara hasta que los dos están de vuelta en el mapa.
 */
export type DuoPhase = 'idle' | 'busy' | 'challenged' | 'joining' | 'fighting';

/** Cómo ha acabado un combate en pareja. `void`: no ha contado, y la partida sigue como estaba. */
export interface DuoOutcome {
  result: 'won' | 'lost' | 'void';
  trainers: number[];
  names: string[];
  /** El dinero que ha ganado esta partida. */
  prize: number;
  /** Los de esta partida que han subido de nivel, y a cuál. */
  levels: { name: string; level: number }[];
  /**
   * Lo que ha ganado cada Pokémon de esta partida que ha ganado experiencia, y a qué nivel ha subido si ha subido. Sin él
   * (otro motor), no se cuenta.
   */
  exp?: { name: string; exp: number; level?: number }[];
  /** Con unos salvajes (ADR 0050): los nombres de lo que ha capturado esta partida. */
  caught?: string[];
}

/** Un Pokémon que, al subir de nivel, quiere aprender un movimiento y ya tiene cuatro. */
export interface DuoMove {
  pid: number;
  name: string;
  move: number;
  /** Los cuatro que sabe, en el orden del juego. */
  knows: number[];
}

/** Ajustes compartidos de la pareja. Cada desfase es de −50 a +50, o null para dejar los niveles del juego. */
export interface DuoSettings {
  difficulty: 'Normal' | 'Hard' | 'Harder';
  bosses: number | null;
  trainers: number | null;
}

/**
 * Los combates de la historia en pareja (ADR 0038): uno es retado por un entrenador, y el otro se une desde donde esté.
 * Quien la usa decide con quién y lleva los paquetes; quien la implementa, cuándo y cómo, sin saber de salas.
 */
export interface DuoBattle {
  /** Si en este juego y en esta partida se puede, o por qué no. Los motivos duran: estar en otro combate va en `phase`. */
  available(): true | Unavailable;
  /**
   * Si hay alguien a quien preguntar. Solo entonces se hace esperar a los combates de la historia. `wild`: además, la pareja
   * está cerca y puede unirse ya a un salvaje (ADR 0050); solo entonces se hace esperar a los encuentros con salvajes.
   */
  expect(partner: boolean, wild?: boolean): void;
  /**
   * Si este juego puede unirse ya a dos salvajes de la pareja: el mapa libre, Pokémon que pueden luchar y nada que lo impida
   * (un Repelente). Un juego sin salvajes en pareja no la tiene (ADR 0009).
   */
  wildReady?(): boolean;
  /** Anular, sin combate, los salvajes que esperan: la pareja ha encontrado los suyos a la vez y entra en los de ella. */
  drop?(): void;
  phase(): DuoPhase;
  /** El combate que espera, o null. */
  challenge(): DuoChallenge | null;
  /** Que el combate que espera siga a solas. */
  fightAlone(): void;
  /** Que el combate que espera sea en pareja. */
  fightTogether(settings?: DuoSettings, partnerLevel?: number): void;
  /** Solo en motores con ajustes de dificultad. Máximo de los que han entrado al combate. */
  fighterLevel?(): number | undefined;
  /**
   * Solo en motores con ajustes de dificultad (ADR 0047). Los ajustes de los combates de entrenador que acaben a solas, o
   * null para dejarlos como en el juego. Se llama en cada fotograma. Si cambian algo, se retienen también sin pareja, y
   * `fightAlone` los aplica con el nivel más alto del equipo. Quien la llame tiene que soltar cada combate retenido
   * (`fightAlone` o `fightTogether`) aunque no haya pareja: si no, el juego se queda esperando. Mientras se aplican,
   * `phase()` dice `fighting`.
   */
  soloSettings?(settings: DuoSettings | null): void;
  /**
   * Que el combate que espera sea en pareja, pero lo decida el juego de la pareja, que espera ante el mismo `seat` (ADR 0057):
   * este juego es el compañero, y su combate cuenta en su partida como si lo hubiera ganado a solas. `lead` es el combate de la
   * pareja. Un motor que no sabe hacerlo no la tiene (ADR 0009), y cada uno pelea el suyo.
   */
  fightBeside?(lead: DuoChallenge): void;
  /**
   * Los `seat` que esta partida aún tiene por delante sin salir de donde está, en orden (ADR 0057): en HG/SS, los miembros de
   * la Liga que le quedan en este intento, o ninguno fuera de ella. Si a la pareja la reta uno de ellos, espera sin límite a
   * que este llegue. Solo lo tiene un motor con `fightBeside`; sin ella (ADR 0009), la pareja espera lo de siempre.
   */
  ahead?(): string[];
  /** Unirse al combate de otro, en cuanto el mapa esté libre. */
  join(challenge: DuoChallenge): void;
  /** Dejar de esperar para unirse. Con el combate ya empezado no hace nada: para eso está `partnerGone`. */
  cancel(): void;
  /** El otro no va a volver. */
  partnerGone(): void;
  /** El combate sigue sin el otro: el juego lo ha dado por ido (algo de lo suyo no cuadraba). Hay que dejar de pasarle nada. */
  alone(): boolean;
  /**
   * En cada fotograma: entrega los paquetes recibidos, de los dos y en el mismo orden para los dos, y devuelve los que
   * este juego quiere mandar. También hace avanzar todo lo demás.
   */
  exchange(received: readonly DuoPacket[]): DuoPacket[];
  /** El combate que acaba de terminar, una sola vez. */
  outcome(): DuoOutcome | null;
  /** Los movimientos que esperan a que el jugador diga cuál olvidar. */
  moves(): readonly DuoMove[];
  /** Su respuesta: el que olvida, por su sitio (0 a 3), o null para no aprenderlo. */
  learn(pid: number, move: number, instead: number | null): void;
}

/** La experiencia para los Pokémon del equipo que no combaten (ADR 0044). */
export interface ExpShare {
  /**
   * Qué parte de lo que gana cada uno de los que combaten ganan los demás del equipo: de 0 (apagado, el juego tal cual) a
   * 100. Se llama en cada `frame`, también apagado, y cuenta desde el siguiente rival debilitado. Quien la implementa
   * decide cuándo y cómo tocar el juego. Devuelve si en este juego se puede, o por qué no.
   */
  share(percent: number): true | Unavailable;
}

/** Que los textos del juego salgan enteros, sin escribirse letra a letra (ADR 0068). */
export interface InstantText {
  /**
   * Se llama en cada fotograma con lo elegido, también apagado: un estado guardado puede traer el juego cambiado. Los
   * mensajes siguen esperando al botón y conservan sus pausas y sonidos. Devuelve si en este juego se puede, o por qué no.
   */
  apply(on: boolean): true | Unavailable;
}

/** Quien espera a que se le conteste si se vuelve a combatir contra él. */
export interface RematchAsk {
  /** Su número en el juego. */
  trainer: number;
  /** Es un líder de gimnasio. */
  leader: boolean;
}

/** Volver a combatir contra un entrenador ya vencido al hablarle (ADR 0071). */
export interface Rematch {
  /**
   * Se llama en cada fotograma con lo elegido, también apagado. Encendido, un vencido al que se habla espera después de su
   * frase, y aquí se dice quién es; null si no espera nadie. Si se deja de llamar, o se apaga, el juego sigue solo.
   */
  update(on: boolean): RematchAsk | null | Unavailable;
  /** Contesta a quien espera: combatir, o que el juego siga como siempre. Sin nadie esperando no hace nada. */
  answer(yes: boolean): void;
}

/** Cómo se ve un Pokémon (ADR 0035): lo que decide su sprite. */
export interface MonLook {
  species: number;
  form: number;
  egg: boolean;
  /** Solo si es hembra y su especie tiene un icono distinto para ellas (`lookOf`). */
  female?: true;
}

/** Una imagen RGBA por filas, transparente donde no hay Pokémon. */
export interface Sprite {
  width: number;
  height: number;
  rgba: Uint8Array;
}

/** Los sprites del propio juego, sacados de la ROM de quien los ve (ADR 0035). */
export interface SpriteReader {
  /** El icono del menú de equipo, quieto. Null si no se puede sacar. */
  icon(look: MonLook): Promise<Sprite | null>;
}

export const PARTY = defineKey<PartyReader>('pokemon.party');
export const POSITION = defineKey<PositionReader>('pokemon.position');
export const BATTLE = defineKey<BattleReader>('pokemon.battle');
/** La ofrece cada motor que sepa hacerlo en la versión cargada: no hay respaldo genérico de familia. */
export const OVERWORLD = defineKey<Overworld>('pokemon.overworld');
/** La ofrece cada motor que sepa dónde dibuja a cada personaje: no hay respaldo genérico de familia. */
export const ON_SCREEN = defineKey<OnScreen>('pokemon.on-screen');
/** La ofrece cada motor que sepa leer y escribir la historia de su juego: no hay respaldo genérico de familia. */
export const STORY = defineKey<Story>('pokemon.story');
/** La ofrece cada motor que sepa hacerlo con su juego: no hay respaldo genérico de familia. */
export const DUO_BATTLE = defineKey<DuoBattle>('pokemon.duo-battle');
/** La ofrece cada motor que sepa cambiar el reparto de su juego: no hay respaldo genérico de familia. */
export const EXP_SHARE = defineKey<ExpShare>('pokemon.exp-share');
/** La ofrece cada motor que sepa hacerlo con su juego: no hay respaldo genérico de familia. */
export const INSTANT_TEXT = defineKey<InstantText>('pokemon.instant-text');
export const REMATCH = defineKey<Rematch>('pokemon.rematch');
/** Sin respaldo de familia: cada motor sabe dónde están los sprites en su ROM. */
export const SPRITES = defineKey<SpriteReader>('pokemon.sprites');

export type NameKind = 'move' | 'ability' | 'item';

/** Los textos del propio juego, sacados de la ROM de quien los ve (ADR 0042). */
export interface GameText {
  /** De qué generación es la ROM (sin ella, la 4.ª): un mismo número de objeto puede no ser lo mismo en otra. */
  generation?: Generation;
  /**
   * Los nombres del juego, por número (el de la app: en la 3.ª, Bucle Aire es la habilidad 77 del juego, pero la 76), tal como los
   * escribe la ROM (ADR 0042). Null si no se pueden leer. Puede tardar en
   * contestar: si la ROM trae varios idiomas, hasta que el juego carga la partida, que es la que dice cuál.
   */
  names(kind: NameKind): Promise<readonly string[] | null>;
  /**
   * El nombre del sitio (ciudad, ruta o edificio) de ese mapa, el de `POSITION`, tal como lo escribe la ROM, o null si no
   * se puede saber. Opcional: un motor que no sepa hacerlo no lo ofrece.
   */
  place?(mapId: number): Promise<string | null>;
}

/** Sin respaldo de familia: cada motor sabe dónde están los textos en su ROM. */
export const GAME_TEXT = defineKey<GameText>('pokemon.game-text');

/** El tipo de un movimiento. `unknown`: el «???» de Maldición, o uno que el motor no conozca. */
export type MoveType =
  | 'normal'
  | 'fighting'
  | 'flying'
  | 'poison'
  | 'ground'
  | 'rock'
  | 'bug'
  | 'ghost'
  | 'steel'
  | 'unknown'
  | 'fire'
  | 'water'
  | 'grass'
  | 'electric'
  | 'psychic'
  | 'ice'
  | 'dragon'
  | 'dark'
  | 'fairy';

/** Un movimiento que una especie aprende al llegar a un nivel, con sus datos (ADR 0066). Su nombre está en `GAME_TEXT`. */
export interface LearnedMove {
  id: number;
  level: number;
  type: MoveType;
  /** Hasta la 3.ª generación no es del movimiento, sino de su tipo: la pone el motor. */
  category: 'physical' | 'special' | 'status';
  /** Null si no hace daño o si no tiene una potencia fija. */
  power: number | null;
  /** En tanto por ciento; null si no la tiene en cuenta. */
  accuracy: number | null;
  /** Los de base, sin Más PP. */
  pp: number;
  /** Lo que cuenta el juego de él, en una línea, o null si no se puede leer. */
  description: string | null;
}

/** Lo que aprende cada especie por nivel (ADR 0066). */
export interface Learnsets {
  /**
   * Los de esa especie (número nacional) y esa forma, por nivel. Se leen al pedirlos. Una forma sin lista propia da la de
   * su especie. Null si no se pueden leer; nunca rechaza.
   */
  of(species: number, form: number): Promise<LearnedMove[] | null>;
}

/** Sin respaldo de familia: cada motor sabe dónde están las listas en su ROM. */
export const LEARNSETS = defineKey<Learnsets>('pokemon.learnsets');

/** El motor conoce el progreso y las reglas de experiencia de este juego. */
export interface LevelCapInfo {
  leader: string;
  level: number;
  limit: number | null;
}

export interface LevelCap {
  /** Cada fotograma, incluso apagado (null), por si se carga un estado. */
  apply(offset: number | null): LevelCapInfo | Unavailable;
}

export const LEVEL_CAP = defineKey<LevelCap>('pokemon.level-cap');

/**
 * Cuándo vale una tabla de salvajes (ADR 0060): la franja del día (HG/SS, Platino) o la estación (Blanco/Negro). Lista
 * que crece con cada juego.
 */
export type WildPeriod = 'morning' | 'day' | 'night' | 'spring' | 'summer' | 'autumn' | 'winter';

/**
 * Cómo se encuentra un grupo de salvajes (ADR 0060). Lista cerrada que crece con cada juego: quien la enseñe debe tener un
 * nombre genérico para un método que no conozca. Los de la segunda línea son de Blanco y Negro: la hierba oscura, donde pueden
 * salir de dos en dos, y los sitios que aparecen un momento (la hierba que se mueve, el polvo de las cuevas, la sombra de
 * los puentes y las ondas del agua, con Surf o con la caña). Los de la tercera, de X e Y: las flores de cada color, el terreno
 * difícil (hierba alta, pantano, arena o nieve), las hordas y, fuera de las tablas, los que están al acecho en un arbusto, en el
 * techo o en el cielo, y los de los cubos de basura. El último es de Esmeralda: lo que se pesca igual con cualquier caña.
 */
export type WildMethod =
  | 'grass'
  | 'surf'
  | 'rock-smash'
  | 'old-rod'
  | 'good-rod'
  | 'super-rod'
  | 'dark-grass'
  | 'tall-grass'
  | 'shaking-grass'
  | 'dust-cloud'
  | 'bridge-shadow'
  | 'rippling-surf'
  | 'rippling-rod'
  | 'yellow-flowers'
  | 'purple-flowers'
  | 'red-flowers'
  | 'rough-terrain'
  | 'horde'
  | 'bush'
  | 'ceiling'
  | 'sky-shadow'
  | 'trash-can'
  | 'dex-nav'
  | 'any-rod';

/** Un objeto que puede llevar un salvaje: su número en el juego y la probabilidad, en tanto por ciento. */
export interface WildItem {
  item: number;
  chance: number;
}

/** Una especie de un grupo, con todos sus huecos juntos. */
export interface WildMon {
  /** Número nacional. */
  species: number;
  min: number;
  max: number;
  /** Probabilidad, en tanto por ciento, de que salga en este grupo. En una horda salen varios a la vez: pueden sumar más de 100. */
  chance: number;
  /** Vacío si no lleva ninguno o aún no se sabe. */
  items: WildItem[];
}

/**
 * Algo del juego que cambia unos cuantos huecos de un método (ADR 0060): un enjambre, el Pokéradar o los Pokémon del día. O que
 * se sale de sus tablas: lo que solo está en unas pocas casillas (Feebas), un errante, lo que pedía un evento de Nintendo y lo de
 * una instalación de combate, como la Pirámide Batalla. O lo que hay que atraer con Dulce Aroma, porque andando no sale.
 * Crece con cada juego, como los métodos: hace falta un nombre genérico para lo que no se conozca.
 */
export type WildVariant = 'swarm' | 'poke-radar' | 'daily' | 'special-tiles' | 'roaming' | 'event' | 'battle-facility' | 'sweet-scent';

/**
 * Lo que solo se enseña si el jugador lo pide (ADR 0060), porque destripa o porque casi nadie lo busca: las casillas exactas, los
 * errantes, lo de eventos y lo de las instalaciones de combate. Crece con cada juego.
 */
export type WildExtra = 'tiles' | 'roaming' | 'event' | 'battle-facility';

export interface WildGroup {
  method: WildMethod;
  /**
   * Sin ella, lo que sale ahora mismo con ese método, también lo de una variante activa. Con ella, solo los Pokémon de
   * los huecos que cambia, con su probabilidad dentro del método.
   */
  variant?: WildVariant;
  /** Solo con `variant`, si se sabe: está pasando ahora en la partida. */
  active?: boolean;
  /**
   * Solo si no sale siempre con ese método: cuántas veces, en tanto por ciento. Una horda sale en lugar de otro grupo; un cubo
   * de basura, si no trae un Pokémon, trae un objeto.
   */
  rate?: number;
  /** Solo si únicamente sale un día de la semana: 0 es domingo, como en `Date`. Lo de los demás días va en su propio grupo. */
  weekday?: number;
  /** Solo si hay que pedirlo: el motor lo da siempre, y quien lo enseña lo calla si el jugador no lo ha elegido. */
  extra?: WildExtra;
  /** Las casillas donde sale, en las coordenadas de `POSITION`, si son unas pocas y se saben. Se callan como un `extra`: `tiles`. */
  tiles?: readonly { x: number; y: number }[];
  /** De más a menos probable. */
  mons: WildMon[];
}

export interface WildHere {
  /** Solo si los salvajes de este mapa cambian con ella; null si son siempre los mismos. */
  period: WildPeriod | null;
  /** Vacío: en este mapa no salen salvajes. */
  groups: WildGroup[];
}

/** Los de un grupo en cualquier momento, no solo ahora: con `period`, los de esa franja; sin él, los de todas. */
export type WildAreaGroup = Omit<WildGroup, 'active'> & { period?: WildPeriod };

/** Los salvajes de un mapa, el de `POSITION`. */
export interface WildArea {
  mapId: number;
  groups: WildAreaGroup[];
}

/** Los salvajes que pueden salir (ADR 0060). El nombre del sitio está en `GAME_TEXT.place`. */
export interface WildEncounters {
  /** Lo que tiene este juego de lo que hay que pedir: de ahí salen las opciones que se ofrecen. */
  extras?: readonly WildExtra[];
  /** Los del mapa donde está el jugador, ahora. No disponible sin mapa en marcha (un combate, el título). */
  here(): WildHere | Unavailable;
  /**
   * Los de todos los mapas donde sale alguno, estés donde estés, por número de mapa. Se lee una vez, al pedirlo. Null si no
   * se pueden leer; nunca rechaza. Opcional: un motor que no sepa hacerlo no lo ofrece.
   */
  all?(): Promise<WildArea[] | null>;
}

/** Sin respaldo de familia: cada motor sabe dónde están sus tablas de encuentros. */
export const WILD_ENCOUNTERS = defineKey<WildEncounters>('pokemon.wild-encounters');

/** La Pokédex de la partida (ADR 0061), con números nacionales. Se lee de la partida: cuenta lo intercambiado o liberado. */
export interface Pokedex {
  /** Las especies registradas como capturadas. */
  caught(): ReadonlySet<number> | Unavailable;
  /** Las especies registradas como vistas: incluye las capturadas. */
  seen(): ReadonlySet<number> | Unavailable;
}

/** Sin respaldo de familia: cada motor sabe dónde guarda su juego la Pokédex. */
export const POKEDEX = defineKey<Pokedex>('pokemon.pokedex');

/**
 * Por qué ahora no se puede curar el equipo (ADR 0063): en un combate, fuera del mapa libre (un diálogo, una puerta,
 * una escena; lo que el juego cuente como tal), en plena forma (nada que curar) o porque en esta versión no se sabe hacer.
 */
export type CareBlock = 'battle' | 'not-on-field' | 'healthy' | 'unsupported';

/**
 * Curar el equipo como en un Centro Pokémon (ADR 0063): todos los PS, sin estado y los PP al máximo. Lo hace el propio
 * juego, solo con el mapa en marcha y libre. Cambia la partida en memoria: queda en el `.sav` cuando el jugador guarda.
 */
export interface PartyCare {
  /** Null si ahora se puede curar; si no, por qué. Barato: se puede mirar en cada refresco. */
  blocked(): CareBlock | null;
  /**
   * Pide al juego que cure el equipo: `started` si lo hará en cuanto avance; `busy` si el juego está haciendo otra cosa
   * por la app y hay que volver a pedirlo; o por qué no. Con una cura a medias no se pide otra.
   */
  heal(): 'started' | 'busy' | CareBlock;
  /** Si la última cura pedida aún no se ha hecho. */
  healing(): boolean;
}

/** Sin respaldo de familia: cada motor sabe cómo cura su juego. */
export const PARTY_CARE = defineKey<PartyCare>('pokemon.party-care');

/**
 * El repelente constante (ADR 0065). `weak`: como el objeto del juego, evita a los salvajes de nivel inferior al primero del
 * equipo; `all`: al andar no sale ninguno.
 */
export type RepelMode = 'off' | 'weak' | 'all';

export interface Repel {
  /**
   * Se llama en cada `frame`, también apagado: un estado guardado puede traer el juego sin salvajes, y hay que devolverlos.
   * Devuelve si en este juego se puede, o por qué no.
   */
  apply(mode: RepelMode): true | Unavailable;
}

/** Sin respaldo de familia: cada motor sabe cómo evitar los salvajes de su juego. */
export const REPEL = defineKey<Repel>('pokemon.repel');

/**
 * Cómo se consigue un objeto del mapa (ADR 0067): cogiéndolo del suelo, encontrándolo escondido, porque lo dan o de un árbol de bayas. Lista cerrada
 * que crece con cada juego: quien la enseñe debe tener un nombre genérico para lo que no conozca.
 */
export type MapItemKind = 'ball' | 'hidden' | 'gift' | 'berry';

/** Un objeto que se puede conseguir en un mapa: una sola vez, salvo las bayas, que vuelven a crecer. */
export interface MapItem {
  kind: MapItemKind;
  /** Su número en el juego. */
  item: number;
  count: number;
  /** La partida ya lo tiene cogido. De un árbol, que ahora no tiene bayas maduras. */
  taken: boolean;
  /** Su casilla, en las coordenadas de `POSITION`; null las dos si no se sabe dónde está (lo da una escena). */
  x: number | null;
  y: number | null;
}

/** Los objetos del mapa donde está el jugador (ADR 0067). Solo lee. */
export interface MapItems {
  /** Vacío: aquí no hay ninguno. No disponible sin mapa en marcha, o mientras se leen. */
  here(): MapItem[] | Unavailable;
}

/** Sin respaldo de familia: cada motor sabe dónde están los suyos. */
export const MAP_ITEMS = defineKey<MapItems>('pokemon.map-items');
