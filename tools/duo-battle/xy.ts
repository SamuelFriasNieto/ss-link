// Los combates en pareja de Pokémon X e Y y de Rubí Omega y Zafiro Alfa (ADR 0038), y los de un jugador contra otro (ADR 0058, `xy-versus.ts`), con dos juegos de verdad, cada uno en su proceso, y el motor de la app. Aquí
// se hace de jugadores y de sala: los paquetes de los dos llegan a los dos en el mismo orden.
// Uso (desde la raíz): pnpm --filter @ss-link/tools duo-xy -- <rom> <copia del main> [<otra rom> <su copia>] <carpeta-salida> [--casos=ganar,perder…] [--cada=600]
// La primera es quien reta. Sin la otra, los dos lados llevan el mismo juego. Las partidas: en la Ruta 2 (en Rubí Omega, en la hierba de la Ruta 101), sin nada delante. El equipo se prepara en la memoria.
// Sin --casos, todos. Cada caso abre los dos juegos: por separado se pueden correr a la vez.
// Las capturas llevan dibujos del juego: no las subas al repositorio.
import { n3dsSystem } from '@ss-link/system-3ds';
import { decodePartyPk6, type DuoMove, type DuoOutcome, type DuoSettings } from '@ss-link/family-pokemon';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import type { State, Step, Team } from './xy-game';
import { check, failed, Game, sameTeam } from './xy-player';
import { VERSUS_CASES, versus } from './xy-versus';
import { leagueOf, type Member, type Meet, type Moment } from './xy-league';
import { LEAGUE_ROOM_CASES, throughTheRoom, WILD_ROOM_CASES, wildThroughTheRoom, worldOf } from './xy-room';

const from = process.env.INIT_CWD ?? process.cwd();
const all = process.argv.slice(2).filter((a) => a !== '--');
const places = all.filter((a) => !a.startsWith('--')).map((a) => resolve(from, a));
const [romA, savA, romB, savB, outDir] = places.length === 3 ? [places[0], places[1], places[0], places[1], places[2]] : places;
const option = (name: string, or: string) => all.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or;
const EVERY = Number(option('cada', '600'));
/** Fotogramas entre entregas, y los que se dan a un combate. */
const [STEP, LIMIT] = [2, 24_000];
/** Sin que nadie mande nada ni cambie de estado, está parado. */
const STALLED = 4000;
/** Con los dos en el mapa, los que se esperan para darlo por terminado. */
const QUIET = 200;

/**
 * En la pantalla de abajo: luchar, megaevolucionar, el primer movimiento y, en el mismo sitio, el primer rival, con un rato para que
 * se abra cada una. Los textos, con B: si un toque cae en uno, se pierde, y una A elegiría lo que haya quedado señalado, que es huir.
 */
const MEGA: ([number, number] | 'wait' | 'B')[] = ['B', 'wait', [160, 110], 'wait', 'wait', [160, 214], 'wait', [80, 60], 'wait', [80, 60], 'wait'];

/**
 * Con `taps`, lo que toca cada uno desde que su juego le pide una orden, un toque cada `TAP_EVERY` fotogramas: el primer movimiento o el
 * segundo, que no hace daño, contra el primer salvaje que quede; huir; y la primera Ball de la mochila, que solo se puede lanzar con uno.
 */
type Tap = [number, number] | 'wait';
const TAP_EVERY = 60;
const HIT: Tap[] = ['wait', [160, 110], 'wait', [80, 60], 'wait', [80, 60]];
const WHIP: Tap[] = ['wait', [160, 110], 'wait', [240, 60], 'wait', [80, 60]];
const RUN: Tap[] = ['wait', [160, 214]];
const BALL: Tap[] = ['wait', [60, 214], [244, 50], 'wait', [80, 30], 'wait', [160, 214]];
/** De los paquetes: el juego pide una orden (`ask`, que empieza así) y el jugador contesta (`answer`). El bando va en los bits altos. */
const [ASK, WANTS, ANSWER] = [7, 3, 8];
/** Una Ball, en la lista de lo que cambia en la partida guardada. */
const BALL_SPENT = /^objeto [1-4] \(objetos\): (\d+) → (\d+)$/;

interface Case {
  trainers: number[];
  /** El entrenador que pelea al lado del jugador, que lo sustituye el compañero. */
  ally?: number;
  /** El combate de la historia que se abre allí, en vez de uno suelto. */
  scene?: { map: number; meet: Meet; moment?: Moment };
  team?: [Team, Team];
  /** Los de los dos, de ese nivel. */
  veteran?: number;
  /**
   * Los dos ante el mismo miembro de la Liga, cada uno desde su propia escena (ADR 0057).
   * `cleared`: A ya ha ganado la Liga, así que decide B.
   */
  league?: { member: Member; cleared?: true };
  /** Los rivales, a un PS, a los tantos fotogramas del combate. */
  weaken?: boolean;
  answer?: 'alone';
  /** Un combate aéreo: el hueco del único que vuela. No se ofrece en pareja. */
  sky?: { flyer: number };
  /** Quién se va a mitad. */
  leaves?: 0 | 1;
  /** La parte de la experiencia para quien no lucha, en cada juego. */
  share?: [number, number];
  /** Los movimientos con los que acaba el primero de cada uno. `asked`: los que se preguntan antes, y olvida el segundo. */
  learns?: { moves: number[]; asked?: number };
  /** En qué evoluciona el primero de cada uno al acabar. */
  evolves?: number;
  /** El tope de cada uno, contado desde el nivel del primer líder (Violeta, el 12; Petra, el 14), y donde se queda el primero. */
  cap?: [number, number];
  /** A gana sin nadie en pie: se queda con 1 PS. */
  fallen?: boolean;
  /** Dos salvajes: los del primer encuentro de A en la hierba. `dropped`: antes se anula uno. */
  wild?: 'met' | 'dropped';
  /** Lo que toca cada uno en cada turno; el último, los que queden. */
  taps?: [Tap[][], Tap[][]];
  /** Quién captura. `full`: con el equipo lleno, así que va a la caja. `ball`: con otra que la Poké Ball. */
  catches?: { by: 0 | 1; full?: true; ball?: number };
  /** Los turnos del principio en los que nadie ataca a los rivales: si pierden PS, se los quitan entre ellos (#602). */
  peace?: number;
  result: DuoOutcome['result'] | null;
  /** La dificultad (ADR 0047), en pareja o, con `answer`, a solas y sin pareja. */
  settings?: DuoSettings;
  /** Los rivales que tiene que haber: su especie, y el nivel, contado desde el del jugador (`-35`) o el suyo. */
  foes?: string[];
  /** Lo que se cobra: en pareja, lo de siempre; a solas, más, por el nivel de los rivales. */
  prize?: number;
}
/** Los dos, unos turnos sin hacer daño, y después a ganar. Los rivales no llevan nada que dé a su compañero ni que les quite PS a ellos. */
const PEACE = 8;
const PEACEFUL = {
  taps: [0, 1].map(() => [...Array<Tap[]>(PEACE).fill(WHIP), HIT]) as [Tap[][], Tap[][]],
  peace: PEACE,
  result: 'won',
} satisfies Partial<Case>;
/** Ante Malva o Sixto, del Alto Mando, en su sala. Al nivel 100 los suyos no suben, que rehace sus estadísticas. */
const atLeague = (oras: boolean) => {
  const member = leagueOf(oras).member;
  return { trainers: [], scene: { map: member.map, meet: member.meet }, veteran: 100, league: { member } } satisfies Partial<Case>;
};
const MALVA = atLeague(false);
const SIDNEY = atLeague(true);
/** Entrenadores de verdad y de poco nivel, por su número en la ROM. El 573, de la historia, lleva varios; el 52, uno solo. */
const CASES: Record<string, Case> = {
  ganar: { trainers: [49, 55], share: [100, 0], result: 'won' },
  'aprende-lleno': { trainers: [49, 55], team: ['pupil-full', 'pupil-full'], learns: { moves: [157, 510, 43, 122], asked: 510 }, result: 'won' },
  'aprende-hueco': { trainers: [49, 55], team: ['pupil-room', 'pupil-room'], learns: { moves: [157, 10, 43, 510] }, result: 'won' },
  evoluciona: { trainers: [49, 55], team: ['evolves', 'evolves'], evolves: 662, result: 'won' },
  perder: { trainers: [43, 44], team: ['one-weak', 'one-weak'], result: 'lost' },
  relevo: { trainers: [36, 50], team: ['one-weak', 'tackle'], fallen: true, result: 'won' },
  uno: { trainers: [573], weaken: true, result: 'won' },
  'tope-pareja': { trainers: [573], weaken: true, cap: [-4, -3], result: 'won' },
  unidos: { ...PEACEFUL, trainers: [36, 50] },
  'uno-unidos': { ...PEACEFUL, trainers: [36] },
  'uno-prestado': { trainers: [52], result: 'won' },
  // Con acompañante: a solas, el juego solo enfrenta así a dos entrenadores distintos. Sin él, `challenge` monta uno individual en el
  // que el segundo no sale (#474).
  solo: { trainers: [36, 50], ally: 264, team: ['lone', 'strong'], answer: 'alone', foes: ['664 3, 661 3', '16 7, 11 5'], result: null },
  aereo: { trainers: [36], sky: { flyer: 3 }, answer: 'alone', result: null },
  'se-va-a': { trainers: [36, 50], team: ['lone', 'strong'], leaves: 0, result: 'void' },
  'se-va-b': { trainers: [36, 50], team: ['lone', 'strong'], leaves: 1, result: 'void' },
  acompanante: { trainers: [36, 50], ally: 264, result: 'won' },
  mega: { trainers: [36, 50], team: ['mega', 'mega'], result: 'won' },
  'jefe-hard': {
    trainers: [573],
    veteran: 60,
    settings: { difficulty: 'Hard', bosses: -35, trainers: null },
    foes: ['341 -35, 661 -35, 406 -35'],
    prize: 1200,
    result: 'won',
  },
  'lider-harder': {
    trainers: [21],
    veteran: 60,
    settings: { difficulty: 'Harder', bosses: null, trainers: null },
    foes: ['619 29, 67 28, 701 32, 68 32, 448 32'],
    prize: 5120,
    result: 'won',
  },
  niveles: {
    trainers: [36, 50],
    settings: { difficulty: 'Harder', bosses: null, trainers: 10 },
    foes: ['664 +10, 661 +10', '16 +10, 11 +10'],
    prize: 232,
    result: 'won',
  },
  'solo-hard': {
    trainers: [573],
    veteran: 60,
    settings: { difficulty: 'Hard', bosses: -35, trainers: null },
    team: ['lone', 'strong'],
    answer: 'alone',
    foes: ['341 -35, 661 -35, 406 -35'],
    prize: 2500,
    result: null,
  },
  'solo-niveles': {
    trainers: [36],
    settings: { difficulty: 'Normal', bosses: null, trainers: -45 },
    veteran: 60,
    team: ['lone', 'strong'],
    answer: 'alone',
    foes: ['664 -45, 661 -45'],
    prize: 360,
    result: null,
  },
  liga: { ...MALVA, result: 'won' },
  'liga-veterano': { ...MALVA, league: { ...MALVA.league, cleared: true }, result: 'won' },
  'liga-perder': { ...MALVA, team: ['one-weak', 'one-weak'], result: 'lost' },
  'liga-solo': { ...MALVA, answer: 'alone', result: null },
  'liga-corte': { ...MALVA, leaves: 0, result: 'void' },
  salvaje: { trainers: [], wild: 'met', result: 'won' },
  'salvaje-huir': { trainers: [], wild: 'met', taps: [[RUN], [WHIP]], result: 'won' },
  'salvaje-huir-b': { trainers: [], wild: 'met', taps: [[WHIP], [RUN]], result: 'won' },
  'salvaje-perder': { trainers: [], wild: 'met', team: ['one-weak', 'one-weak'], taps: [[WHIP], [WHIP]], result: 'lost' },
  'salvaje-capturar': { trainers: [], wild: 'met', team: ['tackle', 'tackle'], taps: [[HIT, BALL], [WHIP]], catches: { by: 0 }, result: 'won' },
  'salvaje-capturar-b': { trainers: [], wild: 'met', team: ['tackle', 'tackle'], taps: [[WHIP], [HIT, BALL]], catches: { by: 1 }, result: 'won' },
  'salvaje-capturar-ultra': { trainers: [], wild: 'met', team: ['tackle', 'tackle'], taps: [[WHIP], [HIT, BALL]], catches: { by: 1, ball: 2 }, result: 'won' },
  'salvaje-capturar-lleno': {
    trainers: [],
    wild: 'met',
    team: ['tackle', 'tackle'],
    taps: [[WHIP], [HIT, BALL]],
    catches: { by: 1, full: true },
    result: 'won',
  },
  'salvaje-anular': { trainers: [], wild: 'dropped', result: 'won' },
  'salvaje-corte': { trainers: [], wild: 'met', leaves: 1, taps: [[WHIP], [WHIP]], result: 'void' },
  escena: { trainers: [], scene: { map: 262, meet: { tile: 2 }, moment: { vars: [[16509, 1]] } }, weaken: true, result: 'won' },
};
/** El rival de la Ruta 110, con los de sus combates siguientes. */
const RIVAL = ['218 -35, 320 -35, 253 -35, 276 -35, 172 -35'];
/** Los mismos casos en Rubí Omega y Zafiro Alfa, con sus entrenadores. El de la escena no está: es de un mapa de X e Y. */
const ORAS_CASES: Record<string, Partial<Case>> = {
  ganar: { trainers: [7, 8] },
  'aprende-lleno': { trainers: [7, 8] },
  'aprende-hueco': { trainers: [7, 8] },
  evoluciona: { trainers: [7, 8] },
  perder: { trainers: [7, 8] },
  relevo: { trainers: [16, 17] },
  uno: { trainers: [561] },
  'tope-pareja': { trainers: [561], cap: [-7, -6] },
  unidos: { trainers: [7, 8] },
  'uno-unidos': { trainers: [16] },
  'uno-prestado': { trainers: [20] },
  solo: { trainers: [7, 8], ally: 10, foes: ['263 4', '265 4'] },
  'se-va-a': { trainers: [16, 17] },
  'se-va-b': { trainers: [16, 17] },
  acompanante: { trainers: [16, 17], ally: 10 },
  mega: { trainers: [16, 17] },
  'jefe-hard': { trainers: [289], foes: RIVAL, prize: 800 },
  // Los líderes no tienen de quién sacar más; los del Alto Mando, sí.
  'lider-harder': { trainers: [553], foes: ['262 50, 275 50, 332 50, 319 50, 359 52, 560 52'], prize: 8320 },
  niveles: { trainers: [16, 17], foes: ['273 +10, 276 +10', '270 +10, 285 +10'], prize: 224 },
  'solo-hard': { trainers: [289], foes: RIVAL, prize: 1000 },
  'solo-niveles': { trainers: [16], foes: ['273 -45, 276 -45'], prize: 240 },
  liga: SIDNEY,
  'liga-veterano': { ...SIDNEY, league: { ...SIDNEY.league, cleared: true } },
  'liga-perder': SIDNEY,
  'liga-solo': SIDNEY,
  'liga-corte': SIDNEY,
  ...Object.fromEntries(
    Object.keys(CASES)
      .filter((c) => c.startsWith('salvaje'))
      .map((c) => [c, {}]),
  ),
};
const ROOM_CASES = [...LEAGUE_ROOM_CASES, ...WILD_ROOM_CASES, ...VERSUS_CASES];
/** El de la ROM de quien reta: dice de qué juego son los casos. */
const isOras = async () => /^EC[RL]/.test((await n3dsSystem.readHeader(romFile(romA), 'es'))?.gameCode ?? '');
const wanted = option('casos', '').split(',').filter(Boolean);
if (!outDir || wanted.some((c) => !CASES[c] && !ROOM_CASES.includes(c))) {
  console.error(
    `Uso: pnpm --filter @ss-link/tools duo-xy -- <rom> <copia del main> [<otra rom> <su copia>] <carpeta-salida> [--casos=${[...Object.keys(CASES), ...ROOM_CASES].join(',')}]`,
  );
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

async function play(title: string, oras: boolean): Promise<void> {
  const c: Case = { ...CASES[title], ...(oras ? ORAS_CASES[title] : {}) };
  const games = [new Game('A', romA, savA, outDir), new Game('B', romB, savB, outDir)];
  const [a, b] = games;
  const each = <T>(f: (g: Game, i: number) => Promise<T>) => Promise.all(games.map(f));
  const shots = (name: string) => each((g) => g.ask({ op: 'shot', name: `${title}-${name}-${g.name}` }));
  try {
    await each((g) => g.ready);
    await each((g, i) =>
      g.ask({ op: 'boot', team: c.team?.[i] ?? 'strong', size: c.catches?.full || c.sky ? 6 : 2, share: c.share?.[i], cap: c.cap?.[i], veteran: c.veteran }),
    );
    // La partida de Rubí Omega puede ser de antes de tener las Poké Balls.
    const ball = c.catches?.ball ?? (oras && c.catches ? 4 : null);
    if (ball) await each((g) => g.ask({ op: 'item', id: ball }));
    // Lo que cambia por guardar, sin combate, y desde dónde se compara.
    await each((g) => g.ask({ op: 'saveGame' }));
    const before = await each((g) => g.state());
    const solo = c.settings && c.answer === 'alone';
    const can = await each((g) => g.ask(solo ? { op: 'solo', settings: c.settings! } : { op: 'expect', partner: true, wild: c.wild !== undefined }));
    const levels = await each((g) => g.ask<number>({ op: 'level' }));
    check(
      can.every((x) => x === true),
      `${title}: los dos pueden (${JSON.stringify(can)})`,
    );
    if (c.scene) {
      const moments = [c.league?.cleared ? leagueOf(oras).veteran : c.scene.moment, c.scene.moment];
      await Promise.all((c.league ? games : [a]).map((g, i) => g.ask({ op: 'scene', ...c.scene!, moment: moments[i] })));
    } else if (c.wild) {
      if (c.wild === 'dropped') {
        check(await a.ask<boolean>({ op: 'grass' }), `${title}: sale un salvaje`);
        await a.ask({ op: 'drop' });
        const [free] = await each((g) => g.ask<Step>({ op: 'step', frames: 200, keys: [], packets: [] }));
        check(free.phase === 'idle' && !free.busy, `${title}: anulado, A sigue libre en el mapa`);
        // Ha andado por la hierba: la casilla sí cambia.
        check(JSON.stringify({ ...(await a.state()), at: before[0].at }) === JSON.stringify(before[0]), `${title}: y no le ha cambiado nada`);
      }
      check(await b.ask<boolean>({ op: 'wildReady' }), `${title}: B puede unirse ya`);
      check(await a.ask<boolean>({ op: 'grass' }), `${title}: sale un salvaje`);
    } else check(await a.ask<boolean>({ op: 'challenge', trainers: c.trainers, ally: c.ally, sky: c.sky }), `${title}: hay combate`);

    let [quiet, fought, answered, weakened, left] = [0, -1, !!c.sky, false, false];
    let [f, moved] = [0, 0];
    /** Con `peace`: cómo se ha visto a cada rival mientras nadie los ataca. */
    const unhurt = new Set<string>();
    /** Con `taps`: desde cuándo le pide su juego una orden a cada uno, y por qué turno va. */
    const [asked, turns]: [(number | null)[], number[]] = [
      [null, null],
      [-1, -1],
    ];
    const tapNow = (i: number): Tap => {
      const [at, plan] = [asked[i], c.taps![i]];
      if (at === null || (f - at) % TAP_EVERY >= 4) return 'wait';
      return plan[Math.min(turns[i], plan.length - 1)][Math.floor((f - at) / TAP_EVERY) - 1] ?? 'wait';
    };
    for (; f < LIMIT && f - moved < (games.some((g) => g.phase === 'busy') ? 3 : 1) * STALLED && quiet <= QUIET; f += STEP) {
      const turn = Math.floor(f / 24);
      const pressing = f % 24 < 4;
      const steps = await each((g, i) => {
        if (c.taps && !left && g.phase === 'fighting' && asked[i] !== null) {
          const tap = tapNow(i);
          return g.ask<Step>({ op: 'step', frames: STEP, keys: [], packets: g.inbox.splice(0), ...(tap === 'wait' ? {} : { tap }) });
        }
        // Tras una captura, el juego ofrece ponerle un mote: que no.
        const act =
          c.taps && !left
            ? 'B'
            : c.team?.[0] === 'mega' && g.phase !== 'idle' && !g.mega
              ? MEGA[turn % MEGA.length]
              : // A solas, al caer un rival el juego pregunta si cambias de Pokémon: que no.
                c.league && g.phase === 'busy' && turn % 14 > 8
                ? 'B'
                : 'A';
        const tap = pressing && typeof act === 'object' ? act : null;
        // En el combate, a luchar; después, solo pasar los textos, sin volver a hablar con nadie.
        const keys = !pressing || tap || act === 'wait' ? [] : [act === 'B' || (answered && g.phase === 'idle' && !c.evolves) ? 'B' : 'A'];
        return g.ask<Step>({ op: 'step', frames: STEP, keys, packets: g.inbox.splice(0), ...(tap ? { tap } : {}) });
      });
      const packets = steps.flatMap((s) => s.out);
      if (packets.length || steps.some((s, i) => s.phase !== games[i].phase)) moved = f;
      if (process.env.XY_LOG)
        for (const [from, type, data] of packets)
          console.log(`  f${f} ${games[from].name} manda ${type.toString(16)}, ${Buffer.from(data, 'base64').length} bytes`);
      if (!left) for (const g of games) g.inbox.push(...packets);
      for (const [from, type, data] of packets) {
        const side = (type >> 4) - 1;
        if ((type & 15) === ASK && Buffer.from(data, 'base64')[0] === WANTS && side in asked) {
          asked[side] = f;
          turns[side]++;
        }
        if ((type & 15) === ANSWER) asked[from] = null;
      }
      // Hasta que se elige el primer ataque, el que pierda PS los pierde por su compañero.
      if (c.peace && turns[0] < c.peace) for (const side of steps[0].battle?.foes ?? []) if (side) unhurt.add(side);
      for (const [i, g] of games.entries()) {
        const s = steps[i];
        const battle = JSON.stringify(s.battle);
        if (s.battle && s.battle.foeLevels.length > g.foes.length) g.foes = s.battle.foeLevels;
        if (s.phase === 'fighting' && battle !== g.battle && s.battle) {
          if (process.env.XY_LOG) console.log(`  f${f} ${g.name} lee ${battle}`);
          g.battle = battle;
          g.mega ||= /-\d/.test(s.battle.mine);
          g.first ||= s.battle.mine;
        }
        if (s.phase !== g.phase) console.log(`  f${f} ${g.name} ${(g.phase = s.phase)}`);
        if (s.outcome) {
          g.outcomes.push(s.outcome);
          console.log(`  f${f} ${g.name} ${JSON.stringify(s.outcome)}`);
        }
      }
      const { challenge } = steps[0];
      const other = steps[1].challenge;
      if (c.sky && challenge) check(false, `${title}: no se ofrece en pareja`);
      if (c.league && challenge && other && !answered) {
        answered = true;
        console.log(`  f${f} retos ${JSON.stringify([challenge, other])}`);
        check(
          [challenge, other].every(({ seat }) => seat === c.league!.member.seat) && challenge.cleared === c.league.cleared && !other.cleared,
          `${title}: los dos retos dicen que es el mismo miembro de la Liga, y si ya se ha ganado`,
        );
        if (c.answer === 'alone') await each((g) => g.ask({ op: 'alone' }));
        else {
          const [first, second, lead] = c.league.cleared ? [b, a, other] : [a, b, challenge];
          await first.ask({ op: 'together' });
          await second.ask({ op: 'beside', challenge: lead });
        }
      } else if (challenge && !c.league && !answered) {
        answered = true;
        console.log(`  f${f} reto ${JSON.stringify(challenge)}`);
        if (c.answer === 'alone') await a.ask({ op: 'alone' });
        else {
          await b.ask({ op: 'join', challenge });
          await a.ask({ op: 'together', settings: c.settings, level: levels[1] });
        }
      }
      if (fought < 0 && steps.every((s) => s.phase === 'fighting')) fought = f;
      if (c.weaken && !weakened && fought >= 0 && f > fought + 1200) weakened = (await each((g) => g.ask<boolean>({ op: 'weaken' }))).every(Boolean);
      if (c.leaves !== undefined && !left && fought >= 0 && f === fought + 1200) {
        left = true;
        await shots('antes-de-irse');
        for (const g of games) g.inbox.length = 0;
        await each((g) => g.ask({ op: 'gone' }));
        await each((g) => g.ask({ op: 'expect', partner: false }));
      }
      if (f % EVERY === 0) await shots(String(f).padStart(5, '0'));
      quiet = answered && steps.every((s) => s.phase === 'idle' && !s.busy) ? quiet + STEP : 0;
    }
    await shots('final');
    if (c.peace)
      check(
        turns[0] >= c.peace && unhurt.size === c.trainers.length,
        `${title}: en ${c.peace} turnos sin atacarlos, los rivales no pierden PS (${[...unhurt].join(' / ')})`,
      );
    check(quiet > QUIET, `${title}: los dos acaban libres en el mapa (f${f})`);
    if (c.learns) {
      const asked = await each((g) => g.ask<DuoMove | null>({ op: 'learn', instead: 1 }));
      check(
        asked.every((m) => m?.move === c.learns!.asked),
        `${title}: a cada uno se le pregunta por ${c.learns.asked ?? 'nada'} (${asked.map((m) => m?.move ?? 'nada').join(' y ')})`,
      );
      await each((g) => g.ask({ op: 'step', frames: 60, keys: [], packets: [] }));
    }
    const after = await each((g) => g.state());
    const results = games.map((g) => g.outcomes.map((o) => o.result).join());
    check(
      results.every((r) => r === (c.result ?? '')),
      `${title}: el resultado es ${results.join(' y ')}`,
    );
    if (c.answer !== 'alone')
      games.forEach((g, i) =>
        check(g.first === before[i].team.map((m) => `${m.species} ${m.hp}`).join(', '), `${title}: BATTLE lee los de ${g.name}: ${g.first}`),
      );
    console.log(`  rivales: ${games[0].foes.join(' / ')}`);
    if (c.foes) {
      const level = solo ? levels[0] : Math.min(...levels);
      const want = c.foes.map((side) => side.replace(/[+-]\d+/g, (more) => String(level + Number(more))));
      const seen = games[0].foes.map((side) =>
        side
          .split(', ')
          .map((mon) => mon.split(' ').slice(0, 2).join(' '))
          .join(', '),
      );
      check(seen.join(' / ') === want.join(' / '), `${title}: los rivales son ${games[0].foes.join(' / ')} (se esperaba ${want.join(' / ')})`);
      if (c.answer !== 'alone') check(games[0].foes.join() === games[1].foes.join(), `${title}: los dos juegos ven los mismos, con los mismos movimientos`);
    }
    if (c.prize !== undefined)
      check(solo ? after[0].money - before[0].money === c.prize : games.every((g) => g.outcomes[0]?.prize === c.prize), `${title}: el premio es ${c.prize}`);
    if (c.team?.[0] === 'mega')
      check(
        games.every((g) => g.mega),
        `${title}: megaevoluciona uno de cada jugador`,
      );
    for (const [i, g] of games.entries()) {
      const [was, now, end] = [before[i], after[i], g.outcomes[0]];
      check(sameTeam(was, now), `${title}: ${g.name} sigue con los mismos, en el mismo orden (${now.team.map((m) => m.id.toString(16))})`);
      const gained = now.team.map((m, n) => m.exp - (was.team[n]?.exp ?? m.exp));
      console.log(
        `  ${g.name} dinero ${was.money} → ${now.money}, mapa ${was.map} → ${now.map}, PS ${now.team.map((m) => m.hp)}, niveles ${now.team.map((m) => m.level)}, movimientos ${now.team.map((m) => m.moves.join('.'))}, experiencia +${gained}`,
      );
      if (c.learns) check(now.team[0].moves.join() === c.learns.moves.join(), `${title}: el primero de ${g.name} acaba con ${c.learns.moves}`);
      const leader = oras ? 14 : 12;
      if (c.cap) check(now.team[0].level === leader + c.cap[i], `${title}: el primero de ${g.name} se queda en su tope, el ${leader + c.cap[i]}`);
      if (c.evolves) check(now.team[0].species === c.evolves, `${title}: el primero de ${g.name} evoluciona`);
      if (c.learns || c.evolves)
        check(gained[0] > 0 && gained[0] === after[0].team[0].exp - before[0].team[0].exp, `${title}: el de ${g.name} gana lo mismo que el de A`);
      if (c.result === 'won') {
        check(now.money - was.money === end?.prize && end.prize > 0 === !c.wild, `${title}: ${g.name} cobra lo que dice, ${end?.prize}`);
        check(gained.filter((n) => n > 0).join() === (end?.exp ?? []).map((e) => e.exp).join(), `${title}: ${g.name} gana la experiencia que dice`);
        check(now.team.some((m) => m.hp > 0) && now.map === (c.scene ? now.map : was.map), `${title}: ${g.name} sigue donde estaba, con alguien en pie`);
      }
      if (c.fallen && i === 0) check(now.team[0].hp === 1 && now.team.slice(1).every((m) => m.hp === 0), `${title}: a A le queda uno con 1 PS`);
      if (c.result === 'lost')
        check(
          now.money < was.money && now.map !== was.map && now.team.every((m) => m.hp === m.maxHp),
          `${title}: ${g.name} pierde dinero y acaba curado en el Centro Pokémon`,
        );
      if (c.answer !== 'alone' && (c.result === 'void' || c.result === null) && i === 1 && !c.league)
        check(JSON.stringify(now) === JSON.stringify(was), `${title}: a B no le cambia nada`);
      if (c.leaves !== undefined && c.wild && i === 0)
        check(
          gained.some((n) => n > 0),
          `${title}: A gana al suyo a solas`,
        );
      if (!c.wild && (c.result === 'void' || c.result === null) && (i === 0 || c.league))
        check(now.money > was.money, `${title}: ${g.name} gana el suyo a solas`);
      if (c.league) {
        const { beaten: mark, again } = c.league.member;
        const beaten = await g.ask<boolean>({ op: 'marked', flag: (c.league.cleared && i === 0 && again) || mark! });
        check(beaten === (c.result !== 'lost'), `${title}: el guion de ${g.name} ${c.result === 'lost' ? 'no lo da por vencido' : 'lo da por vencido'}`);
      }
    }
    // Lo que el juego escribe en la partida, frente a la de antes.
    const changes = await each((g) => g.ask<string[]>({ op: 'saveGame', path: join(outDir, `${title}-${g.name}.main`) }));
    changes.forEach((list, i) => console.log(`  ${games[i].name} guarda: ${list.join('; ') || 'nada'}`));
    if (c.wild) {
      check(games[0].foes.join() === games[1].foes.join() && games[0].foes[0]?.split(', ').length === 2, `${title}: los dos ven los mismos dos salvajes`);
      for (const [i, g] of games.entries()) {
        const mine = c.catches?.by === i;
        const spent = changes[i].map((what) => BALL_SPENT.exec(what)).find(Boolean);
        check(mine ? !!spent && Number(spent[2]) < Number(spent[1]) : !spent, `${title}: ${g.name} ${mine ? 'gasta sus Balls' : 'no gasta ninguna'}`);
        check((g.outcomes[0]?.caught?.length ?? 0) === (mine ? 1 : 0), `${title}: ${g.name} ${mine ? 'dice lo que ha capturado' : 'no ha capturado nada'}`);
      }
      if (c.catches) await reopened(title, c.catches, before, after);
    }
  } finally {
    games.forEach((g) => g.kill());
  }
}

/** Las partidas guardadas por el juego tras una captura, abiertas otra vez: solo cambia la de quien la ha hecho. */
async function reopened(title: string, { by, full }: NonNullable<Case['catches']>, before: State[], after: State[]): Promise<void> {
  const paths = ['A', 'B'].map((name) => join(outDir, `${title}-${name}.main`));
  const again = paths.map((path, i) => new Game(`${'AB'[i]}-guardada`, [romA, romB][i], path, outDir));
  try {
    await Promise.all(again.map((g) => g.ready));
    const now = await Promise.all(again.map((g) => g.state()));
    for (const [i, g] of again.entries()) {
      const [was, mine] = [before[i], i === by];
      const fresh = now[i].caught.filter((n) => !was.caught.includes(n));
      console.log(`  ${g.name}: equipo ${now[i].team.map((m) => `${m.species} ${m.level}`).join(', ')}; Pokédex ${now[i].caught}`);
      check(now[i].team.length === was.team.length + (mine && !full ? 1 : 0), `${title}: ${g.name} se abre con los que tiene que tener`);
      check(
        now[i].caught.join() === after[i].caught.join() && (mine || fresh.length === 0),
        `${title}: ${g.name}, con su Pokédex (nuevas: ${fresh.join() || 'ninguna'})`,
      );
      if (!mine) continue;
      const got = full ? firstInBox(readFileSync(paths[i])) : now[i].team.at(-1)!.species;
      check(got !== null && now[i].caught.includes(got), `${title}: lo capturado, el ${got}, está en ${full ? 'su caja' : 'su equipo'} y en su Pokédex`);
    }
  } finally {
    again.forEach((g) => g.kill());
  }
}
/** La especie del primero de la primera caja, o null. La partida de Rubí Omega y Zafiro Alfa es más grande. */
function firstInBox(file: Uint8Array): number | null {
  const boxes = file.length === 0x76000 ? 0x33000 : 0x22600;
  const raw = new Uint8Array(260);
  raw.set(file.subarray(boxes, boxes + 232));
  // En la caja no hay datos de combate, y sin ellos no se lee: nivel 1 y 1 PS, cifrados con su clave.
  const view = new DataView(raw.buffer);
  let seed = view.getUint32(0, true);
  for (let at = 232; at < raw.length; at += 2) {
    seed = (Math.imul(seed, 0x41c64e6d) + 0x6073) >>> 0;
    view.setUint16(at, (seed >>> 16) ^ ([0xec, 0xf0, 0xf2].includes(at) ? 1 : 0), true);
  }
  return decodePartyPk6(raw)?.species ?? null;
}

async function main() {
  const oras = await isOras();
  const all = oras ? [...Object.keys(ORAS_CASES), ...LEAGUE_ROOM_CASES, ...VERSUS_CASES] : [...Object.keys(CASES), ...ROOM_CASES];
  for (const title of wanted.length ? wanted : all) {
    const began = Date.now();
    const room = LEAGUE_ROOM_CASES.includes(title)
      ? (name: string, sides: Parameters<typeof throughTheRoom>[1]) => throughTheRoom(name, sides, worldOf(oras))
      : WILD_ROOM_CASES.includes(title)
        ? wildThroughTheRoom
        : VERSUS_CASES.includes(title)
          ? versus
          : null;
    await (room ? room(title, { a: [romA, savA], b: [romB, savB], outDir }) : play(title, oras)).catch((e: Error) => check(false, `${title}: ${e.message}`));
    console.log(`  ${title}: ${Math.round((Date.now() - began) / 1000)} s`);
  }
  console.log(failed() ? `${failed()} no están bien` : 'todo bien');
  process.exit(failed() ? 1 : 0);
}
void main();
