// Prototipo de investigación (docs/research/bw-combates.md): dos juegos, uno por proceso, en el combate de conexión de dos
// consolas contra dos entrenadores de Blanco y Negro, con el conector de bw-link-game.ts en lugar de la red del juego.
// Uso: pnpm --filter @ss-link/tools exec tsx research/bw-link-battle.ts <romA> <savA> <romB> <savB> <carpeta-capturas> [opciones]
// --caso=normal|historia|repartido|perder|irse · --entrenadores=56,498 · --nivel=20 · --equipo=2 (cuántos lleva cada uno)
// --fotogramas=30000 (el límite) · --cada=1200 (entre capturas) · --paso=2 (fotogramas entre entregas)
import { type ChildProcess, fork } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Order, Places, Step } from './bw-link-game';

const from = process.env.INIT_CWD ?? process.cwd();
const all = process.argv.slice(2).filter((a) => a !== '--');
const [romA, savA, romB, savB, shots] = all.filter((a) => !a.startsWith('--')).map((a) => resolve(from, a));
const option = (name: string, or: string) => all.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or;
const trainers = option('entrenadores', '56,498').split(',').map(Number);
const scene = option('caso', 'normal');
const STEP = Number(option('paso', '2'));

const RESULT = 0x8c;
const ALL = 0xff;

class Game {
  private readonly child: ChildProcess;
  private next = 0;
  private readonly wait = new Map<number, { ok(v: never): void; no(e: Error): void }>();
  readonly ready: Promise<{ label: string; places: Places }>;
  places!: Places;
  at!: { handle: number; spare: number };
  setup = 0;
  release?: () => Promise<unknown>;
  asked = 0;
  result = -1;
  event = 0;
  exp = '';
  step!: Step;
  inbox: string[] = [];
  constructor(readonly name: string, readonly id: number, rom: string, sav: string) {
    this.child = fork(join(__dirname, 'bw-link-game.ts'), [rom, sav], { execArgv: process.execArgv, stdio: ['ignore', 'ignore', process.env.BW_DEBUG ? 'inherit' : 'ignore', 'ipc'] });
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
  kill = () => this.child.kill();
}

async function start(g: Game) {
  await g.ask({ op: 'install', id: g.id }).then((at) => (g.at = at as never));
  const game = await g.u32(g.places.game);
  console.log(`${g.name}: equipo antes ${JSON.stringify(await g.ask({ op: 'party' }))}`);
  const [data, field] = [await g.u32(game + 0x1c), await g.u32(game + 0x20)];
  // El caso «historia»: el combate de A es el que hace el juego para un entrenador de la historia. Se retiene, se vacía su
  // preparación y se vuelve a llenar para dos consolas.
  const story = scene === 'historia' && g.id === 0 ? await g.call(g.places.trainerEvent, game, field, 0, 0, trainers[0], 0, 0) : 0;
  let kept = { place: '', music: '' };
  if (story) {
    const func = await g.u32(story + 4);
    const wait = g.at.spare;
    await g.ask({ op: 'code', pieces: [{ address: wait, hex: '00207047' }] }); // movs r0, #0; bx lr
    await g.write32(story + 4, wait | 1);
    await g.call(g.places.setEvent, game, story);
    const held = await g.ask<Step>({ op: 'step', frames: 180 });
    g.setup = await g.u32((await g.u32(story + 0xc)) + 8);
    console.log(`${g.name}: retenido 180 fotogramas, evento ${held.event.toString(16)}, preparación ${(await g.read(g.setup, 0x48)).toString('hex').replace(/(.{8})/g, '$1 ')}`);
    kept = { place: (await g.read(g.setup + 8, 16)).toString('hex'), music: (await g.read(g.setup + 0x18, 4)).toString('hex') };
    await g.call(g.places.empty, g.setup);
    await g.shot('retenido');
    g.release = () => g.write32(story + 4, func);
  }
  const S = (g.setup ||= await g.call(g.places.create, 4));
  await g.call(g.places.multiAI, S, data, g.at.handle, 1, g.id * 2, trainers[0], trainers[1], 4);
  await g.call(g.places.recorder, S, 4);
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
    await g.ask({ op: 'write', at: S + 8, hex: kept.place });
    await g.ask({ op: 'write', at: S + 0x18, hex: kept.music });
    await g.release!();
    return;
  }
  const event = await g.call(g.places.battleEvent, game, field, S, 0);
  await g.write32((await g.u32(event + 0xc)) + 0x18, 0);
  await g.call(g.places.setEvent, game, event);
}

/** Cada uno con los suyos, para distinguirlos en los textos y al repartir la experiencia. */
const team = (id: number, level: number, hp?: number) => {
  const mons = [
    { species: 500, level, moves: [53, 89, 157, 7], ability: 66, hp },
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
    console.log(await Promise.all(games.map((g) => g.ask({ op: 'boot', species: team(g.id, Number(option('nivel', '20')), scene === 'perder' ? 1 : undefined) }))));
    console.timeEnd('hasta el mapa');
    await Promise.all(games.map(start));
    let synced: number | undefined;
    const log = new Map<string, number>();
    let fought = false;
    let over = false;
    let quiet = 0;
    const [limit, every] = [Number(option('fotogramas', '30000')), Number(option('cada', '1200'))];
    for (let f = 0, shot = 0; f < limit; f += STEP) {
      // Se pulsa A cada poco: elige el primer movimiento contra el primero y pasa los textos.
      const keys = f % 24 < 4 ? ['A'] : [];
      const steps = await Promise.all(games.map((g) => g.ask<Step>({ op: 'step', frames: STEP, keys, packets: g.inbox.splice(0), synced })));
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
      fought ||= steps.every((s) => s.battling);
      if (f >= shot * every) {
        await Promise.all(games.map((g) => g.shot(String(shot).padStart(2, '0'))));
        shot++;
      }
      // La preparación se libera con el evento: después ya no vale lo que haya en su sitio.
      for (const [i, g] of games.entries()) {
        const result = steps[i].event && f % 20 === 0 ? await g.u32(g.setup + RESULT) : g.result;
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
    for (const g of games) console.log(`${g.name}: equipo después ${JSON.stringify(await g.ask({ op: 'party' }))}`);
    console.log(Object.fromEntries(log));
  } finally {
    games.forEach((g) => g.kill());
  }
}
void main().then(() => process.exit(), (e: Error) => (console.error(e.message), process.exit(1)));
