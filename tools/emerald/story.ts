// La historia compartida de Pokémon Esmeralda con el juego de verdad (ADR 0030, 0043 y 0053). `guardado`: da los jefes, cada uno
// en su momento, y saca la lista de lo que cambia en la partida guardada frente a la misma sin dar nada; que el juego sigue, que
// lo guardado es siempre lo último y que al volver a abrirla sigue ahí. `escenas`: dado un jefe, su escena ya no salta y la que
// viene después sí; cada una se mira también sin darlo, porque si no, no probaría nada.
// La usan `story` y `story-scenes` con una copia de una partida, y `cli.ts` con su `hierba.sav`.
import { REPEL, STORY, type StoryProgress } from '@ss-link/family-pokemon';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bossesEmerald, compareEmeraldSaves, type EmeraldMoment, progressEmerald, savedMapEmerald } from '../engines';
import { check, ready } from './game';
import type { Tile } from './player';
import { openSave } from './travel';

type Way = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
interface Visit {
  what: string;
  map: number;
  /** Donde aparece, y hacia dónde anda o, con `talk`, a quién habla. Sin `way`, lo que salte al entrar. */
  at: Tile;
  way?: Way;
  talk?: true;
  /** Si salta algo sin haber dado al jefe, y dado. */
  scene: [before: boolean, after: boolean];
  /** Los que están sin darlo, y dado no; y al revés. */
  gone?: number[];
  come?: number[];
  /** Antes se entra aquí y se sale por su puerta: es donde espera la escena. */
  through?: { map: number; at: Tile };
  /** La escena, dado el jefe, acaba con la variable en ese valor. */
  ends?: [variable: number, value: number];
  /** Lo que la historia ya habría cambiado ahí. */
  moment?: EmeraldMoment;
}
const FIGHT: Visit['scene'] = [true, false];
const NEXT: Visit['scene'] = [false, true];
const QUIET: Visit['scene'] = [false, false];
const tile = (x: number, y: number): Tile => ({ x, y });

/** Los personajes, por su número en el mapa; las casillas, las de sus guiones. */
const VISITS: Partial<Record<string, Visit[]>> = {
  'rival-route-103': [
    { what: 'el combate', map: 0x0012, at: tile(10, 4), way: 'UP', talk: true, scene: FIGHT, gone: [2] },
    // Las partidas de prueba ya tienen la Pokédex.
    { what: 'la Pokédex, en el laboratorio', map: 0x0104, at: tile(6, 11), scene: NEXT, come: [3], moment: { vars: [[0x4084, 3]] } },
  ],
  'aqua-petalburg-woods': [{ what: 'el combate', map: 0x180b, at: tile(26, 24), way: 'UP', scene: FIGHT, gone: [3, 4] }],
  'gym-roxanne': [{ what: 'el robo, en Ciudad Férrica', map: 0x0003, at: tile(24, 21), way: 'LEFT', scene: NEXT }],
  'aqua-rusturf-tunnel': [
    { what: 'el túnel', map: 0x1804, at: tile(11, 5), way: 'RIGHT', scene: QUIET, gone: [5, 6, 7] },
    { what: 'devolver las piezas', map: 0x0003, at: tile(29, 11), way: 'RIGHT', scene: NEXT },
  ],
  'aqua-slateport-museum': [
    { what: 'el Capitán Babor', map: 0x0908, at: tile(12, 6), way: 'RIGHT', talk: true, scene: FIGHT, gone: [1] },
    { what: 'la calle, sin pasar por el museo', map: 0x0001, at: tile(30, 28), scene: QUIET },
    { what: 'Treto, al salir del museo', map: 0x0001, at: tile(30, 28), through: { map: 0x0907, at: tile(9, 7) }, scene: NEXT, ends: [0x40d2, 2] },
    { what: 'la llamada de Abedul', map: 0x0019, at: tile(8, 86), way: 'UP', scene: NEXT, gone: [22, 23, 24, 25, 26] },
  ],
  'rival-route-110': [{ what: 'el combate', map: 0x0019, at: tile(34, 57), way: 'UP', scene: FIGHT }],
  'wally-mauville': [{ what: 'el combate', map: 0x0002, at: tile(8, 7), way: 'UP', talk: true, scene: FIGHT, gone: [6, 7, 11] }],
  'maxie-mt-chimney': [{ what: 'el combate', map: 0x180c, at: tile(13, 7), way: 'UP', talk: true, scene: FIGHT, gone: [2, 3] }],
  'gym-flannery': [
    { what: 'el pueblo, sin pasar por el gimnasio', map: 0x000c, at: tile(6, 17), scene: QUIET },
    { what: 'el rival, al salir del gimnasio', map: 0x000c, at: tile(6, 17), through: { map: 0x0401, at: tile(14, 17) }, scene: NEXT, ends: [0x4053, 2] },
  ],
  'gym-norman': [
    { what: 'la ciudad, sin pasar por el gimnasio', map: 0x0000, at: tile(15, 11), scene: QUIET },
    { what: 'el padre de Blasco, al salir', map: 0x0000, at: tile(15, 11), through: { map: 0x0801, at: tile(5, 110) }, scene: NEXT, ends: [0x4057, 5] },
  ],
  'shelly-weather-institute': [
    { what: 'la planta de arriba', map: 0x2001, at: tile(14, 6), scene: QUIET, gone: [1, 2, 7, 8] },
    { what: 'los científicos', map: 0x2001, at: tile(2, 6), scene: QUIET, gone: [3], come: [4, 6] },
  ],
  'rival-route-119': [{ what: 'el combate', map: 0x0022, at: tile(26, 30), way: 'DOWN', scene: FIGHT }],
  'rival-lilycove': [{ what: 'el combate', map: 0x0005, at: tile(27, 8), way: 'UP', talk: true, scene: FIGHT, gone: [17] }],
  'maxie-magma-hideout': [
    { what: 'Groudon', map: 0x185b, at: tile(16, 22), scene: QUIET, gone: [6, 7] },
    { what: 'el submarino, en el puerto', map: 0x0909, at: tile(9, 12), way: 'LEFT', scene: NEXT },
  ],
  'matt-aqua-hideout': [
    { what: 'el submarino', map: 0x1819, at: tile(23, 18), scene: QUIET, gone: [4] },
    { what: 'el paso, en Ciudad Calagua', map: 0x0005, at: tile(43, 20), scene: QUIET, gone: [12] },
  ],
  'gym-tate-liza': [{ what: 'los magma, en Ciudad Algaria', map: 0x0006, at: tile(40, 22), way: 'RIGHT', scene: NEXT, come: [10, 11, 12] }],
  'maxie-space-center': [
    { what: 'el Centro Espacial', map: 0x0e0a, at: tile(3, 8), scene: QUIET, gone: [4, 8, 9] },
    { what: 'Máximo da Buceo', map: 0x0e07, at: tile(4, 6), scene: NEXT, come: [1], ends: [0x40c6, 2] },
  ],
  'archie-seafloor-cavern': [
    { what: 'el combate', map: 0x1824, at: tile(17, 43), way: 'UP', scene: FIGHT, gone: [7] },
    { what: 'Arrecípolis', map: 0x0007, at: tile(31, 37), scene: NEXT, come: [16, 17] },
    { what: 'la Ruta 128', map: 0x002b, at: tile(38, 23), scene: QUIET },
  ],
  'wally-victory-road': [{ what: 'el combate', map: 0x182b, at: tile(2, 22), way: 'DOWN', scene: FIGHT }],
};

/** Donde se dejan las partidas de prueba: la Ruta 102, en la que no espera ningún jefe. */
const QUIET_PLACE = { map: 0x0011, at: tile(38, 14) };
/** Un entrenador corriente. */
const TRAINER = 1;
const BAG = 2;
/** Las escenas van en tantos procesos, a la vez. */
const PARTS = 6;

const say = (p: StoryProgress) => `${p.beaten.map((b) => b.key).join(' ') || 'ningún jefe'}; entrenadores: ${p.trainers.join(' ') || 'ninguno'}`;

async function open(romPath: string, outDir: string, save: string, onFrame: () => void = () => {}) {
  const opened = await openSave(romPath, outDir, save, () => onFrame());
  const { game, player, arrive } = opened;
  const story = game.capability(STORY);
  arrive(savedMapEmerald(game.emu.saveRam()!));
  player.knowField();
  const now = () => say({ beaten: ready(story.beaten()), trainers: ready(story.trainers()) });
  return { ...opened, story, now, saved: () => say(ready(story.saved())), progress: progressEmerald(game.emu) };
}

/** En otro proceso: cada uno solo puede abrir el juego una vez. */
function child(args: readonly string[], quiet = false): Promise<{ good: boolean; out: string }> {
  const proc = spawn(process.execPath, [...process.execArgv, __filename, ...args], { stdio: ['ignore', quiet ? 'pipe' : 'inherit', 'inherit'] });
  let out = '';
  proc.stdout?.on('data', (data) => (out += data));
  return new Promise((done) => proc.on('close', (code) => done({ good: code === 0, out })));
}

async function saving(romPath: string, outDir: string, save: string, only: readonly string[]): Promise<void> {
  const { game, player, story, now, saved, progress, go } = await open(romPath, outDir, save);
  const { emu } = game;
  const bosses = bossesEmerald.filter((b) => !only.length || only.includes(b.key));
  check('lo recién abierto es lo guardado', now() === saved());
  go(QUIET_PLACE.map, QUIET_PLACE.at);
  player.unseen();
  const start = emu.saveState()!;
  /** Da los jefes, uno a uno, o hace lo mismo sin darlos. */
  const tell = (giving: boolean) => {
    emu.loadState(start);
    player.run(2);
    for (const { key } of bosses) {
      progress.before(key);
      const gifts = giving ? story.catchUp([key]) : [];
      if (giving) {
        check(`${key} no se da`, gifts.length === 1);
        console.log(`  ${gifts[0].boss.name}: ${gifts[0].got.join(', ') || 'nada más'}`);
      }
      player.run(2);
    }
  };
  tell(false);
  const without = player.save();
  tell(true);
  const after = now();
  check(`no quedan todos vencidos: ${after}`, bosses.every((b) => after.split(/[; ]/).includes(b.key)) && !story.catchUp(bosses.map((b) => b.key)).length);
  check('sin guardar, ya están en lo guardado', saved() !== after);
  const given = player.save();
  check(`lo guardado es ${saved()}`, saved() === after);
  const changes = compareEmeraldSaves(without, given, bosses);
  if (bosses.length <= 3) for (const c of changes) console.log(`  ${c.expected ? ' ' : '!'} ${c.what}`);
  const wrong = changes.filter((c) => !c.expected);
  check(`cambia algo que no dan los jefes: ${wrong.map((c) => c.what).join('; ')}`, wrong.length === 0 && changes.length > 0);
  console.log(`guardado: ${bosses.length} jefes, y solo cambian ${changes.length} cosas, todas suyas`);

  // El juego sigue: abre la bolsa y anda.
  player.tap('START', 30);
  player.until('la bolsa, en el menú', () => player.menu === BAG, ['DOWN'], 1_000);
  player.tap('A', 160);
  for (const name of ['objetos', 'poke-ball', 'mt', 'bayas', 'clave']) {
    game.shot(`bolsa-${name}`);
    player.tap('RIGHT', 60);
  }
  player.until('volver de la bolsa', () => player.onField, ['B'], 1_200);
  player.talk(3);
  const before = player.place;
  player.run(40, 'LEFT');
  player.run(20);
  check('ya no anda', player.place.x !== before.x);

  // Y otra vez, con un entrenador más: la partida va en la otra copia.
  story.catchUp([], [TRAINER]);
  const more = now();
  check('el entrenador no se da', more !== after && saved() === after);
  const last = player.save();
  check('al guardar otra vez no se lee lo último', saved() === more);
  writeFileSync(join(outDir, 'historia.sav'), last);
  const { good, out } = await child([romPath, outDir, 'historia.sav', 'abrir'], true);
  check(`al volver a abrirla hay: ${out}`, good && out.trim() === more);
  console.log('guardado: se guarda dos veces, se lee siempre lo último y sigue ahí al volver a abrir');
}

async function scenes(romPath: string, outDir: string, save: string, only: readonly string[]): Promise<void> {
  let asked: string[] = [];
  let gifts = 0;
  let frames = 0;
  let tick: () => void = () => {};
  const { game, player, story, progress, go } = await open(romPath, outDir, save, () => tick());
  const { emu } = game;
  const repel = game.capability(REPEL);
  // Como la app, aunque cada menos.
  tick = () => {
    if (frames++ % 8 === 0) gifts += story.catchUp(asked).length;
    repel.apply('all');
  };
  go(QUIET_PLACE.map, QUIET_PLACE.at);
  player.unseen();
  const start = emu.saveState()!;
  const wrong: string[] = [];
  const expect = (what: string, ok: boolean) => {
    console.log(`${ok ? 'bien' : 'MAL '}  ${what}`);
    if (!ok) wrong.push(what);
  };
  /** Espera a que el juego deje mover al jugador. Si no lo hace, es una escena. */
  const inScene = () => {
    for (let i = 0, free = 0; i < 400; i++) {
      player.run(1);
      free = progress.busy() || !player.onField ? 0 : free + 1;
      if (free >= 40) return false;
    }
    return true;
  };
  for (const key of only) {
    for (const [n, visit] of VISITS[key]!.entries()) {
      const people: number[][] = [];
      for (const given of [false, true]) {
        const name = `${key}: ${visit.what}, ${given ? 'dado' : 'sin darlo'}`;
        asked = [];
        emu.loadState(start);
        player.run(2);
        progress.before(key);
        progress.put(visit.moment ?? {});
        if (given) {
          gifts = 0;
          asked = [key];
          player.run(24);
          if (gifts !== 1) expect(`${name}: no se da`, false);
        }
        try {
          if (visit.through) {
            go(visit.through.map, visit.through.at);
            player.run(16);
            player.until('la puerta', () => player.place.map === visit.map, ['DOWN'], 600);
            player.run(60);
          } else go(visit.map, visit.at);
        } catch (err) {
          // Con una escena al entrar, `go` no ve el mapa libre: basta con haber llegado.
          if (player.place.map !== visit.map) {
            game.shot(`${key}-${n + 1}-no-llega`);
            expect(`${name}: ${(err as Error).message}`, false);
            continue;
          }
        }
        player.unseen();
        let scene = inScene();
        people.push(progress.people());
        if (!scene && visit.way) {
          player.run(visit.talk ? 4 : 18, visit.way);
          player.run(16);
          if (visit.talk) player.tap('A', 20);
          scene = inScene();
        }
        const boss = bossesEmerald.find((b) => b.key === key)!;
        if (!given && !scene && boss.awayFrom.includes(visit.map)) {
          gifts = 0;
          asked = [key];
          player.run(24);
          asked = [];
          expect(`${key}: estando ya en ${visit.what}, no se da`, gifts === 0);
        }
        game.shot(`${key}-${n + 1}-${given ? 'dado' : 'sin-dar'}`);
        const wanted = visit.scene[given ? 1 : 0];
        expect(`${name}: ${wanted ? 'salta la escena' : 'no salta nada'}`, scene === wanted);
        if (given && scene && visit.ends) {
          const [variable, value] = visit.ends;
          for (let i = 0; i < 400 && (progress.variable(variable) < value || progress.busy()); i++) player.tap('A', 14);
          expect(`${name}: la escena acaba bien`, progress.variable(variable) === value && !inScene());
        }
      }
      const [before, after] = people;
      if (!after) continue;
      const moved = (ids: number[], from: number[], to: number[]) => ids.every((id) => from.includes(id) && !to.includes(id));
      if (visit.gone) expect(`${key}: ${visit.what}: se van los que tienen que irse (${before} → ${after})`, moved(visit.gone, before, after));
      if (visit.come) expect(`${key}: ${visit.what}: llegan los que tienen que llegar (${before} → ${after})`, moved(visit.come, after, before));
    }
  }
  check(`${wrong.length} comprobaciones de las escenas`, !wrong.length);
}

/** Las escenas de esos jefes, o de todos, en varios procesos. */
async function allScenes(romPath: string, outDir: string, save: string, only: readonly string[]): Promise<boolean> {
  const keys = only.length ? only : Object.keys(VISITS);
  const parts = Array.from({ length: Math.min(PARTS, keys.length) }, (_, i) => keys.filter((_key, at) => at % PARTS === i));
  const done = await Promise.all(parts.map((part) => child([romPath, outDir, save, 'escenas', ...part])));
  return done.every((d) => d.good);
}

const known = (only: readonly string[], keys: readonly string[]) => {
  const unknown = only.filter((key) => !keys.includes(key));
  if (unknown.length) throw new Error(`No hay nada que probar de ${unknown.join(', ')}. Hay: ${keys.join(', ')}`);
};

/** Para `story` y `story-scenes`: con una partida cualquiera, que solo se lee. True si todo está bien. */
export async function storyEmerald(
  what: 'guardado' | 'escenas',
  romPath: string,
  sav: string,
  only: readonly string[],
  shots: string | null,
): Promise<boolean> {
  known(only, what === 'guardado' ? bossesEmerald.map((b) => b.key) : Object.keys(VISITS));
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'sslink-historia-'));
  mkdirSync(dir, { recursive: true });
  const save = 'partida.sav';
  copyFileSync(sav, join(dir, save));
  try {
    return what === 'escenas' ? await allScenes(romPath, dir, save, only) : (await child([romPath, dir, save, 'guardado', ...only])).good;
  } finally {
    if (!shots) rmSync(dir, { recursive: true, force: true });
  }
}

/** `outDir` tiene ya `hierba.sav`. */
export async function checkStory(romPath: string, outDir: string): Promise<void> {
  const save = 'hierba.sav';
  const good = await Promise.all([child([romPath, outDir, save, 'guardado']).then((d) => d.good), allScenes(romPath, outDir, save, [])]);
  check('la historia compartida', good.every(Boolean));
}

if (require.main === module) {
  const [romPath, outDir, save, what, ...only] = process.argv.slice(2);
  const run = async () => {
    if (what === 'guardado') await saving(romPath, outDir, save, only);
    else if (what === 'escenas') await scenes(romPath, outDir, save, only);
    else console.log((await open(romPath, outDir, save)).now());
  };
  run().then(
    () => process.exit(0),
    (err: Error) => {
      console.error(`${what}: ${err.message}`);
      process.exit(1);
    },
  );
}
