// Qué pruebas con el juego tocan, por los archivos que cambian. Cada archivo usa la primera regla que le vale. Ante la duda,
// de más: el código que ninguna regla conoce pasa las generales (`WIDE`).
//
// Una prueba es `<código del juego>:<cuál>`: una herramienta de `tools/` (`tests.ts`) o, si no lo es, un caso de
// `duo-battle`. Solo valen las que pasan en `main` con las partidas fijas: una que ya falla hace perder el tiempo buscando
// un error que no es del cambio.

import { debt, performance } from '../architecture/notes.json';

/** SoulSilver, Platino, Diamante y Negra, en español: un juego de cada programa. */
const [HG, PT, DP, BW] = ['IPGS', 'CPUS', 'ADAS', 'IRBS'];

/** Pokémon Y, con la partida en español, y X, en inglés: los dos juegos de 3DS. */
const [Y, X] = ['EK2A', 'EKJA'];

/** Pokémon Esmeralda, en español y en inglés: la GBA. */
const EMERALD = ['BPES', 'BPEE'];

const on = (code: string, ...names: string[]) => names.map((name) => `${code}:${name}`);

const GBA = EMERALD.flatMap((code) => on(code, 'gba', 'partida-gba', 'estados-gba', 'hora-gba'));

/** La partida, los estados y la hora, con el motor de la app. */
const GBA_APP = EMERALD.flatMap((code) => on(code, 'partida-gba', 'estados-gba', 'hora-gba'));

/** El sonido con el juego acelerado: la música del título. */
const GBA_SOUND = EMERALD.flatMap((code) => on(code, 'sonido-gba'));

/** Lo mismo en la 3DS, donde frena el sonido el núcleo. */
const XY_SOUND = [Y, X].flatMap((code) => on(code, 'sonido-xy'));

/** Lo que lee el motor de Esmeralda, jugando desde cero; y la historia y la revancha. */
const EMERALD_READS = EMERALD.flatMap((code) => on(code, 'equipo-gba'));
const EMERALD_STORY = EMERALD.flatMap((code) => on(code, 'historia-gba'));
const EMERALD_ENGINE = [...EMERALD_READS, ...EMERALD_STORY];

/** Los combates en pareja de Esmeralda (ADR 0038), su dificultad y la Liga, los salvajes y los retos entre jugadores. */
const duoGba = (...names: string[]) => EMERALD.flatMap((code) => on(code, ...names));
const WILD_GBA = ['salvaje-gba', 'salvaje-mas-gba', 'sala-salvaje-gba'];
const VERSUS_GBA = ['reto-gba', 'reto-mas-gba', 'sala-reto-gba'];
const DUO_GBA = duoGba('pareja-gba', 'pareja-mas-gba', 'acompanante-gba', 'dificultad-gba', 'liga-gba', 'sala-liga-gba', ...WILD_GBA, ...VERSUS_GBA);

/** Los combates en pareja y los retos de X e Y. */
const DUO_XY = [Y, X].flatMap((code) =>
  on(
    code,
    'pareja-xy',
    'pareja-mas-xy',
    'pareja-unidos-xy',
    'pareja-historia-xy',
    'salvaje-xy',
    'salvaje-mas-xy',
    'sala-salvaje-xy',
    'dificultad-xy',
    'liga-xy',
    'sala-liga-xy',
    'reto-xy',
    'reto-mas-xy',
    'sala-reto-xy',
  ),
);

/** La ropa de los amigos en X e Y. */
const OUTFITS = [...on(Y, 'ropa-xy', 'ropa-mas-xy'), ...on(X, 'ropa-xy', 'ropa-mas-xy')];

/** Los intercambios: todo en HG/SS, en dos partes para que corran a la vez, y lo principal en los juegos de Sinnoh, que tienen otras funciones. */
const TRADES4 = [...on(HG, 'intercambio', 'intercambio-mas'), ...on(PT, 'intercambio'), ...on(DP, 'intercambio')];
const TRADES5 = on(BW, 'intercambio', 'intercambio-mas', 'intercambio-mutuo');
const TRADES6 = [...on(Y, 'intercambio-xy', 'intercambio-mas-xy'), ...on(X, 'intercambio-xy', 'intercambio-mas-xy')];
const TRADES = [...TRADES4, ...TRADES5, ...TRADES6];

/** Lo principal de cada juego, para lo que lo toca todo. */
const GENERAL = {
  [HG]: on(HG, 'ganar', 'salvaje', 'sala', 'overworld', 'story', 'saves', 'names'),
  [PT]: on(PT, 'ganar', 'salvaje', 'overworld', 'saves', 'names'),
  [DP]: on(DP, 'ganar', 'overworld', 'saves', 'names'),
  [BW]: on(BW, 'ganar', 'salvaje', 'sala', 'story', 'saves', 'names'),
};
const GEN4 = [...GENERAL[HG], ...on(PT, 'ganar', 'saves')];
export const WIDE: readonly string[] = [
  ...on(HG, 'ganar', 'sala', 'salvaje', 'overworld', 'saves'),
  ...on(PT, 'ganar'),
  ...on(BW, 'ganar', 'sala', 'saves'),
  ...on(Y, 'n3ds'),
  ...on('BPES', 'equipo-gba', 'historia-gba'),
];

const LOOK = {
  app: 'Cambia algo que se ve en la app: míralo con `pnpm --filter @ss-link/tools app` (docs/probar-la-app.md).',
  scenes: 'Si cambia un jefe con escena: `pnpm --filter @ss-link/tools story-scenes -- <rom> <copia.sav> <jefe…>`. Todos tardan más de cinco minutos.',
  catching: 'Si cambia cómo se captura: `duo-battle --casos salvaje-capturar`, que necesita los toques (`TAPS`, al principio de tools/duo-battle/cli.ts).',
  relief: 'Si cambia quién sale cuando un lado se queda sin nadie: `duo-battle --casos relevo`. Con la partida fija de SoulSilver los dos pierden: usa otra.',
  friends: 'Si cambian los amigos en el mapa de Blanco y Negro: `overworld`, con una partida en la Ruta 1.',
  leaders: 'Si cambian los líderes de la revancha: `pnpm --filter @ss-link/tools rematch -- <rom> <copia.sav> --lideres todos` (de tres en tres, a la vez).',
  challenge: 'Si cambian los combates entre jugadores: `tools/duo-battle/reto.ts`.',
  sound: 'Si cambia el sonido acelerado: `pnpm --filter @ss-link/tools sound`, y escúchalo.',
  diamond: 'Si cambia lo que se lee del combate en Diamante o Perla: `battle`, con otra partida. Con la fija, el primer rival no cae a tiempo.',
  core: 'Descarga antes el núcleo nuevo (`pnpm fetch-core`): estas pruebas usan el que haya en cores/.',
  addresses: 'Si cambian direcciones o huellas, pasa todos los casos de `duo-battle` en esa versión (docs/herramientas.md, «Cuánto se prueba»).',
};

interface Rule {
  files: RegExp;
  tests?: readonly string[];
  look?: string;
}

const GEN3_SRC = '^packages/engines/pokemon-gen3/src/';
const GEN4_SRC = '^packages/engines/pokemon-gen4/src/';
const GEN5_SRC = '^packages/engines/pokemon-gen5/src/';
const at = (dir: string, rest = '') => new RegExp(dir + rest);

const RULES: Rule[] = [
  // Lo que no llega al juego.
  { files: /\.md$|\.test\.[a-z]+$|(^|\/)(test|fixtures)\/|^docs\/|^\.|^apps\/site\/|^apps\/rooms-server\/wrangler/ },
  { files: /^tools\/core\/.*\.test\./ },
  { files: /^tools\/core\/mgba\//, tests: [...GBA, ...GBA_SOUND], look: LOOK.core },
  { files: /^tools\/core\/azahar\//, tests: [...on(Y, 'n3ds'), ...on(X, 'n3ds'), ...XY_SOUND], look: LOOK.core },
  { files: /^(tools\/core\/|scripts\/fetch-core)/, tests: [...WIDE, ...on(HG, 'states'), ...GBA, ...XY_SOUND], look: LOOK.core },
  { files: /^tools\/((adr|app|architecture|chains|coop|harness|layers|ready|release|scaffold|scan)\b|[^/]+\.json$|vitest)/ },

  { files: /^(tools\/battle\/xy|packages\/engines\/pokemon-gen6\/src\/battle)\./, tests: [...on(Y, 'battle-xy'), ...on(X, 'battle-xy')] },
  { files: /^tools\/overworld\/gba\./, tests: EMERALD_READS },
  { files: /^tools\/overworld\/outfits\./, tests: OUTFITS },
  { files: /^(tools\/overworld\/xy\.|packages\/systems\/3ds\/src\/(camera|heap)\.)/, tests: [...on(Y, 'overworld-xy'), ...on(X, 'overworld-xy'), ...OUTFITS] },
  {
    files: /^packages\/engines\/pokemon-gen6\/src\/overworld\//,
    tests: [...on(Y, 'overworld-xy', 'aids-xy'), ...on(X, 'overworld-xy', 'aids-xy'), ...OUTFITS],
  },

  { files: /^(tools\/n3ds\/exp\.|packages\/engines\/pokemon-gen6\/src\/exp\/)/, tests: [...on(Y, 'reparto-xy', 'tope-xy'), ...on(X, 'reparto-xy', 'tope-xy')] },
  { files: /^(tools\/n3ds\/aids|packages\/engines\/pokemon-gen6\/src\/(party-care|repel|instant-text))\./, tests: [...on(Y, 'aids-xy'), ...on(X, 'aids-xy')] },

  // Los jugadores y la sala son un código para X e Y y para Esmeralda.
  { files: /^tools\/duo-battle\/xy-(room|player)\./, tests: [...DUO_XY, ...duoGba('pareja-gba', 'sala-liga-gba', 'sala-salvaje-gba', 'sala-reto-gba')] },
  { files: /^tools\/duo-battle\/xy-versus\./, tests: [...DUO_XY, ...duoGba('sala-reto-gba')] },
  { files: /^tools\/duo-battle\/gba/, tests: DUO_GBA },
  {
    files: /^(tools\/duo-battle\/xy|packages\/engines\/pokemon-gen6\/src\/duo-battle\/)/,
    tests: DUO_XY,
  },

  {
    files: /^(tools\/rematch\/xy|packages\/engines\/pokemon-gen6\/src\/rematch\/.*)\./,
    tests: [...on(Y, 'revancha-xy', 'revancha-mas-xy'), ...on(X, 'revancha-xy', 'revancha-mas-xy')],
    look: LOOK.leaders,
  },
  {
    files: /^tools\/n3ds\/travel\./,
    tests: [...on(Y, 'pareja-historia-xy', 'revancha-mas-xy'), ...on(X, 'pareja-historia-xy', 'revancha-mas-xy')],
    look: LOOK.scenes,
  },
  { files: /^tools\/story\/xy-scenes\./, look: LOOK.scenes },
  { files: /^(tools\/story\/xy|packages\/engines\/pokemon-gen6\/src\/story\/.*)\./, tests: [...on(Y, 'story-xy'), ...on(X, 'story-xy')], look: LOOK.scenes },
  { files: /^packages\/engines\/pokemon-gen6\/src\/save-file\./, tests: [...on(Y, 'n3ds', 'story-xy'), ...on(X, 'n3ds', 'story-xy')] },

  // Cada herramienta, a sí misma.
  { files: /^tools\/duo-battle\//, tests: [...on(HG, 'ganar', 'solo', 'sala', 'salvaje', 'reparto'), ...on(BW, 'ganar')] },
  { files: /^tools\/battle\//, tests: on(HG, 'battle') },
  { files: /^tools\/names\//, tests: on(HG, 'names') },
  { files: /^tools\/overworld\//, tests: [...on(HG, 'overworld'), ...on(Y, 'overworld-xy')] },
  {
    files: /^tools\/rematch\//,
    tests: [...on(HG, 'revancha', 'revancha-mas'), ...on(BW, 'revancha'), ...on(Y, 'revancha-xy'), ...on(X, 'revancha-xy'), ...EMERALD_STORY],
  },
  { files: /^(tools\/trade\/xy\.|packages\/engines\/pokemon-gen6\/src\/trade\/)/, tests: TRADES6 },
  { files: /^tools\/trade\//, tests: TRADES },
  { files: /^tools\/sprites\//, tests: [...on(HG, 'sprites'), ...on(Y, 'n3ds'), ...EMERALD_READS] },
  { files: /^tools\/n3ds\//, tests: on(Y, 'n3ds') },
  { files: /^tools\/states\//, tests: on(HG, 'states') },
  { files: /^tools\/story\/scenes/, tests: EMERALD_STORY, look: LOOK.scenes },
  { files: /^tools\/story\/saves\./, tests: on(HG, 'saves') },
  { files: /^tools\/story\/cli\./, tests: [...on(HG, 'story'), ...on(Y, 'story-xy'), ...on(X, 'story-xy'), ...EMERALD_STORY] },
  { files: /^tools\/story\//, tests: on(HG, 'story', 'saves') },
  { files: /^tools\/wild\//, tests: on(HG, 'wild') },
  { files: /^packages\/systems\/gba\/src\/sound-pacing\./, tests: GBA_SOUND, look: LOOK.sound },
  { files: /^tools\/sound/, tests: [...GBA_SOUND, ...XY_SOUND], look: LOOK.sound },
  { files: /^(tools\/gba-save\/|tools\/headless\/plan-esmeralda|packages\/systems\/gba\/|packages\/adapters\/libretro-desktop\/src\/mgba)/, tests: GBA },
  { files: /^tools\/headless\//, tests: GBA, look: 'Prueba la propia herramienta (docs/herramientas.md).' },
  { files: /^tools\/free-memory\//, look: 'Prueba la propia herramienta (docs/herramientas.md).' },

  // 3.ª generación.
  { files: at(GEN3_SRC, 'duo-battle/league'), tests: duoGba('liga-gba', 'sala-liga-gba') },
  { files: at(GEN3_SRC, 'duo-battle/difficulty'), tests: duoGba('dificultad-gba') },
  { files: at(GEN3_SRC, 'duo-battle/(wild|catch)'), tests: duoGba(...WILD_GBA) },
  { files: at(GEN3_SRC, 'duo-battle/versus'), tests: duoGba(...VERSUS_GBA) },
  { files: at(GEN3_SRC, 'duo-battle/'), tests: DUO_GBA },
  { files: at(GEN3_SRC, 'exp/'), tests: duoGba('equipo-gba', 'pareja-gba') },
  { files: /^(tools\/emerald|packages\/engines\/pokemon-gen3|packages\/families\/pokemon\/src\/gen3)\//, tests: EMERALD_ENGINE },

  // 4.ª generación.
  {
    files: at(GEN4_SRC, '(rematch/|games/[^/]+/rematch|testing/rematch)'),
    tests: [...on(HG, 'revancha', 'revancha-mas'), ...on(PT, 'revancha', 'revancha-mas'), ...on(DP, 'revancha', 'revancha-mas')],
    look: LOOK.leaders,
  },
  { files: at(GEN4_SRC, '(trade/|testing/trade)'), tests: TRADES4 },
  { files: at(GEN4_SRC, 'games/hgss/'), tests: [...GENERAL[HG], ...on(HG, 'liga', 'Hard')], look: LOOK.addresses },
  { files: at(GEN4_SRC, 'games/pt/'), tests: [...GENERAL[PT], ...on(PT, 'liga')], look: LOOK.addresses },
  { files: at(GEN4_SRC, 'games/dp/'), tests: GENERAL[DP], look: LOOK.addresses },
  { files: /pokemon-gen4\/versions\/(heart-gold|soul-silver)/, tests: GENERAL[HG], look: LOOK.addresses },
  { files: /pokemon-gen4\/versions\/platinum/, tests: GENERAL[PT], look: LOOK.addresses },
  { files: /pokemon-gen4\/versions\/(diamond|pearl)/, tests: GENERAL[DP], look: LOOK.addresses },
  { files: at(GEN4_SRC, 'duo-battle/league'), tests: [...on(HG, 'liga', 'sala-liga'), ...on(PT, 'liga')] },
  { files: at(GEN4_SRC, 'duo-battle/(catch|bag)'), tests: [...on(HG, 'salvaje', 'sala-salvaje'), ...on(PT, 'salvaje')], look: LOOK.catching },
  { files: at(GEN4_SRC, 'duo-battle/wild'), tests: [...on(HG, 'salvaje', 'salvaje-huir', 'sala-salvaje'), ...on(PT, 'salvaje')] },
  { files: at(GEN4_SRC, 'duo-battle/trainers'), tests: [...on(HG, 'uno', 'Hard', 'solo-harder'), ...on(PT, 'solo-harder')], look: LOOK.relief },
  { files: at(GEN4_SRC, 'duo-battle/relief'), tests: on(HG, 'ganar', 'Hard'), look: LOOK.relief },
  {
    files: at(GEN4_SRC, 'duo-battle/(gains|yields|prize|evolutions)'),
    tests: [...on(HG, 'ganar', 'subir', 'uno-subido', 'reparto-pareja'), ...on(PT, 'ganar')],
  },
  { files: at(GEN4_SRC, 'duo-battle/stand-in'), tests: on(HG, 'se-va-b', 'sala-corte') },
  { files: at(GEN4_SRC, 'duo-battle/player-'), tests: on(HG, 'ganar'), look: LOOK.challenge },
  {
    files: at(GEN4_SRC, 'duo-battle/'),
    tests: [...on(HG, 'ganar', 'perder', 'subir', 'solo', 'solo-harder', 'salvaje', 'liga', 'sala', 'sala-corte'), ...on(PT, 'ganar', 'sala')],
    look: LOOK.challenge,
  },
  { files: at(GEN4_SRC, 'exp-share/'), tests: [...on(HG, 'reparto', 'tope', 'reparto-pareja', 'tope-pareja'), ...on(PT, 'tope')] },
  { files: at(GEN4_SRC, 'instant-text/'), tests: on(HG, 'texto', 'ganar') },
  { files: at(GEN4_SRC, 'overworld/wide-view'), tests: on(HG, 'overworld'), look: LOOK.app },
  { files: at(GEN4_SRC, 'overworld/'), tests: [...on(HG, 'overworld', 'sala'), ...on(PT, 'overworld')] },
  { files: at(GEN4_SRC, 'story/'), tests: [...on(HG, 'story', 'saves'), ...on(PT, 'story')], look: LOOK.scenes },
  { files: at(GEN4_SRC, '(wild|items)/'), tests: [...on(HG, 'wild', 'names'), ...on(PT, 'wild'), ...on(DP, 'wild')], look: LOOK.app },
  { files: at(GEN4_SRC, '(text|moves)/'), tests: [...on(HG, 'names'), ...on(PT, 'names'), ...on(DP, 'names')] },
  { files: at(GEN4_SRC, 'sprites/'), tests: [...on(HG, 'sprites'), ...on(PT, 'sprites')] },
  { files: at(GEN4_SRC, '(party-care|repel)/'), tests: on(HG, 'ganar'), look: LOOK.app },
  { files: at(GEN4_SRC, 'battle\\.ts'), tests: on(HG, 'battle'), look: LOOK.diamond },
  { files: at(GEN4_SRC, '(save-block|pokedex)\\.ts'), tests: [...on(HG, 'saves', 'story'), ...on(PT, 'saves')] },
  { files: at(GEN4_SRC, 'testing/'), tests: [...on(HG, 'ganar', 'reparto', 'story', 'overworld'), ...on(PT, 'ganar')] },
  { files: /^packages\/engines\/pokemon-gen4\//, tests: GEN4 },

  // 5.ª generación.
  { files: at(GEN5_SRC, 'duo-battle/league'), tests: on(BW, 'liga', 'sala-liga') },
  { files: at(GEN5_SRC, 'duo-battle/wild'), tests: on(BW, 'salvaje', 'sala-salvaje') },
  { files: at(GEN5_SRC, 'duo-battle/(difficulty|trainers)'), tests: on(BW, 'uno', 'Hard', 'solo-harder') },
  { files: at(GEN5_SRC, 'duo-battle/'), tests: on(BW, 'ganar', 'perder', 'uno-actuan', 'subir', 'solo-harder', 'salvaje', 'liga', 'sala') },
  { files: at(GEN5_SRC, '(trade/|testing/trade)'), tests: TRADES5 },
  { files: at(GEN5_SRC, 'exp/'), tests: on(BW, 'reparto', 'tope', 'ganar') },
  { files: at(GEN5_SRC, '(rematch/|games/[^/]+/rematch|testing/rematch)'), tests: on(BW, 'revancha', 'revancha-mas'), look: LOOK.leaders },
  { files: at(GEN5_SRC, 'story/'), tests: on(BW, 'story', 'saves'), look: LOOK.scenes },
  { files: at(GEN5_SRC, 'overworld/'), tests: on(BW, 'ganar', 'sala'), look: LOOK.friends },
  { files: at(GEN5_SRC, '(wild/|items/|zones|learnsets|text|species|rom-files)'), tests: on(BW, 'wild', 'names'), look: LOOK.app },
  { files: at(GEN5_SRC, 'sprites'), tests: on(BW, 'sprites') },
  { files: at(GEN5_SRC, '(party-care|repel|wide-view|instant-text)'), tests: on(BW, 'ganar'), look: LOOK.app },
  { files: at(GEN5_SRC, 'testing'), tests: on(BW, 'ganar', 'reparto', 'story') },
  { files: /^packages\/engines\/pokemon-gen5\//, tests: GENERAL[BW] },

  // Lo que comparten.
  { files: /^packages\/families\/pokemon\/src\/ui\//, look: LOOK.app },
  { files: /^packages\/families\/pokemon\/src\/wire\//, tests: [...on(HG, 'sala', 'sala-salvaje'), ...on(BW, 'sala')] },
  { files: /^packages\/families\/pokemon\/src\/(game-)?trade\./, tests: TRADES },
  { files: /^packages\/families\/pokemon\/src\/pk45\./, tests: [...WIDE, ...TRADES] },
  { files: /^packages\/families\/pokemon\/src\/gen4\//, tests: [...GEN4, ...TRADES4] },
  { files: /^packages\/families\/pokemon\/src\/gen5\/(msg|text5)\./, tests: [...GENERAL[BW], ...on(Y, 'n3ds')] },
  { files: /^packages\/families\/pokemon\/src\/gen5\//, tests: [...GENERAL[BW], ...TRADES5] },
  { files: /^packages\/families\/pokemon\/src\/gen6\/(pk6|msg)\./, tests: [...on(Y, 'n3ds'), ...on(X, 'n3ds'), ...TRADES6] },
  { files: /^packages\/families\/pokemon\/src\/(party-care|repel)\./, tests: [...WIDE, ...on(Y, 'aids-xy'), ...on(X, 'aids-xy')], look: LOOK.app },
  {
    files: /^packages\/families\/pokemon\/src\/story\//,
    tests: [
      ...on(HG, 'story', 'saves', 'sala'),
      ...on(PT, 'story', 'saves'),
      ...on(BW, 'story', 'saves', 'sala'),
      ...on(Y, 'story-xy'),
      ...on(X, 'story-xy'),
      ...EMERALD_ENGINE,
    ],
    look: LOOK.scenes,
  },
  {
    files: /^packages\/families\/pokemon\/src\/exp\./,
    tests: [...on(HG, 'reparto', 'ganar'), ...on(BW, 'reparto'), ...on(Y, 'reparto-xy', 'tope-xy'), ...EMERALD_READS],
  },
  { files: /^packages\/features\/[^/]+\/src\/(ui|desktop)\//, look: LOOK.app },
  { files: /^packages\/features\/friend-panel\/src\/logic\/trade\//, tests: TRADES, look: LOOK.app },
  {
    files: /^packages\/features\/friend-panel\//,
    tests: [
      ...on(HG, 'sala', 'sala-corte', 'sala-salvaje', 'sala-liga', 'solo-app'),
      ...on(BW, 'sala'),
      ...on('BPES', 'sala-liga-gba', 'sala-salvaje-gba', 'sala-reto-gba'),
    ],
    look: LOOK.app,
  },
  {
    files: /^packages\/features\/friends-on-map\//,
    tests: [...on(HG, 'overworld', 'sala'), ...on(Y, 'overworld-xy'), ...on('BPES', 'equipo-gba')],
    look: LOOK.app,
  },
  { files: /^packages\/features\/encounter-panel\//, tests: on(HG, 'battle'), look: LOOK.app },
  { files: /^packages\/features\//, look: LOOK.app },
  { files: /^packages\/adapters\/storage-fs\//, tests: on(HG, 'states') },
  { files: /^(packages\/adapters\/network-websocket|apps\/rooms-server)\//, tests: on(HG, 'sala', 'sala-corte') },
  { files: /^packages\/adapters\/ui-bridge-electron\//, look: LOOK.app },
  { files: /^packages\/adapters\/libretro-desktop\/src\/(core-profiles|emulator)\./, tests: [...WIDE, ...on(HG, 'states'), ...GBA, ...XY_SOUND] },
  { files: /^packages\/adapters\/libretro-desktop\//, tests: [...WIDE, ...on(HG, 'states'), ...GBA] },
  // Lo que usa el mapa y además lo demás.
  {
    files:
      /^packages\/(engines\/pokemon-gen6\/(versions\/|src\/(game|readers|rom-files)\.)|systems\/3ds\/src\/(game-call|code-hooks|own-memory|arm-asm|arm-finder|program)\.)/,
    tests: [
      ...on(Y, 'n3ds', 'overworld-xy', 'aids-xy', 'story-xy', 'tope-xy', 'pareja-xy'),
      ...on(X, 'n3ds', 'overworld-xy', 'aids-xy', 'story-xy', 'tope-xy', 'pareja-xy'),
      ...OUTFITS,
    ],
  },
  { files: /^packages\/engines\/pokemon-gen6\/src\/(map-file|wild\/(special|table))\./, tests: [...on(Y, 'n3ds', 'aids-xy'), ...on(X, 'n3ds', 'aids-xy')] },
  { files: /^packages\/(systems\/3ds|engines\/pokemon-gen6|families\/pokemon\/src\/gen6)\//, tests: [...on(Y, 'n3ds'), ...on(X, 'n3ds')] },
  { files: /^apps\/desktop\/src\/engine\/sound/, tests: [...GBA_SOUND, ...XY_SOUND], look: LOOK.sound },
  { files: /^apps\/desktop\/src\/engine\//, tests: [...on(HG, 'states'), ...GBA_APP], look: LOOK.app },
  { files: /^apps\/desktop\/src\/plugins\.ts$/, tests: WIDE },
  { files: /^apps\/desktop\//, look: LOOK.app },
  { files: /^(packages|pnpm-lock\.yaml|tools)/, tests: WIDE },
];

/** Todas las que piden las reglas. */
export const ALL: readonly string[] = [...new Set(RULES.flatMap((r) => r.tests ?? []))];

export interface Chosen {
  tests: string[];
  /** Lo que tiene que mirar quien ha hecho el cambio, porque no hay prueba que lo haga. */
  look: string[];
}

/** Una nota del mapa de la arquitectura: algo que el código no cuenta, y los archivos o páginas de donde sale. */
interface Note {
  what: string;
  sources: readonly string[];
}

export function choose(files: readonly string[], notes: readonly Note[] = [...performance, ...debt]): Chosen {
  const tests = new Set<string>();
  const look = new Set<string>();
  for (const file of files) {
    const rule = RULES.find((r) => r.files.test(file));
    for (const t of rule?.tests ?? []) tests.add(t);
    if (rule?.look) look.add(rule.look);
  }
  const old = notes.filter((n) => n.sources.some((s) => files.includes(s))).map((n) => `«${n.what}»`);
  if (old.length)
    look.add(`Cambia algo que cita el mapa de la arquitectura: mira si sigue valiendo lo que dice de ${old.join(', ')} (tools/architecture/notes.json).`);
  return { tests: [...tests], look: [...look] };
}
