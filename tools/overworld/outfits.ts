// Los amigos vestidos en el mapa de Pokémon X e Y con el juego real (#582): salen con su ropa los que caben y los demás con el
// aspecto de siempre, y así siguen al cambiarse, andando a otra zona, por una puerta, tras un combate o una pantalla que tapa el
// mapa, con un estado guardado a media carga y al guardar.
// Uso: pnpm --filter @ss-link/tools exec tsx overworld/outfits.ts <rom> <copia del archivo main> <carpeta> [--casos=a,b]
import { isUnavailable } from '@ss-link/core';
import { type Actor, BATTLE, FRIEND_INTERACTION, OVERWORLD, REPEL } from '@ss-link/family-pokemon';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { friendsInXY, outfitRoomXY } from '../engines';
import { inputState } from '../headless/input';
import { closeGame, type Game3ds, play } from '../n3ds/play';
import { traveller } from '../n3ds/travel';
import { reopened } from './xy';

const [SHOP, LUMIOSE, BOUTIQUE] = [10, 67, 57];
/** «Guardar» y «Equipo» en el menú, y «Cambiarse» en el probador, en la pantalla de abajo. */
const [SAVE, TEAM, CHANGE] = [
  [60, 180],
  [60, 60],
  [264, 197],
] as const;
/** Lo que se da a siete para estar todos en el mapa, y a lo que se va para soltarse. */
const [ALL_IN, ALL_OUT] = [900, 200];

/** Ropa de verdad: la de fábrica de la chica y otra suya, y dos del chico. Cambiando el pelo y la prenda de arriba salen más. */
const OUTFITS = [
  ['girl', '403c2402002013034105200000000000'],
  ['boy', '4864090101cb08034100000000000000'],
  ['girl', 'c00024024c0590020004000000000000'],
  ['boy', '88b91905d00932031100000000000000'],
] as const;
function outfit(n: number): Pick<Actor, 'look' | 'outfit'> {
  const [look, saved] = OUTFITS[n % OUTFITS.length];
  const raw = Buffer.from(saved, 'hex');
  raw[1] = (raw[1] & ~7) | (n % 5);
  raw[4] = (raw[4] & ~0x3f) | (1 + ((n * 5) % 35));
  return { look, outfit: raw.toString('hex') };
}

type Check = (ok: boolean, what: string) => void;

async function stage(game: Game3ds, check: Check, rom: string, dir: string) {
  const { cap, emu, onFrame, press, run, shot, touch } = game;
  const [overworld, battle, repel, talk] = [cap.get(OVERWORLD), cap.get(BATTLE), cap.get(REPEL), cap.get(FRIEND_INTERACTION)];
  if (isUnavailable(overworld) || isUnavailable(battle) || isUnavailable(repel) || isUnavailable(talk)) throw new Error('faltan capacidades');
  let friends = new Map<string, Actor>();
  let seen: string[] = [];
  let calm = true;
  let wrong = '';
  onFrame(() => {
    repel.apply(calm ? 'all' : 'off');
    seen = overworld.show(friends);
    if ((friendsInXY(emu) ?? []).some((c) => !c.unsaved)) wrong ||= 'uno sin su marca';
  });
  for (let i = 0; i < 50 && overworld.self() === 'away'; i++) await new Promise((wait) => setTimeout(wait, 20));
  const me = (): Actor => {
    const now = overworld.self();
    if (typeof now === 'string' || isUnavailable(now)) throw new Error('no está en el mapa');
    return now;
  };
  const onMap = () => typeof overworld.self() === 'object' && !isUnavailable(overworld.self());
  const beside = (dx: number, dy: number, change: Partial<Actor>): Actor => {
    const { outfit: _, ...from } = me();
    const [x, y] = [from.x + dx, from.y + dy];
    return { ...from, x, y, facing: 'down', pace: 'walk', exact: { x: x * 16 + 8, y: y * 16 + 8, height: from.exact!.height }, ...change };
  };
  const crowd = (count = 7, change: Partial<Actor> = {}) =>
    void (friends = new Map(
      Array.from({ length: count }, (_, i): [string, Actor] => [`amigo-${i}`, beside((i % 4) - 2, i < 4 ? 1 : 2, { ...outfit(i), ...change })]),
    ));
  /** Los que se dibujan, y cuántos de ellos van vestidos. */
  const ours = () => (friendsInXY(emu) ?? []).filter((c) => !c.bare);
  const dressed = () => ours().filter((c) => c.worn).length;
  const until = async (done: () => boolean, most: number) => {
    let frames = 0;
    for (; frames < most && !done(); frames += 5) await run(5);
    return frames;
  };
  const state = () => {
    const { general, graphics } = outfitRoomXY(emu);
    return `${dressed()} vestidos de ${ours().length}; libres ${Math.round(general / 1024)} KB y ${Math.round(graphics / 1024)} KB`;
  };
  /** Los pone alrededor y espera a que estén todos. */
  const all = async (count = 7) => {
    crowd(count);
    const frames = await until(() => seen.length === count, ALL_IN);
    await run(30);
    return frames;
  };
  const alive = async () => {
    const from = me().facing;
    for (const way of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) {
      await press(way, 20, 4);
      if (onMap() && me().facing !== from) return true;
    }
    return false;
  };
  const trip = traveller(game);
  const fighting = () => !isUnavailable(battle.read());
  const fight = async () => {
    calm = false;
    for (let i = 0; i < 200 && !fighting(); i++) await press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
    calm = true;
    return fighting();
  };
  const flee = async () => {
    for (let i = 0; i < 60 && !onMap(); i++) await touch([160, 223], 60);
  };

  const cases: Record<string, () => Promise<void>> = {
    async aparecen() {
      const before = outfitRoomXY(emu);
      const frames = await all();
      shot('aparecen');
      check(seen.length === 7 && dressed() >= 5, `los siete en ${frames} fotogramas: ${state()}`);
      await run(600);
      check(seen.length === 7 && dressed() >= 5, `  y así se quedan: ${state()}`);
      friends = new Map();
      const gone = await until(() => ours().length === 0, 100);
      check(gone <= 40, `al irse, desaparecen en ${gone} fotogramas`);
      await run(ALL_OUT);
      const after = outfitRoomXY(emu);
      check(ours().length === 0, `  y no queda nadie: ${state()}`);
      // Lo que el juego se queda es el modelo de la chica, hasta cambiar de zona: no puede ir a más.
      for (let i = 0; i < 3; i++) {
        await all();
        check(seen.length === 7 && dressed() >= 3, `  y si vuelven: ${state()}`);
        friends = new Map();
        await run(ALL_OUT);
      }
      const last = outfitRoomXY(emu);
      check(before.general > 0 && last.general >= after.general - 32768 && last.graphics >= after.graphics - 65536, `  sin gastar más cada vez: ${state()}`);
    },
    async cambian() {
      await all(3);
      for (let i = 1; i <= 6; i++) {
        friends.set('amigo-0', beside(-2, 1, outfit(i + 10)));
        await run(40);
        const frames = await until(() => seen.length === 3, ALL_IN);
        check(dressed() === 3 && ours().length === 3, `cambio de ropa ${i}, en ${frames + 40} fotogramas: ${state()}`);
      }
      shot('cambian');
      // Uno que cambia sin parar no puede pararlo todo.
      for (let i = 0; i < 60; i++) {
        friends.set('amigo-0', beside(-2, 1, outfit(i)));
        await run(7);
      }
      await until(() => seen.length === 3, ALL_IN);
      await run(ALL_OUT);
      check(dressed() === 3 && (await alive()), `cambiándose sesenta veces seguidas, también: ${state()}`);
    },
    async nadan() {
      crowd(4, { pace: 'surf' });
      await until(() => seen.length === 4, ALL_IN);
      await run(30);
      shot('nadan');
      check(dressed() === 4, `haciendo Surf: ${state()}`);
      crowd(4, { pace: 'run', facing: 'right' });
      for (let i = 1; i <= 4; i++) {
        for (const [id, a] of friends) friends.set(id, { ...a, x: a.x + 1, exact: { ...a.exact!, x: a.exact!.x + 16 } });
        await run(8);
      }
      shot('corren');
      check(dressed() === 4 && ours().every((c) => c.action === 27), 'y corriendo');
    },
    async hablan() {
      friends = new Map([['ana', beside(0, 1, outfit(0))]]);
      await until(() => seen.length === 1, ALL_IN);
      await press('DOWN', 20, 2);
      talk.listen();
      await press('A', 60);
      check(dressed() === 1 && talk.peer === 'ana', 'se le habla con la A a uno vestido');
      shot('hablan');
      talk.cancel();
      await run(20);
      check(await alive(), '  y el jugador se suelta');
    },
    async zonas() {
      await all();
      for (const way of ['DOWN', 'UP', 'DOWN', 'UP']) {
        const from = trip.at().mapId;
        await trip.held([way, 'B'], () => trip.at().mapId !== from, 500);
        await run(40);
        await all();
        check(trip.at().mapId !== from && seen.length === 7 && dressed() >= 4, `andando del mapa ${from} al ${trip.at().mapId}: ${state()}`);
      }
      shot('zonas');
    },
    async puerta() {
      await trip.toShop();
      await all();
      check(dressed() >= 5, `en la calle: ${state()}`);
      check(await trip.goTo(SHOP), 'entra en la tienda');
      await run(120);
      const frames = await all();
      shot('puerta');
      check(seen.length === 7 && dressed() >= 3 && (await alive()), `dentro, en ${frames} fotogramas: ${state()}`);
      await trip.held(['LEFT'], () => trip.at().mapId !== SHOP, 300);
      await run(180);
      await all();
      check(trip.at().mapId !== SHOP && dressed() >= 5, `y otra vez fuera: ${state()}`);
    },
    async luminalia() {
      await trip.toShop();
      check(await trip.goTo(LUMIOSE), 'llega a una calle de Luminalia, donde se va sobre raíles');
      await run(200);
      const frames = await all();
      shot('luminalia');
      check(seen.length === 7 && dressed() >= 5, `en ${frames} fotogramas: ${state()}`);
      const [from, before] = [trip.at(), dressed()];
      for (const way of ['LEFT', 'RIGHT'] as const) await trip.held([way], () => false, 150);
      await trip.held(['UP'], () => false, 60);
      await run(60);
      const moved = Math.abs(trip.at().x - from.x) + Math.abs(trip.at().y - from.y);
      await all();
      shot('luminalia-andando');
      check(moved > 0 && dressed() >= before, `tras andar ${moved} casillas por la calle: ${state()}`);
    },
    // El jugador se compra una gorra en el probador, con ellos delante.
    async boutique() {
      await trip.toShop();
      check(await trip.goTo(BOUTIQUE), 'entra en la boutique de Novarte');
      await run(150);
      await trip.held(['UP'], () => false, 60);
      for (let i = 0; i < 3; i++) await press('A', 120);
      await trip.held(['UP'], () => false, 60);
      await trip.held(['RIGHT'], () => false, 120);
      await trip.held(['LEFT'], () => false, 9);
      await run(60);
      await all(3);
      const [before, mine] = [dressed(), me().outfit];
      await trip.held(['UP'], () => false, 40);
      await run(200);
      for (let i = 0; i < 40 && onMap(); i++) await press('A', 30);
      await run(200);
      check(before >= 2 && !onMap(), `en el probador, con ${before} vestidos fuera`);
      for (let i = 0; i < 2; i++) await press('A', 150);
      await touch(CHANGE, 150);
      // Confirmar la ropa, pagarla y despedirse de la dependienta.
      for (let i = 0; i < 25 && !(onMap() && me().outfit !== mine); i++) await press('A', 100);
      for (let i = 0; i < 4; i++) await press('B', 60);
      const frames = await until(() => seen.length === 3, ALL_IN);
      await run(60);
      shot('boutique');
      check(me().outfit !== mine, `el jugador sale con otra ropa: ${mine} y ${me().outfit}`);
      check(seen.length === 3 && dressed() >= before && (await alive()), `y ellos, igual que antes en ${frames} fotogramas: ${state()}`);
      await trip.held(['DOWN'], () => false, 90);
      check(await alive(), `y se puede andar: ${JSON.stringify(trip.at())}`);
    },
    async combate() {
      await all();
      const before = dressed();
      check(await fight(), 'un combate salvaje');
      await flee();
      const frames = await until(() => seen.length === 7, ALL_IN);
      await run(60);
      shot('combate');
      check(seen.length === 7 && dressed() >= before, `al volver, en ${frames} fotogramas: ${state()}`);
      for (const [i, wait] of [0, 30, 90].entries()) {
        await fight();
        await flee();
        await run(wait);
        friends = new Map();
        await run(ALL_OUT);
        check(ours().length === 0 && (await alive()), `si se van a los ${wait} fotogramas de volver, no pasa nada (${i + 1})`);
        await all();
      }
    },
    async pantalla() {
      await all();
      const before = dressed();
      for (let i = 1; i <= 2; i++) {
        await press('X', 90);
        await touch(TEAM, 200);
        const covered = !onMap();
        for (let b = 0; b < 8 && !onMap(); b++) await press('B', 60);
        for (let b = 0; b < 3; b++) await press('B', 40);
        const frames = await until(() => seen.length === 7, ALL_IN);
        await run(60);
        check(covered && seen.length === 7 && dressed() >= before, `tras una pantalla que tapa el mapa, en ${frames} fotogramas (${i}): ${state()}`);
      }
      shot('pantalla');
    },
    async estados() {
      const alone = emu.saveState()!;
      for (const wait of [2, 5, 12, 30, 70]) {
        crowd(3);
        await run(wait);
        const midway = emu.saveState()!;
        await run(300);
        emu.loadState(midway);
        await run(20);
        await until(() => seen.length === 3, ALL_IN);
        await run(60);
        check(dressed() === 3 && (await alive()), `con un estado a los ${wait} fotogramas de pedirlos: ${state()}`);
        emu.loadState(midway);
        friends = new Map();
        await run(ALL_IN);
        check(ours().length === 0, `  y si ya no hay nadie: ${state()}`);
        emu.loadState(alone);
        await run(30);
      }
    },
    // Un estado con cinco vestidos, cuando ya se han ido o son otros: su ropa se tiene que soltar.
    async 'estados-llenos'() {
      await all();
      const [full, many] = [emu.saveState()!, dressed()];
      friends = new Map();
      await run(ALL_OUT);
      const after = outfitRoomXY(emu);
      emu.loadState(full);
      await run(ALL_OUT + 100);
      const again = outfitRoomXY(emu);
      const back = again.general >= after.general - 32768 && again.graphics >= after.graphics - 65536;
      check(again.general > 0 && ours().length === 0 && back, `con ${many} en el estado y nadie ya, se suelta su ropa: ${state()}`);
      emu.loadState(full);
      friends = new Map(Array.from({ length: 7 }, (_, i): [string, Actor] => [`otro-${i}`, beside((i % 4) - 2, i < 4 ? 1 : 2, outfit(i + 20))]));
      const frames = await until(() => seen.length === 7, ALL_IN);
      await run(300);
      check(seen.length === 7 && dressed() >= many - 1 && (await alive()), `y con otros siete, en ${frames} fotogramas: ${state()}`);
      const from = trip.at().mapId;
      await trip.held(['DOWN', 'B'], () => trip.at().mapId !== from, 500);
      await run(200);
      check(trip.at().mapId !== from && (await alive()), `  y se pasa andando a otra zona, desde donde ya no se les ve: ${state()}`);
    },
    async guardar() {
      await all();
      const before = emu.saveRam()!.slice();
      await press('X', 120);
      await touch(SAVE, 200);
      for (let i = 0; i < 6; i++) await press('A', 100);
      shot('guardar');
      const after = emu.saveRam()!.slice();
      check(Buffer.compare(before, after) !== 0 && dressed() >= 5, `se guarda con ellos delante: ${state()}`);
      closeGame();
      check((await reopened(rom, after, dir)).startsWith('amigos en la partida: 0,'), 'y la partida guardada está limpia');
      writeFileSync(join(dir, 'guardada.main'), after);
    },
  };
  return { cases, wrong: () => wrong };
}

async function main() {
  const [rom, sav, dir, ...options] = process.argv.slice(2);
  if (!rom || !sav || !dir) throw new Error('Uso: outfits.ts <rom> <partida> <carpeta> [--casos=a,b]');
  mkdirSync(dir, { recursive: true });
  let right = true;
  const check: Check = (ok, what) => {
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
    right &&= ok;
  };
  try {
    const game = await play(rom, readFileSync(sav), dir);
    const { cases, wrong } = await stage(game, check, rom, dir);
    const asked =
      options
        .find((o) => o.startsWith('--casos='))
        ?.slice(8)
        .split(',') ?? Object.keys(cases);
    const start = game.emu.saveState()!;
    for (const name of asked) {
      if (!cases[name]) throw new Error(`No existe el caso ${name}`);
      console.log(name);
      game.emu.setInput(inputState([]));
      await cases[name]();
      if (name !== 'guardar') game.emu.loadState(start);
    }
    check(!wrong(), `todos con su marca${wrong() ? `: ${wrong()}` : ''}`);
  } catch (err) {
    check(false, (err as Error).stack ?? String(err));
  } finally {
    closeGame();
  }
  process.exit(right ? 0 : 1);
}

void main();
