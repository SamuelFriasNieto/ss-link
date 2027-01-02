// La Liga de X e Y, la de Rubí Omega y Zafiro Alfa y la de Esmeralda (gba.ts), con el panel de amigos de la app y la sala de verdad (ADR 0057): lo que en xy.ts hace el coordinador, aquí lo
// deciden las dos apps.
import { join } from 'node:path';
import { startLocalServer } from '../../apps/rooms-server/src/node-server';
import type { FriendPanelRequest } from '../../packages/features/friend-panel/src/messages';
import type { Order, Seen, State, Step } from './xy-game';
import { leagueOf, type Meet, type Moment } from './xy-league';
import { check, Game } from './xy-player';

/**
 * `sala-liga`: A llega primero ante Malva, o Sixto, y decide. B, que aún la tiene por delante, no ve una pregunta sino el aviso, y al
 * llegar entra solo, desde su propio combate. `-veterano`: A ya ha ganado la Liga, así que decide B. `-espera`: B tarda más del
 * minuto de siempre. `-desde-aqui`: B se une sin haberla retado, y su Liga no avanza. `-fuera`: B está en la Ruta 2 y le llega la
 * pregunta de siempre; con `-perder`, pierden. `-campeona`: los dos ante Dianta, hasta los créditos, la vuelta al mapa y la
 * partida guardada, abierta otra vez.
 */
export const LEAGUE_ROOM_CASES: readonly string[] = [
  'sala-liga',
  'sala-liga-veterano',
  'sala-liga-espera',
  'sala-liga-desde-aqui',
  'sala-liga-fuera',
  'sala-liga-fuera-perder',
  'sala-liga-campeona',
];

/** Lo de un juego para llevar a los dos por su Liga. */
export interface LeagueWorld {
  /** Dónde esperan el primer miembro y el último, y la marca de haberlos vencido en este intento. `room`: la sala de ese, si se llega a ella andando. */
  member: { map: number; meet?: Meet; seat: string; beaten: number | null; again?: number; before?: Moment };
  champion: LeagueWorld['member'] & { room?: number };
  /** La marca de haber ganado la Liga, y el Salón de la Fama. */
  cleared: number;
  hall: number;
  /** En el Salón hay que volver a dar las estadísticas de la prueba: queda un combate. */
  more?: boolean;
  /** Como está una partida que ya la ha ganado, además de esa marca. */
  veteran?: Moment;
  /** Los créditos pasan sin salir de la sala del último, y la partida guardada se abre en otro mapa. */
  stays?: boolean;
  /** `where`: `any`, una partida que no está donde empiezan las pruebas. */
  open(name: string, side: Side, outDir: string, where?: string): Game;
}

/** Fotogramas entre órdenes, los que se dan a un combate, y los que se dan del último al mapa otra vez. */
const [STEP, FIGHT, TO_THE_END] = [4, 30_000, 90_000];
/** Con los dos libres en el mapa, los que se esperan para darlo por terminado. */
const QUIET = 300;
const EVERY = 1200;
/** El mapa que dice un juego que no está en ninguno. */
const NOWHERE = -1;

export type Side = [rom: string, sav: string];

/** Los dos juegos con su panel de amigos y la sala, y lo que se hace con ellos. */
export function inTheRoom(title: string, games: [Game, Game]) {
  const [a, b] = games;
  const each = <T>(f: (g: Game, i: number) => Promise<T>) => Promise.all(games.map(f));
  const shots = (name: string) => each((g) => g.ask({ op: 'shot', name: `${title}-${name}-${g.name}` }));
  let f = 0;
  const seen = (g: Game) => g.ask<Seen>({ op: 'panel' });
  const click = (g: Game, request: FriendPanelRequest) => g.ask({ op: 'click', request });
  /** Los dos avanzan a la vez, cada uno con sus botones. */
  const step = async (keys: (g: Game) => string[] = () => [], frames = STEP): Promise<Step[]> => {
    const steps = await each((g) => g.ask<Step>({ op: 'step', frames, keys: keys(g), packets: [] }));
    f += frames;
    for (const [i, g] of games.entries())
      if (steps[i].phase !== g.phase)
        console.log(`  f${f} ${g.name} ${(g.phase = steps[i].phase)} ${steps[i].challenge ? JSON.stringify(steps[i].challenge) : ''}`);
    return steps;
  };
  const until = async (ok: () => Promise<boolean>, what: string): Promise<void> => {
    let done = await ok();
    for (let i = 0; i < 300 && !done; i++) {
      await step(undefined, 16);
      done = await ok();
    }
    check(done, `${title}: ${what}`);
    if (!done) throw new Error(JSON.stringify(await each(seen)).slice(0, 1500));
  };
  const friend = async (g: Game) => (await seen(g)).panel?.friends[0];
  const duo = async (g: Game) => (await seen(g)).panel?.duo;
  const both = async (state: string) => (await each(friend)).every((x) => x?.duo?.state === state);
  /** Entran en la sala y se hacen pareja. */
  const pairUp = async (url: string): Promise<void> => {
    await Promise.all([a.ask({ op: 'app', url, name: 'Ana' }), b.ask({ op: 'app', url, name: 'Samuel' })]);
    await each((g) => g.ask({ op: 'enter', code: 'PRUEBA' }));
    await until(() => both('none'), 'los dos se ven en la sala');
    await click(a, { t: 'duo-ask', id: (await friend(a))!.id });
    await until(async () => (await duo(b))?.asked?.name === 'Ana', 'a B le llega la petición');
    await click(b, { t: 'duo-answer', yes: true });
    await until(() => both('partner'), 'ya son pareja');
    // Sin igualar niveles: los rivales subidos harían más largo el combate.
    await click(b, { t: 'duo-settings', settings: { difficulty: 'Normal', bosses: null, trainers: null } });
    await until(async () => (await duo(a))?.partner?.settings?.trainers === null, 'con los niveles del juego');
    for (let i = 0; i < 60; i++) await step();
  };
  return { each, shots, friend, seen, click, step, until, duo, pairUp, frames: () => f };
}

/** La de X e Y, o la de Rubí Omega y Zafiro Alfa. */
export const worldOf = (oras: boolean): LeagueWorld => ({ ...leagueOf(oras), open: (name, side, outDir) => new Game(name, ...side, outDir) });

export async function throughTheRoom(title: string, { a: sideA, b: sideB, outDir }: { a: Side; b: Side; outDir: string }, world: LeagueWorld): Promise<void> {
  const mode = title.slice('sala-liga-'.length);
  const [veteran, champion, lose] = [mode === 'veterano', mode === 'campeona', mode === 'fuera-perder'];
  const outside = mode.startsWith('fuera');
  /** B se une desde el mapa, sin su propio combate: su Liga no avanza. */
  const fromMap = outside || mode === 'desde-aqui';
  const member = champion ? world.champion : world.member;
  const rooms = champion ? [member.map, world.champion.room] : [member.map];
  const server = await startLocalServer();
  const games: [Game, Game] = [world.open('A', sideA, outDir), world.open('B', sideB, outDir)];
  const [a, b] = games;
  const { each, shots, seen, click, step, until, duo, pairUp, frames } = inTheRoom(title, games);
  const boot: Order = { op: 'boot', team: lose ? 'one-weak' : 'strong', size: 2, veteran: 100 };
  /** Uno llega hasta el miembro de la Liga; el otro sigue en marcha, que si no su app no contesta. */
  const tread = async (g: Game): Promise<void> => {
    let there = false;
    const other = games.find((x) => x !== g)!;
    const arrives = g.ask({ op: 'tread', how: member.meet ?? { tile: 0 } }).finally(() => (there = true));
    arrives.catch(() => {}); // se espera abajo
    while (!there) await other.ask({ op: 'step', frames: STEP, keys: [], packets: [] });
    await arrives;
  };
  /** Los que están en el título, tras los créditos, o en un Salón de la Fama sin más combates, que espera la A: hay que seguir. */
  const titles = new Set<Game>();
  /** Pulsa hasta que los dos quedan libres en el mapa. `after`: en qué momento cuenta. */
  const play = async (name: string, most: number, after: () => Promise<boolean>): Promise<void> => {
    let [quiet, ready] = [0, false];
    const end = frames() + most;
    while (frames() < end && quiet <= QUIET) {
      const turn = Math.floor(frames() / 24);
      if (!ready && frames() % 96 < STEP) ready = await after();
      // En el combate, a luchar; después, con B solo se pasan los textos, sin volver a hablar con nadie.
      const steps = await step((g) => {
        if (frames() % 24 >= 4) return [];
        if (g.phase === 'idle') return [titles.has(g) ? 'A' : 'B'];
        // A solas, al caer un rival el juego pregunta si cambias de Pokémon: que no.
        return [(g.phase === 'busy' ? turn % 14 > 8 : turn % 5 === 4) ? 'B' : 'A'];
      });
      if (frames() % EVERY < STEP) await shots(`${name}-${String(frames()).padStart(5, '0')}`);
      quiet = ready && steps.every((s) => s.phase === 'idle' && !s.busy) ? quiet + STEP : 0;
    }
    check(quiet > QUIET, `${title}: los dos acaban libres en el mapa (f${frames()})`);
  };
  try {
    await each((g) => g.ready);
    await each((g) => g.ask(boot));
    await b.ask({ op: 'stranger' });
    if (veteran) await a.ask({ op: 'mark', flag: world.cleared });
    await Promise.all((outside ? [a] : games).map((g) => g.ask({ op: 'travel', map: member.map, moment: veteran && g === a ? world.veteran : member.before })));
    const before = await each((g) => g.state());
    await pairUp(server.url);

    await tread(a);
    const [{ challenge }] = await step();
    check(challenge?.seat === member.seat && (challenge?.cleared ?? false) === veteran, `${title}: A reta, y su combate espera: ${JSON.stringify(challenge)}`);
    const rival = challenge?.names[0] ?? '';
    if (outside) {
      await until(async () => (await duo(b))?.battle?.state === 'asked', 'B está fuera de la Liga: se le pregunta, como siempre');
      await click(b, { t: 'battle-answer', yes: true, always: false });
    } else {
      await until(async () => (await duo(b))?.awaits?.names[0] === rival, `a B le sale en el panel que le esperan ante ${rival}`);
      check((await duo(b))?.battle?.state !== 'asked', `${title}: sin la pregunta de siempre`);
      const waiting = (await duo(a))?.battle;
      if (!veteran) check(waiting?.state === 'waiting' && waiting.later === true, `${title}: A sabe que B viene por la Liga`);
      if (mode === 'espera') {
        const end = Date.now() + 65_000;
        while (Date.now() < end) await step(undefined, 20);
        check(a.phase === 'challenged' && (await duo(b))?.awaits !== undefined, `${title}: pasado más de un minuto, A sigue esperando`);
      }
      await shots('espera');
      if (mode === 'desde-aqui') {
        await until(async () => (await duo(b))?.awaits?.join === true, 'B puede unirse desde donde está');
        await click(b, { t: 'battle-join-now' });
      } else await tread(b);
    }
    await until(async () => games.every((g) => g.phase === 'fighting'), 'el combate empieza en los dos');
    await shots('empieza');
    const won = async () => (await each(seen)).every(({ news }) => news.some((n) => n.includes(lose ? 'Habéis perdido' : `Habéis vencido a ${rival}`)));
    if (!champion) await play('combate', FIGHT, won);
    // El Salón de la Fama, el combate con AZ del desfile y los créditos, hasta otro mapa.
    else
      await play('final', TO_THE_END, async () => {
        const now = await each((g) => g.state());
        // El Salón cura al equipo y le devuelve sus estadísticas: para AZ, otra vez las de la prueba.
        await each(async (g, i) => world.more && now[i].map === world.hall && g.phase === 'idle' && g.ask(boot));
        for (const [i, g] of games.entries())
          if (now[i].map === NOWHERE || (!world.more && now[i].map === world.hall) || (world.stays && now[i].map === member.map)) titles.add(g);
          else titles.delete(g);
        return now.every(({ map }) => ![...rooms, world.hall, NOWHERE].includes(map));
      });
    await shots('fin');

    const now = await each(seen);
    now.forEach(({ news, busiest }, i) => console.log(`  ${games[i].name}: «${news.join('» «')}», ${busiest} mensajes en el segundo de más`));
    check(await won(), `${title}: los dos paneles cuentan ${lose ? 'la derrota' : 'la victoria'}`);
    check(
      now.every(({ busiest }) => busiest <= 40),
      `${title}: nadie pasa del límite del servidor`,
    );
    const after = await each((g) => g.state());
    for (const [i, g] of games.entries()) {
      const [was, is] = [before[i], after[i]];
      console.log(`  ${g.name} dinero ${was.money} → ${is.money}, mapa ${was.map} → ${is.map}, PS ${is.team.map((m) => m.hp)}`);
      if (lose)
        check(
          is.money < was.money && is.map !== was.map && is.team.every((m) => m.hp === m.maxHp),
          `${title}: ${g.name} pierde dinero y acaba curado en un Centro Pokémon`,
        );
      else check(is.money > was.money, `${title}: ${g.name} cobra`);
      const mark = veteran && g === a ? (member.again ?? member.beaten) : member.beaten;
      if (mark !== null && !champion) {
        const counts = !lose && !(fromMap && g === b);
        check(
          (await g.ask<boolean>({ op: 'marked', flag: mark })) === counts,
          `${title}: ${counts ? `el guion de ${g.name} da a ${rival} por vencida` : `la Liga de ${g.name} no avanza`}`,
        );
        if (!lose) check(is.map === was.map, `${title}: ${g.name} sigue donde estaba`);
      }
    }
    if (champion) await reopened(title, games, after, [sideA, sideB], outDir, world);
  } finally {
    games.forEach((g) => g.kill());
    await server.close();
  }
}

/**
 * `sala-salvaje`: los dos en la Ruta 2; A anda por la hierba, sale un salvaje y B entra sin que nadie le pregunte. `-lejos`, con B en otro
 * mapa, y `-repelente`, con uno puesto en B: el encuentro de A es el de siempre, a solas.
 */
export const WILD_ROOM_CASES: readonly string[] = ['sala-salvaje', 'sala-salvaje-lejos', 'sala-salvaje-repelente'];

/** `open` y `far`: lo de un juego, el motor y un mapa donde no está A. En Esmeralda (gba.ts), en la Ruta 102. */
export async function wildThroughTheRoom(
  title: string,
  { a: sideA, b: sideB, outDir }: { a: Side; b: Side; outDir: string },
  { open, far }: { open: LeagueWorld['open']; far: number } = { open: worldOf(false).open, far: leagueOf(false).member.map },
): Promise<void> {
  const alone = title !== 'sala-salvaje';
  const server = await startLocalServer();
  const games: [Game, Game] = [open('A', sideA, outDir), open('B', sideB, outDir)];
  const [a, b] = games;
  const { each, shots, seen, step, pairUp, frames } = inTheRoom(title, games);
  try {
    await each((g) => g.ready);
    await each((g) => g.ask({ op: 'boot', team: 'strong', size: 2 }));
    await b.ask({ op: 'stranger' });
    if (title === 'sala-salvaje-lejos') await b.ask({ op: 'travel', map: far });
    await pairUp(server.url);
    if (title === 'sala-salvaje-repelente') await b.ask({ op: 'repel', steps: 250 });
    await step(undefined, 60);
    const before = await each((g) => g.state());

    let met = false;
    const walk = a.ask<boolean>({ op: 'grass' }).finally(() => (met = true));
    walk.catch(() => {}); // se espera abajo
    while (!met) await b.ask({ op: 'step', frames: STEP, keys: [], packets: [] });
    check(await walk, `${title}: sale un salvaje`);
    for (let i = 0; i < 100 && a.phase !== (alone ? 'busy' : 'fighting'); i++) await step();
    for (let i = 0; i < 100 && !alone && b.phase !== 'fighting'; i++) await step();
    check(
      a.phase === (alone ? 'busy' : 'fighting') && b.phase === (alone ? 'idle' : 'fighting'),
      `${title}: ${alone ? 'A lucha a solas' : 'B entra sin que nadie le pregunte'} (${a.phase}, ${b.phase})`,
    );
    let quiet = 0;
    while (frames() < FIGHT && quiet <= QUIET) {
      const steps = await step((g) => (frames() % 24 >= 4 ? [] : [g.phase === 'idle' || Math.floor(frames() / 24) % 5 === 4 ? 'B' : 'A']));
      if (frames() % EVERY < STEP) await shots(String(frames()).padStart(5, '0'));
      quiet = steps.every((s) => s.phase === 'idle' && !s.busy) ? quiet + STEP : 0;
    }
    check(quiet > QUIET, `${title}: los dos acaban libres en el mapa`);
    const now = await each(seen);
    now.forEach(({ news, busiest }, i) => console.log(`  ${games[i].name}: «${news.join('» «')}», ${busiest} mensajes en el segundo de más`));
    check(
      now.every(({ busiest }) => busiest <= 40),
      `${title}: nadie pasa del límite del servidor`,
    );
    const after = await each((g) => g.state());
    for (const [i, g] of games.entries()) {
      const gained = after[i].team[0].exp - before[i].team[0].exp;
      const fought = g === a || !alone;
      check(fought ? gained > 0 : gained === 0, `${title}: ${g.name} gana ${gained} de experiencia`);
      check(after[i].map === before[i].map && after[i].money === before[i].money, `${title}: ${g.name} sigue donde estaba, con su dinero`);
    }
  } finally {
    games.forEach((g) => g.kill());
    await server.close();
  }
}

/** La partida que ha guardado el juego tras los créditos, abierta otra vez. */
async function reopened(title: string, games: Game[], after: State[], sides: Side[], outDir: string, world: LeagueWorld): Promise<void> {
  for (const [i, g] of games.entries()) {
    const path = join(outDir, `${title}-${g.name}.main`);
    await g.ask({ op: 'keepSave', path });
    const again = world.open(`${g.name}-guardada`, [sides[i][0], path], outDir, 'any');
    try {
      await again.ready;
      const now = await again.state();
      check(await again.ask<boolean>({ op: 'marked', flag: world.cleared }), `${title}: la partida guardada de ${g.name} se abre, con la Liga ganada`);
      check(
        (world.stays || now.map === after[i].map) && now.team.map((m) => m.exp).join() === after[i].team.map((m) => m.exp).join(),
        `${title}: donde estaba, y con su equipo (mapa ${now.map})`,
      );
      await again.ask({ op: 'shot', name: `${title}-guardada-${g.name}` });
    } finally {
      again.kill();
    }
  }
}
