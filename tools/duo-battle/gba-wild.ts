// Los salvajes en pareja de Pokémon Esmeralda (ADR 0050), con los dos juegos de gba.ts: A y B en la hierba de la Ruta 102. Se lucha con
// los menús del juego, mirando lo que pregunta y por dónde va el cursor.
import { existsSync } from 'node:fs';
import type { Catches, Mon, Order, State, Step } from './gba-game';
import { check, Game } from './xy-player';
import type { Side } from './xy-room';

type Turn = 'fight' | 'ball' | 'run' | 'wait';
interface WildCase {
  /** Lo que hace cada uno en cada turno; el último se repite. `fight`, el primer ataque; `wait`, el segundo, que no hace nada. */
  turns: [Turn[], Turn[]];
  /** Quién captura. */
  catches?: 0 | 1;
  /** Los dos encuentran a la vez, y B anula los suyos. */
  both?: true;
  /** Quién se va a mitad. */
  leaves?: 0 | 1;
  /** B lleva el equipo lleno. */
  full?: true;
  /** Con un ataque que solo da al de enfrente. */
  single?: true;
  weak?: true;
  result: 'won' | 'lost' | 'void';
}
export const WILD_CASES: Record<string, WildCase> = {
  salvaje: { turns: [['fight'], ['fight']], result: 'won' },
  'salvaje-huir': { turns: [['run'], ['wait']], result: 'won' },
  'salvaje-huir-b': { turns: [['wait'], ['run']], result: 'won' },
  'salvaje-perder': { turns: [['wait'], ['wait']], weak: true, result: 'lost' },
  'salvaje-capturar': { turns: [['ball'], ['ball']], catches: 0, result: 'won' },
  'salvaje-capturar-b': { turns: [['wait'], ['ball']], catches: 1, result: 'won' },
  'salvaje-capturar-segundo': { turns: [['fight', 'ball'], ['wait']], single: true, catches: 0, result: 'won' },
  'salvaje-capturar-lleno': { turns: [['wait'], ['ball']], full: true, catches: 1, result: 'won' },
  'salvaje-anular': { turns: [['fight'], ['fight']], both: true, result: 'won' },
  'salvaje-corte': { turns: [['wait'], ['wait']], leaves: 1, result: 'void' },
  'salvaje-corte-a': { turns: [['wait'], ['wait']], leaves: 0, result: 'void' },
};

const MASTER_BALL = 1;
const BALLS = 5;
/** Surf o Placaje, y Salpicadura, que no hace nada. */
const [SURF, TACKLE, SPLASH] = [57, 33, 150];
const [STEP, LIMIT, QUIET] = [8, 30_000, 200];
/** En el menú de lo que se hace, el cursor de cada cosa. */
const PLACE = { fight: 0, wait: 0, ball: 1, run: 3 } as const;

export class WildPlayer extends Game<Order, State> {
  last: Step | null = null;
  private asked: Step['asks'] = null;
  /** Por qué turno va. */
  turn = -1;
  constructor(name: string, side: Side, outDir: string) {
    super(name, ...side, outDir, 'gba-game.ts');
  }

  /** La tecla de ahora. */
  key(turns: readonly Turn[]): string {
    const now = this.last;
    if (!now?.battle) return 'B';
    if (now.asks === 'action' && this.asked !== 'action') this.turn++;
    this.asked = now.asks ?? (now.menu ? this.asked : null);
    const wants = turns[Math.min(Math.max(this.turn, 0), turns.length - 1)];
    if (now.menu) {
      if (now.phase !== 'fighting') return 'B'; // la ficha de la Pokédex o el mote
      return wants === 'ball' && !now.onBalls ? 'RIGHT' : 'A';
    }
    const to = now.asks === 'action' ? PLACE[wants] : now.asks === 'move' ? (wants === 'wait' ? 1 : 0) : null;
    if (to === null) return 'B';
    if ((to & 1) !== (now.cursor & 1)) return to & 1 ? 'RIGHT' : 'LEFT';
    if ((to & 2) !== (now.cursor & 2)) return to & 2 ? 'DOWN' : 'UP';
    return 'A';
  }
}

/** El juego cuenta los salvajes de cada día, y al cambiar de mapa apunta cómo es el rival, que depende de si se es chico o chica; y al capturar cambian las Balls, las cajas y el programa de la tele que lo cuenta (el 24). */
const DAILY = /^variable 0x40(e7|10):/;
const USUAL = /^objeto 1 \(Poké Ball\)|^orden o huecos de Poké Ball|, de las cajas$|^0x2b[234]\w( a 0x2b[234]\w)? del primer bloque$/;

/** `usual`: lo que cambia un combate cualquiera en la partida. */
export async function playWild(title: string, sides: [Side, Side], outDir: string, every: number, usual: (what: string) => boolean): Promise<void> {
  const c = WILD_CASES[title];
  if (!sides.every(([, sav]) => existsSync(sav))) throw new Error('Faltan las partidas');
  const games = sides.map((side, i) => new WildPlayer('AB'[i], side, outDir)) as [WildPlayer, WildPlayer];
  const [a, b] = games;
  const each = <T>(f: (g: WildPlayer, i: number) => Promise<T>) => Promise.all(games.map(f));
  const log = (what: string) => process.env.LOG && console.log(what);
  const mon = (pid: number): Mon => {
    const strong = c.weak ? 5 : 900;
    const hp = c.weak ? 1 : 300;
    return {
      pid,
      hp,
      maxHp: 300,
      stats: { hp: 300, atk: strong, def: strong, spa: strong, spd: strong, spe: strong - 1 },
      moves: [c.single ? TACKLE : SURF, SPLASH].map((id) => ({ id, pp: 15 })),
    };
  };
  try {
    await each((g) => g.ready);
    await b.ask({ op: 'stranger' });
    await each((g, i) => g.ask({ op: 'boot', team: Array.from({ length: i && c.full ? 6 : c.weak ? 1 : 2 }, (_, k) => mon(0x1000 * (i + 1) + k)) }));
    await each((g) => g.ask({ op: 'balls', item: MASTER_BALL, count: BALLS }));
    await each((g) => g.ask({ op: 'saveGame' }));
    const before = await each((g) => g.state());
    const had = await each((g) => g.ask<Catches>({ op: 'catches' }));
    await each((g) => g.ask({ op: 'expect', partner: true, wild: true }));
    check(await b.ask<boolean>({ op: 'wildReady' }), `${title}: B puede unirse`);
    await Promise.all((c.both ? games : [a]).map((g) => g.ask({ op: 'grass' })));
    const [{ challenge }] = await each((g) => g.ask<Step>({ op: 'step', frames: STEP, keys: [], packets: [] }));
    check(challenge?.wild !== undefined, `${title}: ${JSON.stringify(challenge)}`);
    if (c.both) await b.ask({ op: 'drop' });
    await b.ask({ op: 'join', challenge: challenge! });
    await a.ask({ op: 'together' });

    let [quiet, moved, left, shown, shots, f] = [0, 0, false, '', 0, 0];
    const foes: string[][] = [[], []];
    for (; f < LIMIT && f - moved < 3000 && quiet < QUIET; f += STEP) {
      const steps = await each((g, i) =>
        g.ask<Step>({ op: 'step', frames: STEP, keys: f % 24 === 0 ? [g.key(left ? ['run'] : c.turns[i])] : [], packets: g.inbox.splice(0) }),
      );
      const packets = steps.flatMap((s) => s.out);
      steps.forEach((s, i) => {
        if (!left) games[i].inbox.push(...packets);
        games[i].last = s;
        if (s.outcome) {
          games[i].outcomes.push(s.outcome);
          log(`  f${f} ${games[i].name} ${JSON.stringify(s.outcome)}`);
        }
        if (s.battle && s.battle.foes.length && !foes[i].length) foes[i] = s.battle.foeLevels;
      });
      const now = steps.map((s) => `${s.phase} ${s.onField ? 'mapa' : ''}${s.menu ? 'menú' : ''} ${s.asks ?? ''} ${JSON.stringify(s.battle)}`).join(' | ');
      if (now !== shown) {
        moved = f;
        log(`f${f} ${(shown = now)}`);
      }
      if (every && f % every === 0) {
        const n = String(shots++).padStart(3, '0');
        await each((g) => g.ask({ op: 'shot', name: `${title}-${n}-${g.name}` }));
      }
      if (c.leaves !== undefined && !left && games.every((g) => g.turn >= 1)) {
        left = true;
        await games[1 - c.leaves].ask({ op: 'gone' });
        await games[c.leaves].ask({ op: 'gone' });
      }
      quiet = games.every((g) => g.outcomes.length) && steps.every((s) => s.phase === 'idle' && !s.busy && !s.battle) ? quiet + STEP : 0;
    }
    check(quiet >= QUIET, `${title}: acaba, y los dos siguen en el mapa (f${f})`);
    check(
      games.every((g) => g.outcomes.length === 1 && g.outcomes[0].result === c.result),
      `${title}: ${games.map((g) => JSON.stringify(g.outcomes)).join(' y ')}`,
    );
    check(
      foes[0].join() === foes[1].join() && foes[0].join().split(',').length === 2,
      `${title}: los dos ven los mismos dos salvajes: ${foes.map((s) => s.join()).join(' y ')}`,
    );

    const after = await each((g) => g.state());
    const has = await each((g) => g.ask<Catches>({ op: 'catches' }));
    for (const [i, g] of games.entries()) {
      const [was, is, own, now] = [before[i], after[i], had[i], has[i]];
      console.log(
        `  ${g.name}: exp ${was.team[0].exp} → ${is.team[0]?.exp} · ${is.team.length} en el equipo · ${own.balls} → ${now.balls} Balls · ${own.captures} → ${now.captures} capturas`,
      );
      const fresh = [...now.party, ...now.boxes].filter((m) => ![...own.party, ...own.boxes].some((o) => o.pid === m.pid));
      const mine = c.catches === i;
      check(
        fresh.length === (mine ? 1 : 0) && fresh.every((m) => m.owner === now.trainer && now.owned.includes(m.species)),
        `${title}: ${g.name} ${mine ? `tiene uno nuevo y suyo, también en la Pokédex: ${JSON.stringify(fresh)}` : 'no tiene ninguno nuevo'}`,
      );
      if (mine)
        check(
          (c.full && i === 1 ? now.boxes : now.party).some((m) => m.pid === fresh[0]?.pid),
          `${title}: lo guarda ${c.full ? 'en la caja' : 'en el equipo'}`,
        );
      check(mine || now.owned.join() === own.owned.join(), `${title}: ${mine ? '' : `la lista de capturados de ${g.name} no cambia`}`);
      check(now.captures === own.captures + (mine ? 1 : 0), `${title}: la cuenta de capturas de ${g.name}`);
      check(own.balls - now.balls === (mine ? 1 : 0), `${title}: ${g.name} gasta ${own.balls - now.balls} Balls`);
      check(
        was.team.every((m, k) => is.team[k]?.pid === m.pid),
        `${title}: ${g.name} conserva su equipo`,
      );
      if (c.result === 'lost') check(is.at.map !== was.at.map, `${title}: ${g.name} vuelve a curarse`);
      else check(is.at.map === was.at.map && is.money === was.money, `${title}: ${g.name} sigue en la ruta, con su dinero`);
      if (title === 'salvaje') check(is.team[0].exp > was.team[0].exp, `${title}: ${g.name} gana experiencia`);
    }
    const saves = await each((g) => g.ask<string[]>({ op: 'saveGame' }));
    saves.forEach((changes, i) => {
      const odd = changes.filter((what) => !usual(what) && !DAILY.test(what) && !(c.catches === i && USUAL.test(what)));
      check(!odd.length, `${title}: en la partida de ${games[i].name} solo cambia lo del combate ${odd.join(' · ')}`);
    });
    await each((g) => g.ask({ op: 'shot', name: `${title}-final-${g.name}` }));
  } catch (err) {
    await each((g) => g.ask({ op: 'shot', name: `${title}-parado-${g.name}` }).catch(() => {}));
    throw err;
  } finally {
    games.forEach((g) => g.kill());
  }
}
