// Prototipo de investigación (docs/research/bw-combates.md, en la rama research/issue-351): dos juegos, uno por proceso, en el combate de conexión de dos
// consolas contra dos entrenadores de Blanco y Negro, con el conector de bw-link-game.ts en lugar de la red del juego.
// Uso: pnpm --filter @ss-link/tools exec tsx research/bw-link-battle.ts <romA> <savA> <romB> <savB> <carpeta-capturas> [opciones]
// --caso=normal|historia|repartido|perder|irse · --entrenadores=56,498 · --nivel=20 · --equipo=2 (cuántos lleva cada uno)
// --fotogramas=30000 (el límite) · --cada=1200 (entre capturas) · --paso=2 (fotogramas entre entregas)
// --caso=salvaje (docs/research/bw-salvajes-en-pareja.md): --salvajes=504:5,506:6 (especie:nivel) · --encuentro (uno de verdad, retenido)
//   --bolsa=4:3,1:1 (objeto:cuántos) · --un-ps · --juntos (los dos en un equipo: no vale) · --mano=900 --a=1160:128.172 --b=1160:A (lo que
//   hace cada uno desde ese fotograma, una tecla o un toque) · --sigue=2700 (vuelve a pulsar solo) --tecla=B
import { type ChildProcess, fork } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Order, Places, Step } from './bw-link-game';

const from = process.env.INIT_CWD ?? process.cwd();
const all = process.argv.slice(2).filter((a) => a !== '--');
const [romA, savA, romB, savB, shots] = all.filter((a) => !a.startsWith('--')).map((a) => resolve(from, a));
const option = (name: string, or: string) => all.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or;
const trainers = option('entrenadores', '56,498').split(',').map(Number);
const scene = option('caso', 'normal');
const STEP = Number(option('paso', '2'));

/** Lo que hace cada uno desde el fotograma `--mano`: `1200:A,1260:128.170` (una tecla o un toque en la pantalla de abajo). */
const hand = Number(option('mano', '0'));
const resume = Number(option('sigue', '0'));
const hands = ['a', 'b'].map((g) => option(g, '').split(',').filter(Boolean).map((o) => {
  const [at, what] = o.split(':');
  return { at: Number(at), what };
}));
/** Lo que hay en la bolsa al empezar: `4:3,1:1` (objeto:cuántos). */
const bag = option('bolsa', '').split(',').filter(Boolean).map((o) => o.split(':').map(Number));

/** Los dos salvajes en un solo equipo (puestos 0, 1, 2, 1), como en la hierba oscura; sin ello, uno en cada equipo de enfrente. */
const together = all.includes('--juntos');
/** El puesto del capturado dentro del equipo de enfrente; 6 si ninguno. */
const CAUGHT = 0x90;
/**
 * Las tres llamadas del trozo 93 que se desvían en el puesto 0. Iguales en los dos juegos:
 * `spend`, al gastar la Ball que se acaba de lanzar (combate, puesto, objeto); `caught`, al apuntar al capturado (combate, su
 * puesto en el campo: 1 o 3); `foe`, al elegir de qué rival se devuelve el equipo (combate, puesto propio, 0).
 */
const HOOKS = { spend: { at: 0x021cb7a2, to: 0x021b9050 }, caught: { at: 0x021badd6, to: 0x021b90e0 }, foe: { at: 0x021ba3be, to: 0x021b9024 } };
/** El paso del evento de combate mientras se combate. El juego no vuelve a llamarlo hasta que el combate acaba. */
const IN_BATTLE = 4;
const [SCREEN, SCREEN_DATA, SEATS, PLAYERS, FOES] = [0x68, 0x14, 0x428, 0x46b, 0x471];

const RESULT = 0x8c;
const WILD = option('salvajes', '504:5,506:6').split(',').map((w) => w.split(':').map(Number));
const ALL = 0xff;

class Game {
  private readonly work = mkdtempSync(join(tmpdir(), 'sslink-bw-'));
  private readonly child: ChildProcess;
  private next = 0;
  private readonly wait = new Map<number, { ok(v: never): void; no(e: Error): void }>();
  readonly ready: Promise<{ label: string; places: Places }>;
  places!: Places;
  at!: { handle: number; spare: number };
  setup = 0;
  release?: () => Promise<unknown>;
  asked = 0;
  /** El evento del combate. Mientras se combate, el que está en marcha es uno suyo. */
  battle = 0;
  back = false;
  held?: { event: number; func: number };
  result = -1;
  event = 0;
  exp = '';
  step!: Step;
  inbox: string[] = [];
  constructor(readonly name: string, readonly id: number, rom: string, sav: string) {
    this.child = fork(join(__dirname, 'bw-link-game.ts'), [rom, sav, this.work], { execArgv: process.execArgv, stdio: ['ignore', 'ignore', process.env.BW_DEBUG ? 'inherit' : 'ignore', 'ipc'] });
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
  call = (func: number, ...args: number[]) => this.ask<number>({ op: 'call', func, args });
  read = async (at: number, length: number) => Buffer.from(await this.ask<string>({ op: 'read', at, length }), 'hex');
  u32 = async (at: number) => (await this.read(at, 4)).readUInt32LE();
  write32 = (at: number, v: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v >>> 0);
    return this.ask({ op: 'write', at, hex: b.toString('hex') });
  };
  shot = (name: string) => this.ask({ op: 'shot', file: join(shots, `${name}-${this.name}.png`) });
  /** Lo cierra y borra su carpeta, que hasta que sale tiene abierta. */
  kill = async () => {
    if (this.child.exitCode === null && this.child.signalCode === null) {
      const gone = new Promise((ok) => this.child.once('exit', ok));
      this.child.kill();
      await gone;
    }
    rmSync(this.work, { recursive: true, force: true });
  };
}

const saved = async (g: Game) => g.u32((await g.u32(g.places.save)) + 0x98);
/** Lo que captura cambia en la partida: los objetos, y los capturados y vistos de la Pokédex. */
const kept = async (g: Game) => {
  const at = await saved(g);
  const items = await g.read(at + 0x18400, 8 * 4);
  const dex = await g.read(at + 0x21600 + 8, 0x54);
  // Cuatro listas: por sexo y variocolor.
  const lists = await g.read(at + 0x21600 + 0x5c, 4 * 0x54);
  const seen = Buffer.from(Array.from({ length: 0x54 }, (_, i) => [0, 1, 2, 3].reduce((all, n) => all | lists[n * 0x54 + i], 0)));
  const list = (b: Buffer) => Array.from({ length: 649 }, (_, i) => i).filter((i) => b[i >> 3] & (1 << (i & 7))).map((i) => i + 1).join(' ');
  return `objetos ${Array.from({ length: 8 }, (_, i) => [items.readUInt16LE(i * 4), items.readUInt16LE(i * 4 + 2)]).filter(([, n]) => n).map((x) => x.join('×')).join(' ')} · capturados ${list(dex)} · vistos ${list(seen)}`;
};

/** Con el combate recién repartido: sienta a los dos salvajes con el mismo participante y pone el desvío que apunta quién lanza. */
async function sit(g: Game): Promise<boolean> {
  const screen = await g.u32((await g.u32(g.places.game)) + SCREEN);
  const module = screen >>> 24 === 2 ? await g.u32(screen + SCREEN_DATA) : 0;
  if (module >>> 24 !== 2 || (await g.u32(module)) !== g.setup || (await g.read(module + SEATS, 4)).toString('hex') !== '00010203') return false;
  if (together) {
    await g.ask({ op: 'write', at: module + SEATS, hex: '00010201' });
    await g.ask({ op: 'write', at: module + PLAYERS, hex: '03' });
    await g.ask({ op: 'write', at: module + FOES, hex: '01' });
  }
  if (g.id === 0) {
    const [who, mon] = [g.at.spare + 0x50, g.at.spare + 0x54];
    const half = (...v: number[]) => Buffer.from(Uint16Array.from(v).buffer);
    const word = (...v: number[]) => Buffer.from(Uint32Array.from(v).buffer);
    // ldr r3, =sitio; str r1, [r3]; ldr r3, =la del juego; bx r3
    const note = (at: number, to: number) => Buffer.concat([half(0x4b01, 0x6019, 0x4b01, 0x4718), word(at, to | 1)]);
    // ldr r3, =capturado; ldr r3, [r3]; cmp r3, #3; blo juego; movs r0, #3; bx lr; juego: ldr r3, =la del juego; bx r3
    const foe = Buffer.concat([half(0x4b03, 0x681b, 0x2b03, 0xd301, 0x2003, 0x4770, 0x4b01, 0x4718), word(mon, HOOKS.foe.to | 1)]);
    const stubs = { spend: note(who, HOOKS.spend.to), caught: note(mon, HOOKS.caught.to), foe };
    const pieces: { address: number; hex: string }[] = [];
    Object.entries(stubs).forEach(([name, code], i) => {
      const [stub, from] = [g.at.spare + 0x80 + i * 0x20, HOOKS[name as keyof typeof HOOKS].at];
      const jump = stub - (from + 4);
      pieces.push({ address: stub, hex: code.toString('hex') }, { address: from, hex: half(0xf000 | ((jump >> 12) & 0x7ff), 0xf800 | ((jump >> 1) & 0x7ff)).toString('hex') });
    });
    await g.write32(who, 0xff);
    await g.write32(mon, 0);
    await g.ask({ op: 'code', pieces });
  }
  return true;
}

/** El evento de un salvaje: dónde está su función, para que la dé otra al crearlo, y cuál es la del combate que lleva dentro. */
const WILD_EVENT = { literal: 0x0216e7c4, func: 0x0216e63d, battle: 0x0216eb49 };

/** A anda por la hierba hasta que sale un salvaje de verdad. Se retiene como hace la app: el evento contesta 0 hasta nueva orden. */
async function meet(g: Game): Promise<{ event: number; mon: string; place: string; music: string }> {
  const wait = g.at.spare;
  await g.ask({ op: 'code', pieces: [{ address: wait, hex: '00207047' }, { address: WILD_EVENT.literal, hex: Buffer.from(Uint32Array.of(wait | 1).buffer).toString('hex') }] });
  for (let i = 0; i < 400; i++) {
    const { event } = await g.ask<Step>({ op: 'step', frames: 16, keys: [i < 6 ? 'UP' : Math.floor(i / 4) % 2 ? 'LEFT' : 'RIGHT'] });
    if (!event || (await g.u32(event + 4)) !== (wait | 1)) continue;
    await g.ask({ op: 'code', pieces: [{ address: WILD_EVENT.literal, hex: Buffer.from(Uint32Array.of(WILD_EVENT.func).buffer).toString('hex') }] });
    await g.ask({ op: 'step', frames: 180 });
    g.setup = await g.u32((await g.u32(event + 0xc)) + 4);
    const party = await g.u32(g.setup + 0x28);
    console.log(`${g.name}: encuentro ${i} retenido 180 fotogramas, ${JSON.stringify(await g.ask({ op: 'party', at: party }))}, preparación ${(await g.read(g.setup, 0x48)).toString('hex').replace(/(.{8})/g, '$1 ')}`);
    await g.shot('retenido');
    return { event, mon: (await g.read(party + 8, 220)).toString('hex'), place: (await g.read(g.setup + 8, 16)).toString('hex'), music: (await g.read(g.setup + 0x18, 4)).toString('hex') };
  }
  throw new Error('No ha salido ningún salvaje');
}
/** Con `--encuentro`, el salvaje de A, que B recibe tal cual. */
let met: Awaited<ReturnType<typeof meet>> | undefined;

async function start(g: Game) {
  if (!g.at) await g.ask({ op: 'install', id: g.id }).then((at) => (g.at = at as never));
  const game = await g.u32(g.places.game);
  for (const [i, [item, many]] of bag.entries()) await g.write32((await saved(g)) + 0x18400 + i * 4, item | (many << 16));
  console.log(`${g.name}: ${await kept(g)}`);
  console.log(`${g.name}: equipo antes ${JSON.stringify(await g.ask({ op: 'party' }))}`);
  const [data, field] = [await g.u32(game + 0x1c), await g.u32(game + 0x20)];
  // El caso «historia»: el combate de A es el que hace el juego para un entrenador de la historia. Se retiene, se vacía su
  // preparación y se vuelve a llenar para dos consolas.
  const story = scene === 'historia' && g.id === 0 ? await g.call(g.places.trainerEvent, game, field, 0, 0, trainers[0], 0, 0) : 0;
  let place = { place: '', music: '' };
  if (story) {
    const func = await g.u32(story + 4);
    const wait = g.at.spare;
    await g.ask({ op: 'code', pieces: [{ address: wait, hex: '00207047' }] }); // movs r0, #0; bx lr
    await g.write32(story + 4, wait | 1);
    await g.call(g.places.setEvent, game, story);
    const held = await g.ask<Step>({ op: 'step', frames: 180 });
    g.setup = await g.u32((await g.u32(story + 0xc)) + 8);
    console.log(`${g.name}: retenido 180 fotogramas, evento ${held.event.toString(16)}, preparación ${(await g.read(g.setup, 0x48)).toString('hex').replace(/(.{8})/g, '$1 ')}`);
    place = { place: (await g.read(g.setup + 8, 16)).toString('hex'), music: (await g.read(g.setup + 0x18, 4)).toString('hex') };
    await g.call(g.places.empty, g.setup);
    await g.shot('retenido');
    g.release = () => g.write32(story + 4, func);
  }
  if (met && g.id === 0) await g.call(g.places.empty, g.setup);
  const S = (g.setup ||= await g.call(g.places.create, 4));
  await g.call(g.places.multiAI, S, data, g.at.handle, 1, g.id * 2, scene.startsWith('salvaje') ? 0 : trainers[0], scene.startsWith('salvaje') ? 0 : trainers[1], 4);
  await g.call(g.places.recorder, S, 4);
  if (scene.startsWith('salvaje')) {
    // Sin entrenadores: los puestos de enfrente son dos salvajes, y el combate, de salvajes.
    for (const [i, [species, level]] of WILD.entries()) {
      const party = await g.u32(S + 0x28 + (together ? 0 : i * 8));
      await g.call(g.places.createMon, party + 8 + (together ? i * 220 : 0), species, level, 0, 0, 0, 0, 0);
      await g.write32(party + 4, together ? i + 1 : 1);
    }
    if (met) {
      await g.ask({ op: 'write', at: (await g.u32(S + 0x28)) + 8, hex: met.mon });
      await g.ask({ op: 'write', at: S + 8, hex: met.place });
      await g.ask({ op: 'write', at: S + 0x18, hex: met.music });
    }
    await g.write32(S, 0);
  }
  if (scene === 'repartido') {
    // Un entrenador solo: los dos lados son él, cada uno con la mitad de su equipo.
    const [first, second] = [await g.u32(S + 0x28), await g.u32(S + 0x30)];
    const count = await g.u32(first + 4);
    const kept = Math.ceil(count / 2);
    const moved = await g.read(second + 8 + kept * 220, (count - kept) * 220);
    await g.ask({ op: 'write', at: second + 8, hex: moved.toString('hex') });
    await g.write32(second + 4, count - kept);
    await g.write32(first + 4, kept);
  }
  console.log(`${g.name}: preparación ${S.toString(16)} ${(await g.read(S, 0xa0)).toString('hex').replace(/(.{8})/g, '$1 ')}`);
  if (story) {
    await g.ask({ op: 'write', at: S + 8, hex: place.place });
    await g.ask({ op: 'write', at: S + 0x18, hex: place.music });
    await g.release!();
    return;
  }
  if (met) {
    // A sigue con el evento que tenía; B crea el mismo, que trae la vuelta al mapa y la derrota del juego.
    const event = g.id === 0 ? met.event : await g.call(g.places.wildEvent, game, field, S, 0, 0);
    if (g.id === 0) await g.write32(event + 4, WILD_EVENT.func);
    else await g.call(g.places.setEvent, game, event);
    return;
  }
  const event = await g.call(g.places.battleEvent, game, field, S, 0);
  await g.write32((await g.u32(event + 0xc)) + 0x18, 0);
  g.battle = event;
  await g.call(g.places.setEvent, game, event);
}

/** Cada uno con los suyos, para distinguirlos en los textos y al repartir la experiencia. */
const team = (id: number, level: number, hp?: number) => {
  const mons = [
    { species: 500, level, moves: [53, 89, 157, scene === 'salvaje' ? 43 : 7], ability: 66, hp },
    { species: 503, level, moves: [57, 58, 127, 55], ability: 67, hp },
    { species: 497, level, moves: [202, 402, 98, 33], ability: 65, hp },
    { species: 508, level, moves: [44, 36, 242, 33], ability: 22, hp },
  ];
  const count = Number(option('equipo', '2'));
  return id ? mons.slice(2, 2 + count) : mons.slice(0, count);
};

async function main() {
  mkdirSync(shots, { recursive: true });
  const [a, b] = [new Game('A', 0, romA, savA), new Game('B', 1, romB, savB)];
  const games = [a, b];
  try {
    const ready = await Promise.all(games.map((g) => g.ready));
    games.forEach((g, i) => (g.places = ready[i].places));
    console.log(ready.map((r) => r.label).join(' + '));
    console.time('hasta el mapa');
    console.log(await Promise.all(games.map((g) => g.ask({ op: 'boot', species: team(g.id, Number(option('nivel', '20')), scene === 'perder' || all.includes('--un-ps') ? 1 : undefined) }))));
    console.timeEnd('hasta el mapa');
    if (all.includes('--encuentro')) {
      await a.ask({ op: 'install', id: 0 }).then((at) => (a.at = at as never));
      met = await meet(a);
    }
    await Promise.all(games.map(start));
    let synced: number | undefined;
    const log = new Map<string, number>();
    const seated = [false, false];
    let caught = false;
    let fought = false;
    let over = false;
    let quiet = 0;
    const [limit, every] = [Number(option('fotogramas', '30000')), Number(option('cada', '1200'))];
    for (let f = 0, shot = 0; f < limit; f += STEP) {
      // Se pulsa A cada poco: elige el primer movimiento contra el primero y pasa los textos.
      const keys = f % 24 < 4 ? [resume && f >= resume ? option('tecla', 'B') : 'A'] : [];
      const steps = await Promise.all(games.map((g) => {
        const mine = hand && f >= hand && (!resume || f < resume);
        const doing = mine ? hands[g.id].find((o) => f >= o.at && f < o.at + 8)?.what : undefined;
        const touch = doing?.includes('.') ? (doing.split('.').map(Number) as [number, number]) : undefined;
        return g.ask<Step>({ op: 'step', frames: STEP, keys: mine ? (doing && !touch ? [doing] : []) : keys, touch, packets: !scene.startsWith('salvaje') || seated[g.id] ? g.inbox.splice(0) : [], synced });
      }));
      synced = undefined;
      // Uno se va: deja de llegar nada de nadie, y cada juego recibe el aviso de que se ha cortado la conexión.
      const gone = scene === 'irse' && f >= 3000;
      if (scene === 'irse' && f === 3000) {
        console.log('  f3000 se corta la conexión');
        for (const g of games) await Promise.all([44, 92].map((at) => g.write32(g.places.netError + at, 1)));
      }
      steps.forEach((s, i) => {
        for (const p of s.out) {
          const head = Buffer.from(p.slice(0, 16), 'hex');
          const [to, cmd, size] = [head.readUInt16LE(0), head.readUInt16LE(2), head.readUInt16LE(4)];
          const kind = `${games[i].name} orden ${cmd} a ${to === ALL ? 'todos' : to}`;
          if (!log.has(kind) || process.env.BW_LOG) console.log(`  f${f} ${kind}, ${size} bytes`);
          log.set(kind, (log.get(kind) ?? 0) + 1);
          // Quien lo recibe necesita saber de quién viene, no a quién iba.
          head.writeUInt16LE(i, 0);
          for (const g of games) if (!gone && (to === ALL || to === g.id)) g.inbox.push(head.toString('hex') + p.slice(16));
        }
      });
      if (steps[0].asked !== a.asked || steps[1].asked !== b.asked) {
        console.log(`  f${f} espera ${steps.map((s) => s.asked.toString(16)).join(' / ')}`);
        [a.asked, b.asked] = steps.map((s) => s.asked);
      }
      if (a.asked && a.asked === b.asked) synced = a.asked;
      if (steps.some((s, i) => s.battling !== games[i].step?.battling)) console.log(`  f${f} combate ${steps.map((s) => s.battling)}`);
      games.forEach((g, i) => (g.step = steps[i]));
      if (f % 60 === 0) {
        for (const g of games) {
          const mons = async (at?: number) => (await g.ask<{ species: number; exp: number }[]>({ op: 'raw', at })).map((m) => `${m.species}:${m.exp}`).join(' ');
          // El equipo de la partida y los cuatro de la preparación, que se libera al acabar.
          const inSetup = steps.every((s) => s.event) ? await Promise.all([0, 1, 2, 3].map(async (i) => mons(await g.u32(g.setup + 0x24 + i * 4)))) : [];
          const now = [await mons(), ...inSetup].join(' | ');
          if (now !== g.exp) console.log(`  f${f} ${g.name} experiencia ${(g.exp = now)}`);
        }
      }
      if (scene.startsWith('salvaje')) {
        for (const [i, g] of games.entries()) if (!seated[i] && steps[i].battling && (seated[i] = await sit(g))) console.log(`  f${f} ${g.name} sentado`);
        // Solo el puesto 0 sabe que ha habido captura, y solo él la acaba con «capturado». Si la Ball era del otro, se le pasan el
        // final y el Pokémon, y cada juego hace lo demás: la Pokédex, el mote y el equipo o la caja.
        // El evento del combate se para en cada juego en cuanto vuelve de él, antes de la pantalla de después, que es la que mira el
        // final: hasta entonces el juego lo vuelve a escribir. Es lo que hace «settling» en el motor.
        for (const [i, g] of games.entries()) {
          if (!seated[i] || !steps[i].event) continue;
          for (let e = steps[i].event; !g.battle && e; e = await g.u32(e)) if ((await g.u32(e + 4)) === WILD_EVENT.battle) g.battle = e;
          if (!g.battle) continue;
          if (!g.held && (await g.u32(g.battle + 8)) === IN_BATTLE) {
            g.held = { event: g.battle, func: await g.u32(g.battle + 4) };
            const [wait, flag] = [g.at.spare + 0x20, g.at.spare + 0x58];
            // Avisa y contesta 0. ldr r3, =aviso; movs r0, #1; str r0, [r3]; movs r0, #0; bx lr
            const code = Buffer.from(Uint16Array.of(0x4b02, 0x2001, 0x6018, 0x2000, 0x4770, 0).buffer);
            await g.write32(flag, 0);
            await g.ask({ op: 'code', pieces: [{ address: wait, hex: code.toString('hex') + Buffer.from(Uint32Array.of(flag).buffer).toString('hex') }] });
            await g.write32(g.held.event + 4, wait | 1);
          }
          if (g.held && !g.back && (g.back = (await g.u32(g.at.spare + 0x58)) === 1)) console.log(`  f${f} ${g.name} ha vuelto del combate`);
        }
        if (!caught && games.every((g) => g.back)) {
          caught = true;
          const [slot, who, mon] = [(await a.read(a.setup + CAUGHT, 1))[0], await a.u32(a.at.spare + 0x50), await a.u32(a.at.spare + 0x54)];
          if ((await a.u32(a.setup + RESULT)) === 5) console.log(`  f${f} capturado el del puesto ${mon} (hueco ${slot}), con la Ball del puesto ${who}`);
          if (who === 2 && (await a.u32(a.setup + RESULT)) === 5) {
            const [from, to] = [await a.u32(a.setup + 0x28), await b.u32(b.setup + 0x28)];
            await b.ask({ op: 'write', at: to + 8 + slot * 220, hex: (await a.read(from + 8 + slot * 220, 220)).toString('hex') });
            await b.ask({ op: 'write', at: b.setup + CAUGHT, hex: slot.toString(16).padStart(2, '0') });
            await b.write32(b.setup + RESULT, 5);
            await a.write32(a.setup + RESULT, 1);
          }
          for (const g of games) await g.write32(g.held!.event + 4, g.held!.func);
        }
      }
      fought ||= steps.every((s) => s.battling);
      if (f >= shot * every) {
        await Promise.all(games.map((g) => g.shot(String(shot).padStart(2, '0'))));
        shot++;
      }
      // La preparación se libera con el evento: después ya no vale lo que haya en su sitio.
      for (const [i, g] of games.entries()) {
        const result = steps[i].event && f % 4 === 0 ? await g.u32(g.setup + RESULT) : g.result;
        if (result !== g.result) console.log(`  f${f} ${g.name} resultado ${(g.result = result)}`);
      }
      if (steps.some((s, i) => !s.event !== !games[i].event)) {
        console.log(`  f${f} evento ${steps.map((s) => s.event.toString(16))}`);
        games.forEach((g, i) => (g.event = steps[i].event));
      }
      if (fought && steps.every((s) => !s.event)) quiet += STEP;
      if (quiet > 200) {
        console.log(`  f${f} los dos libres en el mapa`);
        over = true;
        break;
      }
    }
    await Promise.all(games.map((g) => g.shot('final')));
    if (!over) {
      console.log('Se han acabado los fotogramas sin que los dos queden libres en el mapa');
      process.exitCode = 1;
    }
    for (const g of games) console.log(`${g.name}: ${await kept(g)}`);
    for (const g of games) console.log(`${g.name}: equipo después ${JSON.stringify(await g.ask({ op: 'party' }))}`);
    console.log(Object.fromEntries(log));
  } finally {
    await Promise.all(games.map((g) => g.kill()));
  }
}
void main().then(() => process.exit(), (e: Error) => (console.error(e.message), process.exit(1)));
