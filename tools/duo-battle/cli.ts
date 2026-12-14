// Comprueba con un HeartGold o SoulSilver real los combates en pareja (ADR 0038): dos juegos, cada uno en su proceso, con
// el motor de la app. A un jugador lo reta un entrenador de verdad, el otro se une desde donde esté, y se mira que los dos
// acaben igual, que cada partida siga siendo la suya y que se pueda seguir jugando.
// Uso (desde la raíz): pnpm --filter @ss-link/tools duo-battle -- <rom A> <copia A.sav> [<rom B> <copia B.sav>] [opciones]
//   --casos ganar,perder,solo   cuáles (por defecto, todos)     --retraso 6   fotogramas que tarda cada paquete
//     sala y sala-corte: con el panel de amigos y el servidor de salas de verdad; en el segundo, B pierde la conexión 8 segundos (sala-corte-15: 15).
//     También: uno (contra un solo Pokémon), subir (experiencia, un movimiento sin hueco y evolucionar), se-va-b y se-va-a (en pleno combate), o con los fotogramas que tarda en irse: se-va-a-120.
//   --velocidad 4   como la app acelerada: el motor se entera de uno de cada 4 fotogramas
//   --capturas <carpeta>                                        --huellas     solo dice qué funciones encuentra en la ROM A
// Las copias tienen que estar guardadas al aire libre. Nunca se escribe en los .sav.
import { type ChildProcess, fork } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DuoChallenge, DuoOutcome, DuoPhase } from '@ss-link/family-pokemon';
import { startLocalServer } from '../../apps/rooms-server/src/node-server';
import type { FriendPanelMsg } from '../../packages/features/friend-panel/src/messages';
import type { Answer, Order, WirePacket } from './orders';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args.splice(at, 2)[1];
};
const [cases, delayText, shots, speedText] = [option('--casos'), option('--retraso'), option('--capturas'), option('--velocidad')];
const onlyPrints = args.includes('--huellas') && args.splice(args.indexOf('--huellas'), 1).length > 0;
const [romA, savA, romB = romA, savB = savA] = args.map((a) => resolve(from, a));
if (!savA) {
  console.error('Uso: pnpm --filter @ss-link/tools duo-battle -- <rom A> <copia A.sav> [<rom B> <copia B.sav>] [--casos …] [--retraso n] [--capturas carpeta] [--huellas]');
  process.exit(1);
}
const delay = Number(delayText ?? 6);
const shotsDir = shots && resolve(from, shots);
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

type Point = [number, number];
interface Turn {
  out: WirePacket[];
  phase: DuoPhase;
  challenge: DuoChallenge | null;
  outcome: DuoOutcome | null;
}
interface Save {
  run: string;
  money: number;
  mons: { pid: number; species: number; level: number; hp: number; maxHp: number; exp: number; moves: string }[];
}

class Player {
  private readonly child: ChildProcess;
  private next = 0;
  private readonly waiting = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
  readonly label: Promise<string>;
  phase: DuoPhase = 'idle';
  challenge: DuoChallenge | null = null;
  outcome: DuoOutcome | null = null;
  inbox: WirePacket[] = [];
  /** Fotogramas en los que ha mandado algo. */
  sent: number[] = [];

  constructor(readonly name: string, rom: string, sav: string) {
    // Lo que escribe el núcleo no interesa, y son cientos de líneas.
    this.child = fork(join(__dirname, 'player.ts'), [rom, sav, speedText ?? '1'], { execArgv: process.execArgv, stdio: ['ignore', 'ignore', process.env.DUO_DEBUG ? 'inherit' : 'ignore', 'ipc'] });
    this.label = new Promise((ok, no) => this.waiting.set(0, { ok: (v) => ok(v as string), no }));
    this.child.on('message', (a: Answer) => {
      const w = this.waiting.get(a.id);
      this.waiting.delete(a.id);
      if ('error' in a) w?.no(new Error(`${name}: ${a.error}`));
      else w?.ok(a.result);
    });
    this.child.on('exit', (code) => this.waiting.forEach((w) => w.no(new Error(`${name} se ha cerrado (${code})`))));
  }

  ask<T = unknown>(order: Order): Promise<T> {
    const id = ++this.next;
    return new Promise<T>((ok, no) => {
      this.waiting.set(id, { ok: (v) => ok(v as T), no });
      this.child.send({ id, order });
    });
  }

  async run(frames: number, keys?: string[], touch?: Point): Promise<WirePacket[]> {
    const turn = await this.ask<Turn>({ op: 'run', frames, keys, touch, packets: this.inbox.splice(0) });
    this.phase = turn.phase;
    this.challenge = turn.challenge;
    this.outcome ??= turn.outcome;
    return turn.out;
  }

  async boot(): Promise<void> {
    await this.ask({ op: 'run', frames: 400, engine: false });
    for (const [key, after] of [['START', 120], ['A', 120], ['A', 120], ['A', 200], ['A', 300], ['B', 60]] as const) {
      await this.ask({ op: 'run', frames: 6, keys: [key], engine: false });
      await this.ask({ op: 'run', frames: after, engine: false });
    }
  }
  kill = () => this.child.kill();
}

/** Los dos juegos a la vez, con una sala entre medias que tarda `delay` fotogramas. El orden es el mismo para los dos. */
class Room {
  time = 0;
  /** Quien se ha ido. Su juego se queda parado. */
  left: Player | null = null;
  private readonly queue: { at: number; packet: WirePacket }[] = [];
  constructor(readonly a: Player, readonly b: Player) {}

  async step(frames: number, a: { keys?: string[]; touch?: Point } = {}, b = a): Promise<void> {
    for (let i = 0; i < frames; i++) {
      this.time++;
      const outs = await Promise.all([this.left === this.a ? [] : this.a.run(1, a.keys, a.touch), this.left === this.b ? [] : this.b.run(1, b.keys, b.touch)]);
      outs.forEach((out, n) => {
        if (out.length) [this.a, this.b][n].sent.push(this.time);
        for (const packet of out) this.queue.push({ at: this.time + delay, packet });
      });
      while (this.queue.length && this.queue[0].at <= this.time) {
        const { packet } = this.queue.shift()!;
        this.a.inbox.push(packet);
        this.b.inbox.push(packet);
      }
    }
  }
  /** Se corta la conexión de uno. El retado pone el orden: lo suyo ya está en orden, y lo que iba de camino al otro se pierde. */
  async drop(who: Player): Promise<void> {
    this.left = who;
    const stays = who === this.a ? this.b : this.a;
    const lost = this.queue.splice(0).map((q) => q.packet);
    if (stays === this.a) stays.inbox.push(...lost);
    await stays.ask({ op: 'gone' });
  }
  async press(key: string, after = 20): Promise<void> {
    await this.step(6, { keys: [key] });
    await this.step(after);
  }
  async tap(a: Point, b = a, after = 26): Promise<void> {
    await this.step(6, { touch: a }, { touch: b });
    await this.step(after);
  }
  async shot(name: string): Promise<void> {
    if (shotsDir) await Promise.all([this.a, this.b].map((p) => p.ask({ op: 'shot', file: join(shotsDir, `${name}-${p.name}.png`) })));
  }
}

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  if (!ok) failures++;
};

/** El sabio Nicolás, en la Torre Bellsprout: reta al acercarse. */
const SAGE = { trainer: 51, map: 155, x: 20, y: 17 };
/** A una Chikorita le falta un punto para el nivel 17, en el que quiere aprender Reflejo y además evoluciona. */
const CHIKORITA = { almost: 3119, level: 17, evolved: 153, move: 'Reflejo' };
/** Joven Chano: un solo Rattata. */
const JOEY = 8;
/** Rojo: con un equipo de una partida corriente, perder es seguro. */
const RED = 260;

/** Juega por los dos, sin pensar: luchar, el primer movimiento, y a quien se pueda. Si nada avanza, saca a otro. */
async function fight(room: Room, name: string, dropAt?: { time: number; who: Player }): Promise<boolean> {
  const fighting = () => [room.a, room.b].some((p) => p !== room.left && p.phase === 'fighting');
  const slots: Point[] = [[64, 85], [190, 85], [64, 130], [190, 130], [64, 45], [190, 45]];
  let tries = 0;
  for (let i = 0; i < 400 && fighting(); i++) {
    if (dropAt && room.time > dropAt.time && !room.left) await room.drop(dropAt.who);
    const last = Math.max(room.a.sent.at(-1) ?? 0, room.b.sent.at(-1) ?? 0);
    if (room.time - last > (room.left ? 40_000 : 6000)) return false;
    if (room.time - last < 400 || (room.left && i % 6 < 5)) {
      for (const p of [[64, 45], [64, 45], [190, 45], [64, 45], [64, 110], [190, 110]] as Point[]) if (fighting()) await room.tap(p);
      if (room.left) await room.press('B', 40); // sin el otro no se sabe si avanza: por si ha entrado en un menú
    } else {
      // El menú del equipo: quitar el aviso, volver a la lista y probar con otro.
      for (const p of [[236, 180], [236, 180], slots[tries++ % slots.length], [128, 110]] as Point[]) if (fighting()) await room.tap(p, p, 40);
    }
    if (i % 4 === 0) await room.shot(`${name}-${String(i).padStart(3, '0')}`);
  }
  return !fighting();
}

async function scenario(name: string): Promise<void> {
  console.log(`\n== ${name}`);
  const [a, b] = [new Player('A', romA, savA), new Player('B', romB, savB)];
  try {
    const labels = await Promise.all([a.label, b.label]);
    console.log(`A: ${labels[0]} · B: ${labels[1]} · ${delay} fotogramas de retraso`);
    await Promise.all([a.boot(), b.boot()]);
    await a.ask({ op: 'code' });
    if (name === 'subir') await Promise.all([a, b].map((p) => p.ask({ op: 'exp', exp: CHIKORITA.almost })));
    await Promise.all([a.ask({ op: 'unbeat', trainers: [SAGE.trainer] }), b.ask({ op: 'unbeat', trainers: [SAGE.trainer] }), b.ask({ op: 'rename', money: 77777 })]);
    await a.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing: 0 });
    const room = new Room(a, b);
    await room.step(420);
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    const startB = await b.ask<{ map: number; x: number; z: number }>({ op: 'where' });
    await Promise.all([a.ask({ op: 'expect', partner: true }), b.ask({ op: 'expect', partner: true })]);
    await room.step(90);
    const able = await Promise.all([a.ask({ op: 'available' }), b.ask({ op: 'available' })]);
    check(able.every((x) => x === true), `se puede en los dos juegos (${able.join(', ')})`);

    for (let i = 0; i < 4 && !a.challenge; i++) await room.step(16, { keys: ['UP'] }, {});
    for (let i = 0; i < 60 && !a.challenge; i++) {
      await room.step(6, { keys: ['A'] }, {});
      await room.step(16);
    }
    check(a.challenge?.trainers[0] === SAGE.trainer, `el entrenador reta y espera: ${JSON.stringify(a.challenge)}`);
    await room.step(240);
    check(a.phase === 'challenged' && (await a.ask<{ map: number } | null>({ op: 'where' }))?.map === SAGE.map, 'cuatro segundos después sigue esperando en el mapa');
    await room.shot(`${name}-espera`);
    if (!a.challenge) return;

    if (name === 'solo') {
      await a.ask({ op: 'alone' });
      await room.step(300);
      await room.shot(`${name}-entrada`);
      await room.step(300);
      await room.shot(`${name}-combate`);
      for (let i = 0; i < 6; i++) await room.press('A', 60);
      await room.shot(`${name}-menu`);
      check(a.phase === 'busy' && (await a.ask({ op: 'where' })) === null, 'a solas, el combate empieza como siempre, y mientras está ocupado');
      return;
    }
    if (name === 'perder') await a.ask({ op: 'foes', trainer: RED });
    if (name === 'uno') await a.ask({ op: 'foes', trainer: JOEY });
    await Promise.all([a.ask({ op: 'together' }), b.ask({ op: 'join', challenge: a.challenge })]);
    await room.step(60);
    if (name.startsWith('se-va-')) {
      const [leaves, stays] = name.startsWith('se-va-a') ? [a, b] : [b, a];
      const done = await fight(room, name, { who: leaves, time: room.time + Number(/\d+$/.exec(name)?.[0] ?? 2400) });
      await room.shot(`${name}-acabado`);
      check(done, `el combate de ${stays.name} acaba aunque ${leaves.name} se haya ido`);
      console.log(`      para ${stays.name}: ${stays.outcome?.result}`);
      if (stays === b) check(b.outcome?.result === 'void', 'al compañero no le cuenta');
      for (let i = 0; i < 30; i++) await room.press(i % 3 ? 'A' : 'B');
      // Con A se puede haber puesto a hablar con alguien del mapa: se cierra.
      for (let i = 0; i < 20; i++) await room.press('B', 40);
      await room.step(300);
      await room.shot(`${name}-fin`);
      const [old, now] = [before[stays === a ? 0 : 1], await stays.ask<Save>({ op: 'save' })];
      check(now.run === old.run && now.mons.map((m) => m.pid).join() === old.mons.map((m) => m.pid).join(), `${stays.name} sigue siendo ${old.run}`);
      if (stays === b) check(now.mons.map((m) => m.hp).join() === old.mons.map((m) => m.hp).join(), 'con sus Pokémon como estaban');
      const was = await stays.ask<{ x: number; z: number } | null>({ op: 'where' });
      await room.step(40, { keys: ['DOWN'] });
      await room.step(40);
      const is = await stays.ask<{ x: number; z: number } | null>({ op: 'where' });
      if (!is) console.log(`      ${stays.name} está en: ${await stays.ask<string>({ op: 'tasks' })}`);
      if (!is || !was || (was.x === is.x && was.z === is.z)) console.log(`      ${stays.name}: ${JSON.stringify([was, is])} · ${await stays.ask<string>({ op: 'tasks' })}`);
      check(was !== null && is !== null && (was.x !== is.x || was.z !== is.z), `${stays.name} puede andar`);
      return;
    }
    const done = await fight(room, name);
    await room.shot(`${name}-acabado`);
    check(done, 'el combate acaba en los dos juegos');
    const won = name !== 'perder';
    check([a, b].every((p) => p.outcome?.result === (won ? 'won' : 'lost')), `los dos lo acaban igual: ${a.outcome?.result}, ${b.outcome?.result}`);
    for (let i = 0; i < 50; i++) await room.press(i % 3 ? 'A' : 'B');
    for (let i = 0; i < 20; i++) await room.press('B', 40); // por si con A se ha puesto a hablar con alguien
    await room.step(300);
    await room.shot(`${name}-fin`);
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    const same = (x: Save, y: Save) => x.run === y.run && x.mons.map((m) => m.pid).join() === y.mons.map((m) => m.pid).join();
    check(same(before[0], after[0]), `A sigue siendo ${before[0].run}, con sus ${before[0].mons.length} Pokémon (ahora ${after[0].run}, ${after[0].mons.length})`);
    check(same(before[1], after[1]), `B sigue siendo ${before[1].run}, con sus ${before[1].mons.length} Pokémon (ahora ${after[1].run}, ${after[1].mons.length})`);
    console.log(`      PS de A: ${before[0].mons.map((m) => m.hp)} → ${after[0].mons.map((m) => m.hp)} · de B: ${before[1].mons.map((m) => m.hp)} → ${after[1].mons.map((m) => m.hp)} · dinero: ${before[0].money} → ${after[0].money}, ${before[1].money} → ${after[1].money}`);
    const mon = (m: Save['mons'][number]) => `especie ${m.species} nivel ${m.level} (${m.exp} puntos; ${m.moves})`;
    [a, b].forEach((p, i) => console.log(`      ${p.name}: ${before[i].mons.slice(0, 2).map(mon).join(', ')}\n       → ${after[i].mons.slice(0, 2).map(mon).join(', ')} · ${JSON.stringify(p.outcome)}`));
    if (won) check([0, 1].every((i) => after[i].mons.some((m, n) => m.exp > before[i].mons[n].exp) && after[i].money > before[i].money), 'los dos ganan experiencia y dinero');
    if (name === 'subir') {
      check(after.every((s) => s.mons[0].level === CHIKORITA.level && s.mons[0].species === CHIKORITA.evolved), 'los dos suben de nivel y evolucionan');
      for (const p of [a, b]) {
        const [m] = await p.ask<{ named: string; known: string[] }[]>({ op: 'moves' });
        check(m?.named === CHIKORITA.move, `${p.name} pregunta por ${m?.named}, sabiendo ${m?.known.join(', ')}`);
      }
      await Promise.all([a.ask({ op: 'learn', instead: 1 }), b.ask({ op: 'learn', instead: null })]);
      for (let i = 0; i < 8; i++) await room.press('B');
      await room.step(60);
      const learned = await Promise.all([a, b].map((p) => p.ask<Save>({ op: 'save' })));
      check(learned[0].mons[0].moves.split('/')[1] === CHIKORITA.move, `A lo aprende en el segundo hueco: ${learned[0].mons[0].moves}`);
      check(learned[1].mons[0].moves === after[1].mons[0].moves, `B no lo aprende: ${learned[1].mons[0].moves}`);
    }
    const [beatenA] = await a.ask<number[]>({ op: 'beaten', trainers: [SAGE.trainer] });
    check(beatenA === (won ? 1 : 0), won ? 'el entrenador queda vencido' : 'el entrenador sigue por vencer');
    const where = await Promise.all([a, b].map((p) => p.ask<{ map: number; x: number; z: number; busy: boolean } | null>({ op: 'where' })));
    console.log(`      A está en ${JSON.stringify(where[0])}; B, en ${JSON.stringify(where[1])}`);
    if (won) check(where[1]?.map === startB.map && where[1].x === startB.x && where[1].z === startB.z, 'B sigue donde estaba');
    else check(where.every((w, i) => w !== null && w.map !== [SAGE.map, startB.map][i]), 'los dos están en un Centro Pokémon');
    await room.step(40, { keys: ['DOWN'] });
    await room.step(40);
    const moved = await Promise.all([a, b].map((p) => p.ask<{ x: number; z: number } | null>({ op: 'where' })));
    check(moved.every((m, i) => m !== null && (m.x !== where[i]?.x || m.z !== where[i]?.z)), 'los dos pueden andar');
    const peak = [a, b].map((p) => Math.max(...p.sent.map((t, i) => p.sent.slice(i).filter((u) => u < t + 60).length)));
    console.log(`      fotogramas con envíos: ${a.sent.length} y ${b.sent.length}; pico por segundo de juego: ${peak.join(' y ')}`);
  } finally {
    a.kill();
    b.kill();
  }
}

/** La cadena entera, como en la app: la pareja, la pregunta, el combate por la sala y lo que cuenta el panel al acabar. */
async function throughTheRoom(name: string): Promise<void> {
  console.log(`\n== ${name}`);
  const server = await startLocalServer();
  const [a, b] = [new Player('A', romA, savA), new Player('B', romB, savB)];
  try {
    await Promise.all([a.label, b.label]);
    await Promise.all([a.boot(), b.boot()]);
    await Promise.all([a.ask({ op: 'unbeat', trainers: [SAGE.trainer] }), b.ask({ op: 'unbeat', trainers: [SAGE.trainer] }), b.ask({ op: 'rename', money: 77777 })]);
    await a.ask({ op: 'travel', map: SAGE.map, x: SAGE.x, y: SAGE.y, facing: 0 });
    await Promise.all([a.ask({ op: 'app', url: server.url, name: 'Ana' }), b.ask({ op: 'app', url: server.url, name: 'Samuel' })]);
    await Promise.all([a.ask({ op: 'enter', code: 'PRUEBA' }), b.ask({ op: 'enter', code: 'PRUEBA' })]);
    const room = new Room(a, b);
    const panel = async (p: Player) => p.ask<{ panel: FriendPanelMsg | null; news: string[]; busiest: number }>({ op: 'panel' });
    /** Deja pasar el tiempo hasta que se cumpla algo. */
    const until = async (ok: () => Promise<boolean>, keys: string[] = []): Promise<boolean> => {
      for (let i = 0; i < 400; i++) {
        if (await ok()) return true;
        await room.step(6, { keys }, {});
        await room.step(10);
      }
      return false;
    };
    const friend = async (p: Player) => (await panel(p)).panel?.friends[0];
    check(await until(async () => (await friend(a))?.duo?.state === 'none' && (await friend(b))?.duo?.state === 'none'), 'los dos se ven en la sala y pueden emparejarse');
    const before = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    await a.ask({ op: 'click', request: { t: 'duo-ask', id: (await friend(a))!.id } });
    check(await until(async () => (await panel(b)).panel?.duo?.asked?.name === 'Ana'), 'a B le llega la petición');
    await b.ask({ op: 'click', request: { t: 'duo-answer', yes: true } });
    check(await until(async () => (await friend(a))?.duo?.state === 'partner' && (await friend(b))?.duo?.state === 'partner'), 'ya son pareja');
    await room.step(300);
    for (let i = 0; i < 4; i++) await room.step(16, { keys: ['UP'] }, {});
    check(await until(async () => (await panel(a)).panel?.duo?.battle?.state === 'waiting', ['A']), 'a A la reta un entrenador, y su panel espera a B');
    check(await until(async () => (await panel(b)).panel?.duo?.battle?.state === 'asked'), `a B se le pregunta: ${JSON.stringify((await panel(b)).panel?.duo?.battle)}`);
    await b.ask({ op: 'click', request: { t: 'battle-answer', yes: true, always: false } });
    check(await until(async () => a.phase === 'fighting' && b.phase === 'fighting'), 'el combate empieza en los dos');
    if (name.startsWith('sala-corte')) {
      const seconds = Number(/\d+$/.exec(name)?.[0] ?? 8);
      await room.step(1500);
      await b.ask({ op: 'exit' });
      const back = Date.now() + seconds * 1000;
      while (Date.now() < back) await room.step(20);
      check(a.phase === 'fighting' && b.phase === 'fighting', `durante un corte de ${seconds} segundos los dos esperan`);
      await b.ask({ op: 'enter', code: 'PRUEBA' });
    }
    // Aquí los paquetes no pasan por la herramienta: no se sabe si algo avanza, y se prueba todo.
    let done = false;
    for (let i = 0; i < 260 && !done; i++) {
      for (const p of [[64, 45], [64, 45], [190, 45], [64, 45], [64, 110], [190, 110]] as Point[]) await room.tap(p);
      await room.press('B', 30);
      done = a.phase === 'idle' && b.phase === 'idle';
      if (i % 10 === 0) await room.shot(`${name}-${String(i).padStart(3, '0')}`);
    }
    check(done, 'el combate acaba en los dos juegos');
    for (let i = 0; i < 40; i++) await room.press(i % 3 ? 'A' : 'B');
    for (let i = 0; i < 20; i++) await room.press('B', 40); // por si con A se ha puesto a hablar con alguien
    await room.step(600);
    const [pa, pb] = await Promise.all([panel(a), panel(b)]);
    for (const [p, { news, busiest }] of [['A', pa], ['B', pb]] as const) console.log(`      ${p}: «${news.join('» «')}» · ${busiest} mensajes en el segundo de más`);
    check([pa, pb].every(({ news }) => news.some((n) => n.includes('Habéis vencido a'))), 'los dos paneles cuentan la victoria');
    check([pa, pb].every(({ busiest }) => busiest <= 40), 'nadie pasa del límite del servidor');
    const after = await Promise.all([a.ask<Save>({ op: 'save' }), b.ask<Save>({ op: 'save' })]);
    check([0, 1].every((i) => after[i].run === before[i].run && after[i].money > before[i].money && after[i].mons.length === before[i].mons.length), 'cada partida sigue siendo la suya, con su premio');
    const beaten = await Promise.all([a, b].map((p) => p.ask<number[]>({ op: 'beaten', trainers: [SAGE.trainer] })));
    check(beaten.every(([x]) => x === 1), 'el entrenador cuenta como vencido en las dos');
  } finally {
    a.kill();
    b.kill();
    await server.close();
  }
}

async function main(): Promise<void> {
  if (onlyPrints) {
    const p = new Player('A', romA, savA);
    console.log(await p.label);
    await p.ask({ op: 'run', frames: 400, engine: false });
    const fn = await p.ask<Record<string, number>>({ op: 'code' });
    for (const [name, at] of Object.entries(fn)) console.log(`${name.padEnd(18)} 0x${at.toString(16).padStart(8, '0')}`);
    p.kill();
    return;
  }
  for (const name of (cases ?? 'ganar,perder,solo,sala').split(',')) await (name.startsWith('sala') ? throughTheRoom(name) : scenario(name));
  console.log(failures ? `\n${failures} comprobaciones han fallado` : '\nTodo bien');
}

main().then(
  () => process.exit(failures ? 1 : 0),
  (err: Error) => {
    console.error(err.stack);
    process.exit(1);
  },
);
