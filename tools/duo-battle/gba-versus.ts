// Los combates entre jugadores de Pokémon Esmeralda (ADR 0058), con los dos juegos de gba.ts: se reta, se lucha con los menús de cada
// juego y se mira que la apuesta cambie de manos una sola vez y que todo lo demás quede como estaba.
import type { BattleOptions, BattleResult, PlayerStatus, WirePokemon } from '@ss-link/family-pokemon';
import type { Mon, Order, State, Step } from './gba-game';
import type { Order as AnyOrder, Step as AnyStep } from './xy-game';
import { check, Game } from './xy-player';
import type { Side } from './xy-room';
import { settled, type VersusWorld } from './xy-versus';

interface VersusCase {
  /** Quién gana de un golpe. El otro lleva a los suyos a 1 PS. */
  winner: 0 | 1;
  exp?: true;
  double?: true;
  /** Quien pierde huye en el juego: se rinde. O se va, con el panel o sin conexión. */
  flees?: true;
  leaves?: 0 | 1;
  /** El de quien gana evoluciona al subir. */
  evolves?: true;
  /** Cada uno lleva a uno con Explosión: caen los dos a la vez, y nadie paga. */
  draw?: true;
}
export const VERSUS_CASES: Record<string, VersusCase> = {
  individual: { winner: 0 },
  'individual-exp': { winner: 1, exp: true },
  doble: { winner: 1, double: true },
  'doble-exp': { winner: 0, double: true, exp: true, evolves: true },
  huir: { winner: 0, flees: true },
  'huir-a': { winner: 1, flees: true },
  corte1: { winner: 0, leaves: 1 },
  // Quien se va es quien ha ganado experiencia: es quien podría perderla.
  'corte1-exp': { winner: 1, leaves: 1, exp: true },
  empate: { winner: 0, draw: true },
};

const [WAGER, MONEY] = [1000, 5000];
const [STEP, LIMIT, QUIET, STALLED] = [8, 30_000, 200, 4000];
const [SURF, SPLASH, EXPLOSION] = [57, 150, 153];
/** A punto de subir al 21, o al 20, que es cuando evoluciona. */
const strong = (evolves = false): Mon => ({
  level: evolves ? 19 : 20,
  exp: (evolves ? 20 : 21) ** 3 - 20,
  stats: { hp: 300, atk: 900, def: 900, spa: 900, spd: 900, spe: 900 },
  moves: [{ id: SURF, pp: 15 }],
});
const weak: Mon = { hp: 1, maxHp: 45, stats: { hp: 45, atk: 5, def: 5, spa: 5, spd: 5, spe: 5 }, moves: [{ id: SPLASH, pp: 40 }] };
const bomb: Mon = { ...weak, moves: [{ id: EXPLOSION, pp: 5 }] };
const team = (mon: Mon, side: number): Mon[] => [1, 2].map((i) => ({ ...mon, pid: 0x1000 * (side + 1) + i }));

/** La tecla de ahora. En el menú del equipo, sale el segundo; la pantalla de una evolución también parece un menú, y la B la anula. */
function press(turn: number, now: Pick<Step, 'asks' | 'cursor' | 'menu' | 'versus'> | null, { flees = false, evolves = false } = {}): string {
  if (!now || now.versus) return 'B';
  if (now.menu && !evolves) return ['DOWN', 'A', 'A', 'B'][turn % 4];
  const to = now.asks === 'action' ? (flees ? 3 : 0) : now.asks === 'move' ? 0 : null;
  if (to === null) return 'A'; // pasar los textos: con la B se anularía una evolución
  if ((to & 1) !== (now.cursor & 1)) return to & 1 ? 'RIGHT' : 'LEFT';
  if ((to & 2) !== (now.cursor & 2)) return to & 2 ? 'DOWN' : 'UP';
  return 'A';
}

/** Para los de la sala (xy-versus.ts). */
export const EMERALD: VersusWorld = {
  open: (name, [rom, sav], outDir) => new Game(name, rom, sav, outDir, 'gba-game.ts') as unknown as Game,
  boot: (side) => ({ op: 'boot', team: team(side === 0 ? strong() : weak, side) }) as unknown as AnyOrder,
  press: (turn, last: AnyStep | null) => press(turn, last as unknown as Step | null),
};

/** `usual`: lo que cambia un combate cualquiera en la partida. */
export async function playVersus(title: string, sides: [Side, Side], outDir: string, every: number, usual: (what: string) => boolean): Promise<void> {
  const c = VERSUS_CASES[title];
  const games = sides.map(([rom, sav], i) => new Game<Order, State>('AB'[i], rom, sav, outDir, 'gba-game.ts'));
  const each = <T>(f: (g: Game<Order, State>, i: number) => Promise<T>) => Promise.all(games.map(f));
  const shots = (name: string) => each((g) => g.ask({ op: 'shot', name: `${title}-${name}-${g.name}` }));
  const log = (what: string) => process.env.LOG && console.log(what);
  try {
    await each((g) => g.ready);
    await games[1].ask({ op: 'stranger' });
    await each((g, i) => g.ask({ op: 'boot', team: c.draw ? team(bomb, i).slice(1) : team(i === c.winner ? strong(c.evolves) : weak, i) }));
    await each((g) => g.ask({ op: 'money', value: MONEY }));
    await each((g) => g.ask({ op: 'saveGame' }));
    await each((g) => g.ask<PlayerStatus>({ op: 'status' }));
    await each((g) => g.ask({ op: 'step', frames: 80, keys: [], packets: [] }));
    const before = await each((g) => g.state());
    const can = await each((g) => g.ask<PlayerStatus>({ op: 'status' }));
    check(
      can.every((s) => s.busy === null && s.rules === 'emerald' && s.money === MONEY && s.fighters === (c.draw ? 1 : 2)),
      `${title}: los dos pueden (${JSON.stringify(can)})`,
    );
    const teams = await each((g) => g.ask<WirePokemon[]>({ op: 'reserve' }));
    await each((g) => g.ask({ op: 'step', frames: 60, keys: ['LEFT'], packets: [] }));
    const held = await each((g) => g.state());
    check(JSON.stringify(held.map((s) => s.at)) === JSON.stringify(before.map((s) => s.at)), `${title}: reservados, nadie se mueve`);
    const options: BattleOptions = { wager: WAGER, exp: c.exp ?? false, double: c.double ?? false };
    const begun = await each((g, i) => g.ask<boolean>({ op: 'versus', side: i as 0 | 1, options, team: teams[1 - i] }));
    check(begun.every(Boolean), `${title}: el combate se prepara`);

    const last: (Step | null)[] = [null, null];
    /** Cuántas veces le han preguntado qué hace. */
    const turns = [0, 0];
    let [f, quiet, moved, left, shown, n] = [0, 0, 0, false, '', 0];
    for (; f < LIMIT && f - moved < STALLED && quiet < QUIET; f += STEP) {
      const steps = await each((g, i) =>
        g.ask<Step>({
          op: 'step',
          frames: STEP,
          keys: f % 24 === 0 ? [press(f / 24, last[i], { flees: c.flees && i !== c.winner, evolves: c.evolves })] : [],
          packets: g.inbox.splice(0),
        }),
      );
      const packets = steps.flatMap((s) => s.out);
      if (!left) for (const g of games) g.inbox.push(...packets);
      if (process.env.LOG === '2')
        for (const [who, type, data] of packets)
          console.log(`  f${f} ${games[who].name} ${type.toString(16)} ${Buffer.from(data, 'base64').toString('hex').slice(0, 160)}`);
      steps.forEach((s, i) => {
        if (s.asks === 'action' && last[i]?.asks !== 'action') turns[i]++;
        if (s.outcome) check(false, `${title}: ${games[i].name} da un resultado de combate en pareja`);
        if (s.battle && s.phase !== 'idle') check(false, `${title}: BATTLE enseña el combate en ${games[i].name}`);
        last[i] = s;
      });
      const now = steps.map((s) => `${s.phase} ${s.onField ? 'mapa' : ''}${s.menu ? 'menú' : ''} ${s.asks ?? ''} ${s.versus ?? ''}`).join(' | ');
      if (now !== shown) {
        moved = f;
        log(`f${f} ${(shown = now)}`);
      }
      if (every && f % every === 0) await shots(String(n++).padStart(3, '0'));
      // En el segundo turno: con experiencia, ya ha caído uno.
      if (c.leaves !== undefined && !left && turns.every((t) => t >= 2)) {
        left = true;
        for (const g of games) g.inbox.length = 0;
        await each((g, i) => g.ask({ op: i === c.leaves ? 'surrender' : 'left' }));
      }
      quiet = steps.every((s) => s.versus && s.phase === 'idle' && !s.busy) ? quiet + STEP : 0;
    }
    await shots('final');
    check(quiet >= QUIET, `${title}: los dos acaban libres en el mapa (f${f})`);
    const results: (BattleResult | null)[] = last.map((s) => s?.versus ?? null);
    const after = await each((g) => g.state());
    if (c.leaves !== undefined && c.exp) {
      // Quien se va pierde, aunque fuera ganando.
      check(after[c.winner].team[0].exp > before[c.winner].team[0].exp, `${title}: ${games[c.winner].name} conserva la experiencia`);
      check(after[c.winner].money === MONEY - WAGER && after[1 - c.winner].money === MONEY + WAGER, `${title}: la apuesta la paga quien se va`);
      check(results.join() === 'won,lost', `${title}: el resultado es ${results.join(' y ')}`);
    } else if (c.draw) {
      check(results.join() === 'draw,draw', `${title}: el resultado es ${results.join(' y ')}`);
      check(JSON.stringify(after) === JSON.stringify(before), `${title}: los dos siguen como estaban, con su dinero`);
    } else await settled(title, games, before, results, { wager: WAGER, exp: c.exp ?? false, evolves: c.evolves }, c.winner);
    const saves = await each((g) => g.ask<string[]>({ op: 'saveGame' }));
    saves.forEach((changes, i) => {
      log(`  ${games[i].name} guarda: ${changes.join(' · ') || 'nada'}`);
      const odd = changes.filter((what) => !usual(what));
      check(!odd.length, `${title}: en la partida de ${games[i].name} solo cambia lo del combate ${odd.join(' · ')}`);
    });
    const again = await each((g) => g.ask<PlayerStatus>({ op: 'status' }));
    check(
      again.every((s) => s.busy === null),
      `${title}: y los dos pueden volver a combatir`,
    );
  } catch (err) {
    await each((g) => g.ask({ op: 'shot', name: `${title}-parado-${g.name}` }).catch(() => {}));
    throw err;
  } finally {
    games.forEach((g) => g.kill());
  }
}
