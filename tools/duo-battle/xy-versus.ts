// Los combates entre jugadores de X e Y y de Rubí Omega y Zafiro Alfa (ADR 0058) con dos juegos de verdad. Hace de sala, como `xy.ts`, o usa la de verdad con el panel
// de amigos (`sala-reto…`).
import type { BattleOptions, BattleResult, PlayerStatus, WirePokemon } from '@ss-link/family-pokemon';
import { startLocalServer } from '../../apps/rooms-server/src/node-server';
import type { Order, Seen, State, Step, Team, WirePacket } from './xy-game';
import { check, Game, sameTeam } from './xy-player';
import { inTheRoom, type Side } from './xy-room';

/** Fotogramas entre entregas, y los que se dan a un combate y a quedarse quietos en el mapa después. */
const [STEP, LIMIT, QUIET] = [2, 16_000, 200];
const EVERY = Number(process.env.XY_EVERY ?? 600);
const WAGER = 1000;
const MONEY = 5000;

type Touch = [number, number] | string | null;
/** Lo que hace cada uno desde que su juego le pide algo, un paso cada `BEAT` fotogramas. Se repite hasta que contesta. */
const BEAT = 40;
const FIGHT: Touch[] = [null, [160, 110], null, [80, 60], null, [80, 60], null, null];
/** Al caer el suyo: atrás, por si se ha quedado en otra ficha; el segundo del equipo; y que salga. */
const SWAP: Touch[] = [null, null, 'B', null, [240, 31], null, 'A', null, 'A', null, null];
const FLEE: Touch[] = [null, null, [160, 214], null, null, 'A', null, null];
/** De los paquetes: el juego pide algo (`ask`; con 3 delante, una orden; con 5, a quién saca) y el jugador contesta (`answer`). El bando va en los bits altos. */
const [ASK, ANSWER, WANTS_ORDER, WANTS_SWAP] = [7, 8, 3, 5];

interface Case {
  /** Quién gana de un golpe. El otro lleva a los suyos a 1 PS. */
  winner: 0 | 1;
  exp?: true;
  double?: true;
  /** Quien pierde se rinde en el juego, o se corta la conexión de ese. */
  flees?: true;
  leaves?: 0 | 1;
  /** El de quien gana: evoluciona al subir. */
  team?: Team;
}
const CASES: Record<string, Case> = {
  individual: { winner: 0 },
  'individual-exp': { winner: 1, exp: true },
  doble: { winner: 1, double: true },
  'doble-exp': { winner: 0, double: true, exp: true, team: 'evolves' },
  huir: { winner: 0, flees: true },
  'huir-a': { winner: 1, flees: true },
  corte1: { winner: 0, leaves: 1 },
  // Quien se va es quien ha ganado experiencia: es quien podría perderla.
  'corte1-exp': { winner: 1, leaves: 1, exp: true },
};
export const VERSUS_ROOM_CASES: readonly string[] = ['sala-reto', 'sala-reto-exp', 'sala-reto-hablando'];
export const VERSUS_CASES: readonly string[] = [...Object.keys(CASES), ...VERSUS_ROOM_CASES];

export const versus = (title: string, sides: { a: Side; b: Side; outDir: string }): Promise<void> =>
  VERSUS_ROOM_CASES.includes(title) ? challengeThroughTheRoom(title, sides) : direct(title, sides);

const teamOf = (c: Pick<Case, 'winner' | 'team'>, side: number): Team => (side === c.winner ? (c.team ?? 'strong') : 'weak');
type Outline = Pick<State, 'map' | 'money'> & { at: unknown; team: { id?: unknown; pid?: number; species: number; level: number; hp: number; exp: number }[] };
const outline = (s: Outline) => ({ team: s.team, map: s.map, at: s.at });

/** Lo que tiene que quedar: el dinero, una vez; quien gana, donde estaba; y el equipo como antes, salvo la experiencia. */
export async function settled(
  title: string,
  games: { name: string; state(): Promise<Outline> }[],
  before: Outline[],
  results: (BattleResult | null)[],
  { wager, exp, evolves }: { wager: number; exp: boolean; evolves?: boolean },
  winner: 0 | 1,
) {
  const after = await Promise.all(games.map((g) => g.state()));
  check(results.join() === [0, 1].map((i) => (i === winner ? 'won' : 'lost')).join(), `${title}: el resultado es ${results.join(' y ')}`);
  for (const [i, g] of games.entries()) {
    const [was, now, won] = [before[i], after[i], i === winner];
    console.log(
      `  ${g.name} dinero ${was.money} → ${now.money}, mapa ${was.map} → ${now.map}, equipo ${was.team.map((m) => `${m.species} ${m.level} ${m.hp}`)} → ${now.team.map((m) => `${m.species} ${m.level} ${m.hp}`)}, experiencia +${now.team.map((m, n) => m.exp - was.team[n].exp)}`,
    );
    check(sameTeam(was, now), `${title}: ${g.name} sigue con los mismos, en el mismo orden`);
    check(now.money - was.money === (won ? wager : -wager), `${title}: ${g.name} ${won ? 'cobra' : 'paga'} la apuesta una vez`);
    check(JSON.stringify([now.map, now.at]) === JSON.stringify([was.map, was.at]), `${title}: ${g.name} sigue donde estaba`);
    if (exp && won) {
      check(now.team[0].exp > was.team[0].exp && now.team[0].level > was.team[0].level, `${title}: ${g.name} sube de nivel`);
      if (evolves) check(now.team[0].species !== was.team[0].species, `${title}: y evoluciona`);
    } else {
      const same = JSON.stringify(outline(now)) === JSON.stringify(outline(was));
      check(same, `${title}: el equipo de ${g.name} está como estaba`);
      if (!same) console.log(`    antes   ${JSON.stringify(outline(was))}\n    después ${JSON.stringify(outline(now))}`);
    }
  }
}

async function direct(title: string, { a: sideA, b: sideB, outDir }: { a: Side; b: Side; outDir: string }): Promise<void> {
  const c = CASES[title];
  const games = [new Game('A', ...sideA, outDir), new Game('B', ...sideB, outDir)];
  const each = <T>(f: (g: Game, i: number) => Promise<T>) => Promise.all(games.map(f));
  const shots = (name: string) => each((g) => g.ask({ op: 'shot', name: `${title}-${name}-${g.name}` }));
  const loser = 1 - c.winner;
  try {
    await each((g) => g.ready);
    await each((g, i) => g.ask({ op: 'boot', team: teamOf(c, i), size: 2 }));
    await games[1].ask({ op: 'stranger' });
    await each((g) => g.ask({ op: 'money', value: MONEY }));
    await each((g) => g.ask({ op: 'saveGame' }));
    await each((g) => g.ask({ op: 'expect', partner: true }));
    await each((g) => g.ask<PlayerStatus>({ op: 'status' }));
    await each((g) => g.ask({ op: 'step', frames: 20, keys: [], packets: [] }));
    const before = await each((g) => g.state());
    const can = await each((g) => g.ask<PlayerStatus>({ op: 'status' }));
    check(
      can.every((s) => s.busy === null && s.rules === can[0].rules && s.money === MONEY && s.fighters === 2),
      `${title}: los dos pueden (${JSON.stringify(can)})`,
    );
    const teams = await each((g) => g.ask<WirePokemon[]>({ op: 'reserve' }));
    await each((g) => g.ask({ op: 'step', frames: 60, keys: [], packets: [] }));
    const options: BattleOptions = { wager: WAGER, exp: c.exp ?? false, double: c.double ?? false };
    const begun = await each((g, i) => g.ask<boolean>({ op: 'versus', side: i as 0 | 1, options, team: teams[1 - i] }));
    check(begun.every(Boolean), `${title}: el combate se prepara`);

    /** Qué hace cada uno, y desde cuándo. */
    const doing: ({ since: number; plan: Touch[] } | null)[] = [null, null];
    const results: (BattleResult | null)[] = [null, null];
    let [f, quiet, orders, left] = [0, 0, 0, false];
    for (; f < LIMIT && quiet <= QUIET; f += STEP) {
      const steps = await each((g, i) => {
        const now = doing[i];
        // Entre órdenes, pasar los textos: con la A, que la B anula una evolución.
        let touch: Touch = f % 24 < 4 ? (results[i] ? 'B' : 'A') : null;
        if (now && !results[i]) {
          const beat = Math.floor((f - now.since) / BEAT);
          touch = (f - now.since) % BEAT < 4 ? now.plan[beat % now.plan.length] : null;
        }
        const packets = g.inbox.splice(0);
        return g.ask<Step>({
          op: 'step',
          frames: STEP,
          packets,
          keys: typeof touch === 'string' ? [touch] : [],
          ...(Array.isArray(touch) ? { tap: touch } : {}),
        });
      });
      const packets: WirePacket[] = steps.flatMap((s) => s.out);
      if (!left) for (const g of games) g.inbox.push(...packets);
      for (const [from, type, data] of packets) {
        const raw = Buffer.from(data, 'base64');
        if (process.env.XY_LOG)
          console.log(`  f${f} ${games[from].name} manda ${type.toString(16)}, ${raw.length} bytes: ${raw.subarray(0, 12).toString('hex')}`);
        const side = (type >> 4) - 1;
        if ((type & 15) === ASK && side in doing) {
          if (raw[0] === WANTS_ORDER) {
            doing[side] = { since: f, plan: c.flees && side === loser ? FLEE : FIGHT };
            orders++;
          } else if (raw[0] === WANTS_SWAP) doing[side] = { since: f, plan: SWAP };
        }
        if ((type & 15) === ANSWER) doing[from] = null;
      }
      for (const [i, g] of games.entries()) {
        if (steps[i].outcome) check(false, `${title}: ${g.name} da un resultado de combate en pareja`);
        if (steps[i].versus === results[i]) continue;
        results[i] = steps[i].versus;
        console.log(`  f${f} ${g.name}: ${results[i]}`);
      }
      // En el segundo turno, con algo ya caído si es con experiencia.
      if (c.leaves !== undefined && !left && orders >= (c.exp && !c.double ? 3 : 2) && f % 200 === 0) {
        left = true;
        await shots('antes-de-irse');
        for (const g of games) g.inbox.length = 0;
        await each((g, i) => g.ask({ op: i === c.leaves ? 'surrender' : 'left' }));
      }
      if (f % EVERY === 0) await shots(String(f).padStart(5, '0'));
      quiet = results.every(Boolean) && steps.every((s) => s.phase === 'idle' && !s.busy) ? quiet + STEP : 0;
    }
    await shots('final');
    check(quiet > QUIET, `${title}: los dos acaban libres en el mapa (f${f})`);
    // Quien se va pierde, aunque fuera ganando.
    const winner = (c.leaves === undefined ? c.winner : 1 - c.leaves) as 0 | 1;
    if (c.leaves !== undefined && c.exp) {
      const after = await each((g) => g.state());
      check(after[c.winner].team[0].exp > before[c.winner].team[0].exp, `${title}: ${games[c.winner].name} conserva la experiencia`);
      check(after[c.winner].money === MONEY - WAGER && after[loser].money === MONEY + WAGER, `${title}: la apuesta la paga quien se va`);
      check(results.join() === 'won,lost', `${title}: el resultado es ${results.join(' y ')}`);
    } else await settled(title, games, before, results, { wager: WAGER, exp: c.exp ?? false, evolves: c.team === 'evolves' }, winner);
    const changes = await each((g) => g.ask<string[]>({ op: 'saveGame' }));
    changes.forEach((list, i) => console.log(`  ${games[i].name} guarda: ${list.join('; ') || 'nada'}`));
    // Otro reto se puede pedir.
    const again = await each((g) => g.ask<PlayerStatus>({ op: 'status' }));
    check(
      again.every((s) => s.busy === null),
      `${title}: y los dos pueden volver a combatir`,
    );
  } finally {
    games.forEach((g) => g.kill());
  }
}

/** Lo de un juego: cómo se abre, con qué equipo, y qué botones toca en cada vuelta, sabiendo solo lo que dijo el juego en la anterior. */
export interface VersusWorld {
  open(name: string, side: Side, outDir: string): Game;
  boot(side: 0 | 1): Order;
  press(turn: number, last: Step | null): Touch;
}
// Aquí los paquetes no pasan por la herramienta, así que no se sabe qué pide el juego: las dos cosas, una tras otra.
// Con otro `B` en medio: al pedir relevo, lo de la orden toca al que ha caído, y hay que salir del aviso y de su ficha.
const BLIND: Touch[] = [...FIGHT, 'B', null, ...SWAP];
const KALOS: VersusWorld = {
  open: (name, side, outDir) => new Game(name, ...side, outDir),
  boot: (side) => ({ op: 'boot', team: side === 0 ? 'strong' : 'weak', size: 2 }),
  press: (turn) => BLIND[turn % BLIND.length],
};

/** Con el panel de amigos y la sala. `-hablando`: el reto sale de pulsar A ante el amigo en el mapa. */
export async function challengeThroughTheRoom(
  title: string,
  { a: sideA, b: sideB, outDir }: { a: Side; b: Side; outDir: string },
  world: VersusWorld = KALOS,
): Promise<void> {
  const [exp, talking] = [title.endsWith('-exp'), title.endsWith('-hablando')];
  const server = await startLocalServer();
  const games: [Game, Game] = [world.open('A', sideA, outDir), world.open('B', sideB, outDir)];
  const [a, b] = games;
  const { each, shots, friend, seen, click, step, until, frames } = inTheRoom(title, games);
  const dialog = async (g: Game) => (await seen(g)).panel?.dialog;
  try {
    await each((g) => g.ready);
    await each((g, i) => g.ask(world.boot(i as 0 | 1)));
    await b.ask({ op: 'stranger' });
    await each((g) => g.ask({ op: 'money', value: MONEY }));
    if (talking) for (let i = 0; i < 20; i++) await b.ask({ op: 'step', frames: 4, keys: i < 4 ? ['DOWN'] : [], packets: [] });
    await each((g, i) => g.ask({ op: 'app', url: server.url, name: ['Ana', 'Leo'][i], onMap: talking }));
    const before = await each((g) => g.state()); // Esmeralda los lleva antes a la hierba
    await each((g) => g.ask({ op: 'enter', code: 'PRUEBA' }));
    await until(async () => (await each(friend)).every((x) => x?.challenge && !x.challenge.reason), 'los dos se ven en la sala, y se pueden retar');
    const leo = (await friend(a))!.id;
    if (talking) {
      console.log(`  A en ${JSON.stringify(before[0].at)}, B en ${JSON.stringify(before[1].at)}`);
      await step((g) => (g === a ? ['DOWN'] : []), 4); // solo se gira
      await step(undefined, 60);
      check(JSON.stringify((await a.state()).at) === JSON.stringify(before[0].at), `${title}: A se gira hacia B sin moverse`);
      for (let i = 0; i < 30 && (await dialog(a))?.step !== 'menu'; i++) {
        await step((g) => (g === a ? ['A'] : []), 4);
        await step(undefined, 60);
      }
      check((await dialog(a))?.step === 'menu', `${title}: al pulsar A ante el amigo se abre el menú`);
      await shots('menu');
    }
    await click(a, { t: 'challenge-open', id: leo });
    await step(undefined, 30);
    await click(a, { t: 'challenge-send', id: leo, options: { wager: WAGER, exp, double: false } });
    await until(async () => (await dialog(b))?.step === 'incoming', 'a B le llega el reto');
    const asked = await dialog(b);
    if (asked?.step === 'incoming') await click(b, { t: 'challenge-answer', token: asked.token, yes: true });
    await until(async () => (await each(dialog)).every((d) => d?.step === 'fighting'), 'empieza');
    const results: (BattleResult | null)[] = [null, null];
    const end = frames() + LIMIT;
    let last: (Step | null)[] = [null, null];
    for (let n = 0; frames() < end && !results.every(Boolean); n++) {
      const steps = await each((g, i) => {
        const touch = world.press(n, last[i]);
        const held = Array.isArray(touch) ? { keys: [], tap: touch } : { keys: touch ? [touch] : [] };
        return g.ask<Step>({ op: 'step', frames: 4, packets: [], ...held });
      });
      steps.forEach((s, i) => (results[i] ??= s.versus));
      last = await step(undefined, BEAT - 4);
      if (n % 30 === 0) await shots(String(frames()).padStart(5, '0'));
    }
    let quiet = 0;
    // El último toque puede abrir algo de la pantalla de abajo, como el mapa de Rubí Omega: con B se cierra.
    let busy = [false, false];
    for (let i = 0; i < 1000 && quiet <= QUIET; i++) {
      const steps = await step((g) => (i % 6 === 0 && (g.phase !== 'idle' || busy[games.indexOf(g as Game)]) ? ['B'] : []));
      busy = steps.map((s) => s.busy);
      quiet = steps.every((s) => s.phase === 'idle' && !s.busy) ? quiet + STEP * 2 : 0;
    }
    await shots('final');
    check(quiet > QUIET, `${title}: los dos acaban libres en el mapa (f${frames()})`);
    await settled(title, games, before, results, { wager: WAGER, exp }, 0);
    const now = await each((g) => g.ask<Seen>({ op: 'panel' }));
    now.forEach(({ news, busiest }, i) =>
      console.log(`  ${games[i].name}: «${news.join('» «')}», ${JSON.stringify(now[i].panel?.dialog)}, ${busiest} mensajes en el segundo de más`),
    );
    check(
      now.every(({ busiest }) => busiest <= 40),
      `${title}: nadie pasa del límite del servidor`,
    );
  } finally {
    games.forEach((g) => g.kill());
    await server.close();
  }
}
