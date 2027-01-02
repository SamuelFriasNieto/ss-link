// Los combates en pareja de Pokémon Esmeralda (ADR 0038), con dos juegos de verdad, cada uno en su proceso, y el motor de la app. Aquí se
// hace de jugadores y de sala: los paquetes de los dos llegan a los dos en el mismo orden.
// Uso (desde la raíz): pnpm --filter @ss-link/tools duo-gba -- <rom de quien reta> <rom del otro> <carpeta con entrenador.sav> [la del otro] [--casos=ganar,perder…] [--cada=600]
import type { DuoMove, DuoOutcome, DuoSettings } from '@ss-link/family-pokemon';
import { type ChildProcess, fork } from 'node:child_process';
import { join, resolve } from 'node:path';
import type { Mon, Order, State, Step, WirePacket } from './gba-game';

const from = process.env.INIT_CWD ?? process.cwd();
const all = process.argv.slice(2).filter((a) => a !== '--');
const [romA, romB, dirA, dirB = dirA] = all.filter((a) => !a.startsWith('--')).map((a) => resolve(from, a));
const option = (name: string, or: string) => all.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or;
const EVERY = Number(option('cada', '0'));
const [STEP, LIMIT] = [8, Number(option('hasta', '40000'))];

/** Fotogramas sin que pase nada tras los que se da por parado. */
const STALLED = 3000;

let failures = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failures++;
  console.log(`${ok ? 'bien' : 'MAL '} ${what}`);
};

class Game {
  private readonly child: ChildProcess;
  private next = 0;
  private readonly wait = new Map<number, { ok(v: never): void; no(e: Error): void }>();
  readonly ready: Promise<unknown>;
  inbox: WirePacket[] = [];
  outcomes: DuoOutcome[] = [];
  last: Step | null = null;
  constructor(
    readonly name: string,
    rom: string,
    swap = 0,
  ) {
    this.child = fork(join(__dirname, 'gba-game.ts'), [rom, name === 'A' ? dirA : dirB, 'entrenador.sav', String(swap)], {
      execArgv: process.execArgv,
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    this.ready = new Promise((ok, no) => this.wait.set(0, { ok: ok as never, no }));
    this.child.on('message', (a: { id: number; result?: unknown; error?: string }) => {
      const w = this.wait.get(a.id);
      this.wait.delete(a.id);
      if (a.error) w?.no(new Error(`${name}: ${a.error}`));
      else w?.ok(a.result as never);
    });
    this.child.on('exit', (code) => this.wait.forEach((w) => w.no(new Error(`${name} se ha cerrado (${code})`))));
  }
  ask<T = unknown>(order: Order): Promise<T> {
    const id = ++this.next;
    return new Promise<T>((ok, no) => {
      this.wait.set(id, { ok: ok as never, no });
      this.child.send({ id, order });
    });
  }
  state = () => this.ask<State>({ op: 'state' });
  kill = () => this.child.kill();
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
  /** Un entrenador en el sitio del primero de la Ruta 102; sin él, los dos que ven al jugador a la vez. 318 es él mismo, que lleva uno solo. */
  one?: number;
  team?: [Mon[], Mon[]];
  answer?: 'alone';
  /** Quién se va a mitad. */
  leaves?: 0 | 1;
  /** La parte de la experiencia para quien no lucha, y el tope, en cada juego. */
  share?: [number, number];
  cap?: [number, number];
  weaken?: boolean;
  settings?: DuoSettings;
  foes?: string[];
  learns?: { moves: number[]; asked?: number };
  evolves?: number;
  /** A gana sin nadie en pie: se queda con 1 PS. */
  fallen?: boolean;
  prize?: number;
  result: DuoOutcome['result'] | null;
}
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

async function play(title: string): Promise<void> {
  const c = CASES[title];
  const games = [new Game('A', romA, c.one), new Game('B', romB, c.one)];
  const [a, b] = games;
  const each = <T>(f: (g: Game, i: number) => Promise<T>) => Promise.all(games.map(f));
  const log = (what: string) => process.env.LOG && console.log(what);
  try {
    await each((g) => g.ready);
    await each((g, i) => g.ask({ op: 'boot', team: (c.team ?? both(strong))[i], share: c.share?.[i], cap: c.cap?.[i] }));
    await each((g) => g.ask({ op: 'saveGame' }));
    const before = await each((g) => g.state());
    const solo = c.settings && c.answer === 'alone';
    const can = await each((g) => g.ask(solo ? { op: 'solo', settings: c.settings! } : { op: 'expect', partner: true }));
    const levels = await each((g) => g.ask<number>({ op: 'level' }));
    check(
      can.every((x) => x === true),
      `${title}: los dos pueden (${JSON.stringify(can)})`,
    );
    await a.ask({ op: 'provoke', who: c.one ? 'one' : 'two' });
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
      if (!answered && steps[0].challenge) {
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
      quiet = ended && steps.every((s) => s.phase === 'idle' && s.onField && !s.battle) ? quiet + STEP : 0;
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
      partySeen.every((seen, i) => [...seen].every((p) => p === before[i].team.map((m) => m.pid).join(' '))),
      `${title}: PARTY ha sido siempre el equipo de cada uno`,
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
    if (c.result === 'void') check(JSON.stringify(after[1]) === JSON.stringify(before[1]), `${title}: B está como estaba`);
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
    if (c.foes) check(foes.startsWith(c.foes.join(' / ')), `${title}: los rivales son ${foes}`);
    const saves = await each((g) => g.ask<string[]>({ op: 'saveGame' }));
    saves.forEach((changes, i) => {
      log(`  ${games[i].name} guarda: ${changes.join(' · ') || 'nada'}`);
      // Los entrenadores ganados, y la música que pone al verlos, solo en la partida del retado.
      const odd = changes.filter((what) => !usual(what) && !(i === 0 && /^marca 0x([5-8])/.test(what)));
      check(!odd.length, `${title}: en la partida de ${games[i].name} solo cambia lo del combate ${odd.join(' · ')}`);
    });
    await each((g) => g.ask({ op: 'shot', name: `${title}-final-${g.name}` }));
  } finally {
    games.forEach((g) => g.kill());
  }
}
(async () => {
  for (const title of option('casos', Object.keys(CASES).join()).split(',')) await play(title);
})().then(
  () => process.exit(failures ? 1 : 0),
  (e: Error) => {
    console.error(e.message);
    process.exit(1);
  },
);
