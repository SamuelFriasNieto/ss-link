// Los combates en pareja de Pokémon Esmeralda (ADR 0038), con dos juegos de verdad, cada uno en su proceso, y el motor de la app. Aquí se
// hace de jugadores y de sala: los paquetes de los dos llegan a los dos en el mismo orden.
// Las partidas son las `entrenador.sav` que deja `emerald` en su carpeta; si falta alguna, la hace antes.
// Uso (desde la raíz): pnpm --filter @ss-link/tools duo-gba -- <rom de quien reta> <rom del otro> <carpeta> [la del otro] [--casos=ganar,perder…] [--cada=600]
import type { DuoMove, DuoOutcome, DuoSettings } from '@ss-link/family-pokemon';
import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Mon, Order, PlaceName, State, Step } from './gba-game';
import { EMERALD, playVersus, VERSUS_CASES } from './gba-versus';
import { playWild, WILD_CASES } from './gba-wild';
import { check, failed, Game } from './xy-player';
import { challengeThroughTheRoom, VERSUS_ROOM_CASES } from './xy-versus';
import { type LeagueWorld, type Side, throughTheRoom, WILD_ROOM_CASES, wildThroughTheRoom } from './xy-room';

const from = process.env.INIT_CWD ?? process.cwd();
const all = process.argv.slice(2).filter((a) => a !== '--');
const [romA, romB, dirA, dirB = dirA] = all.filter((a) => !a.startsWith('--')).map((a) => resolve(from, a));
const option = (name: string, or: string) => all.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or;
const sides: [Side, Side] = [
  [romA, join(dirA, 'entrenador.sav')],
  [romB, join(dirB, 'entrenador.sav')],
];
const EVERY = Number(option('cada', '0'));
const [STEP, LIMIT] = [8, Number(option('hasta', '40000'))];

/** Fotogramas sin que pase nada tras los que se da por parado. */
const STALLED = 3000;

class Player extends Game<Order, State> {
  last: Step | null = null;
  constructor(name: string, side: Side, trainer = 0) {
    super(name, ...side, dirA, 'gba-game.ts', String(trainer));
  }
}

/** Gana de un golpe a los dos de enfrente; cae al primero que le den; o no hace nada y aguanta. */
const strong: Mon = { stats: { hp: 300, atk: 900, def: 900, spa: 900, spd: 900, spe: 900 }, moves: [{ id: 57, pp: 15 }] };
const weak: Mon = { hp: 1, maxHp: 45, stats: { hp: 45, atk: 5, def: 5, spa: 5, spd: 5, spe: 5 }, moves: [{ id: 150, pp: 40 }] };
/** Cae él solo en su turno, con Autodestrucción, sin hacer casi nada. */
const bomb: Mon = { ...weak, moves: [{ id: 120, pp: 5 }] };
const tough: Mon = { stats: { hp: 300, atk: 900, def: 900, spa: 900, spd: 900, spe: 900 }, moves: [{ id: 33, pp: 35 }] };
const down: Mon = { hp: 0 };
/** El mismo equipo en los dos, pero no los mismos Pokémon. */
const both = (...mons: Mon[]): [Mon[], Mon[]] => [0x1000, 0x2000].map((base) => mons.map((mon, i) => ({ pid: base + i, ...mon }))) as [Mon[], Mon[]];
const each = (a: Mon[], b: Mon[]): [Mon[], Mon[]] => [both(...a)[0], both(...b)[1]];
const RESERVE: Mon = {};

interface Case {
  /** El primero de la Ruta 102 reta como ese entrenador; sin él, los dos que ven al jugador a la vez. 318 es él mismo, que lleva uno solo. */
  one?: number;
  team?: [Mon[], Mon[]];
  answer?: 'alone';
  /** El combate espera en ese sitio de la historia. */
  at?: PlaceName;
  /** Los dos ante el mismo miembro de la Liga (ADR 0057), y si A ya la ha ganado. */
  league?: { seat: string; cleared?: boolean };
  /** Quién se va a mitad. */
  leaves?: 0 | 1;
  /** La parte de la experiencia para quien no lucha, y el tope, en cada juego. */
  share?: [number, number];
  cap?: [number | null, number | null];
  weaken?: boolean;
  settings?: DuoSettings;
  /** Los rivales, y lo que se cobra. */
  foes?: string[];
  learns?: { moves: number[]; asked?: number };
  evolves?: number;
  /** A gana sin nadie en pie: se queda con 1 PS. */
  fallen?: boolean;
  prize?: number;
  result: DuoOutcome['result'] | null;
}
/** De nivel 60, con lo que hace falta para cualquiera de esos rivales. */
const FIRM: Mon = { ...strong, level: 60, moves: [57, 85, 94, 89].map((id) => ({ id, pp: 40 })) };
const SIDNEY = { at: 'sidney', team: both(FIRM, FIRM), league: { seat: 'league-sidney' } } as const satisfies Partial<Case>;
/** La marca de haber ganado la Liga, y la de haber vencido a Sixto en este intento. */
const [CLEARED, SIDNEY_BEATEN] = [0x864, 0x4fb];
/** Petra, con dos de sus equipos de revancha: especie, nivel y movimientos. */
const ROXANNE_HARD = ['74 55 33.111.88.317, 74 55 33.111.88.317, 299 55 335.106.33.317, 140 55 203.319.72.246, 95 55 201.21.231.328'];
const CASES: Record<string, Case> = {
  ganar: { team: each([strong, RESERVE, RESERVE, RESERVE], [strong, RESERVE]), share: [100, 0], prize: 112, result: 'won' },
  perder: { team: both(weak), result: 'lost' },
  relevo: { team: each([bomb, bomb, bomb], [down, { ...tough, stats: { ...tough.stats!, atk: 20 } }, RESERVE]), result: 'won' },
  'sin-nadie': { one: 616, team: each([bomb], [tough, RESERVE]), fallen: true, result: 'won' },
  uno: { one: 616, team: both(strong, RESERVE), result: 'won' },
  'uno-prestado': { one: 318, team: both(strong), result: 'won' },
  doble: { one: 271, team: both({ ...strong, level: 60 }, RESERVE), result: 'won' },
  solo: { team: both(strong, strong), answer: 'alone', result: null },
  'se-va-a': { team: both(tough, tough), leaves: 0, result: 'void' },
  'se-va-b': { team: both(tough, tough), leaves: 1, result: 'void' },
  'aprende-lleno': {
    team: both({ species: 255, level: 9, exp: 500, ...strong, moves: [57, 10, 45, 116].map((id) => ({ id, pp: 15 })) }, RESERVE),
    learns: { moves: [57, 52, 45, 116], asked: 52 },
    result: 'won',
  },
  'aprende-hueco': { team: both({ species: 255, level: 9, exp: 500, ...strong }, RESERVE), learns: { moves: [57, 52] }, result: 'won' },
  // B no pasa del 20; A, al que no le han puesto tope, sí podría.
  tope: { team: both({ level: 19, exp: 7950, ...strong }, RESERVE), cap: [null, 1], result: 'won' },
  acompanante: { at: 'steven', team: both(FIRM, FIRM, FIRM, RESERVE), result: 'won' },
  'acompanante-perder': { at: 'steven', team: both(weak, weak, weak, RESERVE), result: 'lost' },
  'acompanante-solo': { at: 'steven', team: both(FIRM, FIRM, FIRM, RESERVE), answer: 'alone', result: null },
  'acompanante-se-va-b': { at: 'steven', team: both(FIRM, FIRM, FIRM, RESERVE), leaves: 1, result: 'void' },
  'jefe-hard': {
    one: 265,
    team: both(FIRM, RESERVE),
    settings: { difficulty: 'Hard', bosses: -5, trainers: null },
    foes: ROXANNE_HARD,
    prize: 1500,
    result: 'won',
  },
  'lider-harder': {
    one: 265,
    team: both(FIRM, RESERVE),
    settings: { difficulty: 'Harder', bosses: null, trainers: null },
    foes: ['74 12 33.111.88.317, 74 12 33.111.88.317, 299 15 335.106.33.317, 140 15 10.106.71, 95 15 33.103.20.88, 138 15 132.110.44'],
    prize: 1500,
    result: 'won',
  },
  niveles: {
    team: both(strong, RESERVE),
    settings: { difficulty: 'Harder', bosses: null, trainers: -2 },
    foes: ['265 18 33.81.40, 265 18 33.81.40', '263 18 39.29.28.316, 276 18 45.116.98.17'],
    prize: 112,
    result: 'won',
  },
  'solo-hard': {
    one: 265,
    team: both(FIRM, RESERVE),
    settings: { difficulty: 'Hard', bosses: -5, trainers: null },
    answer: 'alone',
    foes: ROXANNE_HARD,
    result: null,
  },
  'solo-niveles': {
    one: 616,
    team: both(strong, RESERVE),
    settings: { difficulty: 'Normal', bosses: null, trainers: -2 },
    answer: 'alone',
    foes: [Array(4).fill('265 18 33.81.40').join(', ')],
    result: null,
  },
  liga: { ...SIDNEY, result: 'won' },
  'liga-veterano': { ...SIDNEY, league: { seat: 'league-sidney', cleared: true }, result: 'won' },
  'liga-perder': { ...SIDNEY, team: both(weak), result: 'lost' },
  'liga-solo': { ...SIDNEY, answer: 'alone', result: null },
  'liga-corte': { ...SIDNEY, leaves: 0, result: 'void' },
  evoluciona: { team: both({ species: 263, level: 19, exp: 7980, ...strong }, RESERVE), evolves: 264, result: 'won' },
};

/** Lo que cambia un combate cualquiera en la partida, en el primer bloque: dónde está (con el clima y los avisos), el equipo, el dinero, los vistos (dos veces), los personajes, las cuentas y los pasos de la guardería. */
const PLACES = [
  [0x0, 0x497],
  [0x988, 0x9bb],
  [0xa30, 0x126f],
  [0x159c, 0x169b],
  [0x314c, 0x314c],
  [0x3b24, 0x3b57],
];
/** El juego cambia la clave de las cantidades en cada combate, y cuenta pasos. */
const ANYTIME = /^(se ha guardado en otra copia|variable 0x402[ab]:|orden o huecos|tiempo jugado|.* del guardado de antes|.* del segundo bloque)/;
function usual(what: string): boolean {
  const at = /^0x(\w+)(?: a 0x(\w+))? del primer bloque$/.exec(what);
  if (!at) return ANYTIME.test(what);
  const [from, to] = [at[1], at[2] ?? at[1]].map((n) => parseInt(n, 16));
  return PLACES.some(([a, b]) => from >= a && to <= b);
}

/** Los de la sala (xy-room.ts), ante Sixto y, en `-campeona`, ante Plubio: hasta los créditos, la vuelta al mapa y la partida guardada. */
const ROOM = ['sala-liga', 'sala-liga-veterano', 'sala-liga-desde-aqui', 'sala-liga-fuera', 'sala-liga-fuera-perder', 'sala-liga-campeona'];
const WORLD: LeagueWorld = {
  member: { map: 0x1000, seat: 'league-sidney', beaten: SIDNEY_BEATEN },
  champion: { map: 0x1008, room: 0x1004, seat: 'league-wallace', beaten: null },
  cleared: CLEARED,
  hall: 0x100b,
  open: (name, [rom, sav], outDir, where = '') => new Game(name, rom, sav, outDir, 'gba-game.ts', '0', where) as unknown as Game,
};

/** La partida desde la que se prueba, jugada desde cero. */
const walk = ([rom, save]: Side) =>
  new Promise<void>((ok, no) =>
    fork(join(__dirname, '..', 'emerald', 'cli.ts'), [rom, dirname(save), 'camino'], {
      execArgv: process.execArgv,
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    }).on('exit', (code) => (code ? no(new Error(`No se ha podido hacer ${save}`)) : ok())),
  );

async function play(title: string): Promise<void> {
  if (ROOM.includes(title)) return throughTheRoom(title, { a: sides[0], b: sides[1], outDir: dirA }, WORLD);
  if (WILD_ROOM_CASES.includes(title))
    return wildThroughTheRoom(title, { a: sides[0], b: sides[1], outDir: dirA }, { open: WORLD.open, far: WORLD.member.map });
  if (VERSUS_ROOM_CASES.includes(title)) return challengeThroughTheRoom(title, { a: sides[0], b: sides[1], outDir: dirA }, EMERALD);
  if (title in VERSUS_CASES) return playVersus(title, sides, dirA, EVERY, usual);
  if (title in WILD_CASES) return playWild(title, sides, dirA, EVERY, usual);
  const c = CASES[title];
  if (!c)
    throw new Error(
      `No hay caso ${title}. Hay ${[...Object.keys(CASES), ...Object.keys(WILD_CASES), ...Object.keys(VERSUS_CASES), ...ROOM, ...WILD_ROOM_CASES, ...VERSUS_ROOM_CASES].join(', ')}`,
    );
  const games = [new Player('A', sides[0], c.one), new Player('B', sides[1], c.one)];
  const [a, b] = games;
  const each = <T>(f: (g: Player, i: number) => Promise<T>) => Promise.all(games.map(f));
  const log = (what: string) => process.env.LOG && console.log(what);
  try {
    await each((g) => g.ready);
    await each((g, i) =>
      g.ask({ op: 'boot', team: (c.team ?? both(strong))[i], share: c.share?.[i], cap: c.cap?.[i] ?? undefined, at: c.league || i === 0 ? c.at : undefined }),
    );
    await each((g) => g.ask({ op: 'saveGame' }));
    const before = await each((g) => g.state());
    const solo = c.settings && c.answer === 'alone';
    const can = await each((g) => g.ask(solo ? { op: 'solo', settings: c.settings! } : { op: 'expect', partner: true }));
    const levels = await each((g) => g.ask<number>({ op: 'level' }));
    check(
      can.every((x) => x === true),
      `${title}: los dos pueden (${JSON.stringify(can)})`,
    );
    if (c.league?.cleared) await a.ask({ op: 'mark', flag: CLEARED });
    if (c.league) await each((g) => g.ask({ op: 'provoke', who: 'facing' }));
    else await a.ask({ op: 'provoke', who: c.at ? 'steven' : c.one ? 'one' : 'two' });
    let [answered, weakened, left, ended] = [false, false, false, false];
    let [quiet, fought, moved] = [0, 0, 0];
    let [shown, foes] = ['', ''];
    const partySeen = [new Set<string>(), new Set<string>()];
    for (let f = 0; f < LIMIT && f - moved < STALLED && quiet < 200; f += STEP) {
      const turn = Math.floor(f / 24);
      const steps = await each((g) => {
        const fighting = g.last?.battle || g.last?.phase === 'fighting';
        // En el menú del equipo, al siguiente (o es que evoluciona, y la B lo cancela). Fuera del combate, pasar los textos, sin volver a hablar con nadie.
        const key = g.last?.menu && !c.evolves ? ['DOWN', 'A', 'A', 'B'][turn % 4] : g.last?.battle || (fighting && !g.outcomes.length) ? 'A' : 'B';
        return g.ask<Step>({ op: 'step', frames: STEP, keys: f % 24 === 0 && (answered || f > 0) ? [key] : [], packets: g.inbox.splice(0) });
      });
      const packets = steps.flatMap((s) => s.out);
      if (packets.length || steps.some((st, i) => st.phase !== games[i].last?.phase)) moved = f;
      for (const [who, type, data] of packets)
        if (process.env.LOG === '2') log(`  f${f} ${games[who].name} ${type.toString(16)} ${Buffer.from(data, 'base64').toString('hex').slice(0, 160)}`);
      games.forEach((g, i) => {
        if (!left) g.inbox.push(...packets);
        g.last = steps[i];
        if (steps[i].outcome) {
          g.outcomes.push(steps[i].outcome!);
          log(`  f${f} ${g.name} ${JSON.stringify(steps[i].outcome)}`);
        }
        if (steps[i].battle) partySeen[i].add(steps[i].party.replace(/:\d+/g, ''));
      });
      const now = steps.map((s) => `${s.phase} ${s.onField ? 'mapa' : ''}${s.menu ? 'menú' : ''} ${JSON.stringify(s.battle)}`).join(' | ');
      if (now !== shown) moved = f;
      if (now !== shown) log(`f${f} ${(shown = now)}`);
      if (EVERY && f % EVERY === 0) await each((g) => g.ask({ op: 'shot', name: `${title}-${String(f).padStart(5, '0')}-${g.name}` }));
      const retos = steps.map((s) => s.challenge);
      if (c.league && !answered && retos[0] && retos[1]) {
        answered = true;
        log(JSON.stringify(retos));
        check(
          retos.every((r) => r!.seat === c.league!.seat) && retos[0].cleared === c.league.cleared && !retos[1].cleared,
          `${title}: los dos retos dicen que es el mismo miembro de la Liga, y si ya se ha ganado`,
        );
        if (c.answer) await each((g) => g.ask({ op: 'alone' }));
        else {
          const [first, second, lead] = c.league.cleared ? [b, a, retos[1]] : [a, b, retos[0]];
          await first.ask({ op: 'together' });
          await second.ask({ op: 'beside', challenge: lead });
        }
      } else if (!c.league && !answered && steps[0].challenge) {
        answered = true;
        const challenge = steps[0].challenge;
        log(JSON.stringify(challenge));
        if (c.answer) await a.ask({ op: 'alone' });
        else {
          await b.ask({ op: 'join', challenge });
          await a.ask({ op: 'together', settings: c.settings, level: levels[1] });
        }
      }
      if (steps[0].battle?.active) fought++;
      if (fought === 20) foes = steps[0].battle!.foeLevels.join(' / ');
      if (c.weaken && !weakened && fought > 20) {
        weakened = true;
        await a.ask({ op: 'weaken' });
      }
      if (c.leaves !== undefined && !left && fought > 120) {
        left = true;
        await games[1 - c.leaves].ask({ op: 'gone' });
        await games[c.leaves].ask({ op: 'gone' });
      }
      ended ||= c.result ? games.every((g) => g.outcomes.length > 0) : fought > 0 && !steps[0].battle;
      quiet = ended && steps.every((s) => s.phase === 'idle' && !s.busy && !s.battle) ? quiet + STEP : 0;
    }
    check(ended && quiet > 0, `${title}: acaba, y los dos siguen en el mapa`);
    if (c.result)
      check(
        games.every((g) => g.outcomes.length === 1 && g.outcomes[0].result === c.result),
        `${title}: ${games.map((g) => JSON.stringify(g.outcomes)).join(' y ')}`,
      );
    if (c.learns?.asked) {
      const asks = await each((g) => g.ask<DuoMove | null>({ op: 'learn', instead: 1 }));
      check(
        asks.every((ask) => ask?.move === c.learns!.asked),
        `${title}: preguntan por el ${asks.map((ask) => ask?.move).join(' y ')}`,
      );
      await each((g) => g.ask({ op: 'step', frames: 60, keys: [], packets: [] }));
    }
    const after = await each((g) => g.state());
    const text = (s: State) =>
      s.team.map((m) => `${m.species} nv ${m.level} PS ${m.hp}/${m.maxHp} exp ${m.exp} [${m.moves.join('.')}]`).join(', ') + ` · ${s.money} · mapa ${s.at.map}`;
    console.log(`  rivales: ${foes}`);
    games.forEach((g, i) => console.log(`  ${g.name}: ${text(before[i])}\n     ${text(after[i])}`));
    check(
      after.every((s, i) => s.team.map((m) => m.pid).join() === before[i].team.map((m) => m.pid).join()),
      `${title}: cada uno sigue con los suyos`,
    );
    check(
      partySeen.every((seen, i) => {
        // Junto a Máximo, los tres elegidos. Y a solas, el juego cambia el orden al sacar a otro.
        const own = before[i].team.slice(0, c.at === 'steven' && i === 0 ? 3 : 6).map((m) => String(m.pid));
        return [...seen].every((p) => (c.answer || c.league ? p.split(' ').toSorted().join() === own.toSorted().join() : p === own.join(' ')));
      }),
      `${title}: PARTY ha sido siempre el equipo de cada uno ${partySeen.map((s) => [...s].join(' | ')).join(' y ')}`,
    );
    if (c.result === 'won') {
      const prize = after.map((s, i) => s.money - before[i].money);
      check(
        prize.every((p, i) => p > 0 && p === prize[0] && p === games[i].outcomes[0].prize && p === (c.prize ?? p)),
        `${title}: cobran ${prize.join(' y ')}`,
      );
      check(
        after.every((s, i) => s.team[0].exp > before[i].team[0].exp || before[i].team[0].hp <= 1),
        `${title}: ganan experiencia`,
      );
    }
    if (c.result === 'lost')
      check(
        after.every((s, i) => s.money === Math.floor(before[i].money / 2) && s.at.map !== before[i].at.map),
        `${title}: los dos vuelven a curarse, con la mitad del dinero`,
      );
    if (c.result === 'void' && !c.league) check(JSON.stringify(after[1]) === JSON.stringify(before[1]), `${title}: B está como estaba`);
    if (c.share)
      check(
        after.every((s, i) => s.team.slice(1).every((m, k) => m.exp > before[i].team[k + 1].exp === c.share![i] > 0)),
        `${title}: los demás, según el reparto de cada uno`,
      );
    if (c.fallen) check(after[0].team.map((m) => m.hp).join() === '1', `${title}: A gana con 1 PS`);
    if (c.learns)
      check(
        after.every((s) => s.team[0].moves.join() === c.learns!.moves.join()),
        `${title}: saben ${after.map((s) => s.team[0].moves.join()).join(' y ')}`,
      );
    if (c.evolves)
      check(
        after.every((s) => s.team[0].species === c.evolves),
        `${title}: evolucionan`,
      );
    if (c.cap) check(after[1].team[0].exp === 8000 && after[0].team[0].exp > 8000, `${title}: B se queda en el 20 justo, y A no`);
    if (c.league && c.result !== 'lost')
      check((await each((g) => g.ask<boolean>({ op: 'marked', flag: SIDNEY_BEATEN }))).every(Boolean), `${title}: el guion de los dos da a Sixto por vencido`);
    if (c.foes) check(foes.startsWith(c.foes.join(' / ')), `${title}: los rivales son ${foes}`);
    const saves = await each((g) => g.ask<string[]>({ op: 'saveGame' }));
    saves.forEach((changes, i) => {
      log(`  ${games[i].name} guarda: ${changes.join(' · ') || 'nada'}`);
      // Los entrenadores ganados, y la música que pone al verlos, solo en la partida del retado.
      const story = c.at && (c.league || i === 0) ? /^(marca|variable) / : i === 0 ? /^marca 0x[5-8]/ : /^$/;
      const odd = changes.filter((what) => !usual(what) && !story.test(what));
      check(!odd.length, `${title}: en la partida de ${games[i].name} solo cambia lo del combate ${odd.join(' · ')}`);
    });
    await each((g) => g.ask({ op: 'shot', name: `${title}-final-${g.name}` }));
  } finally {
    games.forEach((g) => g.kill());
  }
}
(async () => {
  if (romA !== romB && dirA === dirB) throw new Error('Con dos ROMs, cada una necesita su carpeta');
  for (const side of dirA === dirB ? [sides[0]] : sides) if (!existsSync(side[1])) await walk(side);
  for (const title of option('casos', [...Object.keys(CASES), ...Object.keys(WILD_CASES), ...Object.keys(VERSUS_CASES)].join()).split(',')) await play(title);
})().then(
  () => process.exit(failed() ? 1 : 0),
  (e: Error) => {
    console.error(e.message);
    process.exit(1);
  },
);
