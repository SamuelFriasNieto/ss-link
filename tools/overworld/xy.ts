// Los amigos en el mapa de Pokémon X e Y con el juego real (ADR 0028): aparecen, andan, corren, nadan, se les habla, caben siete, se van, se
// limpian al cargar un estado, siguen al cambiar de zona, vuelven tras una puerta y un combate y, sobre todo, no entran en la
// partida al guardar. En las capturas, una cruz donde `ON_SCREEN` dice que está cada cabeza.
import { isUnavailable, type VideoFrame } from '@ss-link/core';
import { type Actor, BATTLE, FRIEND_INTERACTION, ON_SCREEN, OVERWORLD } from '@ss-link/family-pokemon';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { friendsInXY } from '../engines';
import { inputState } from '../headless/input';
import { png } from '../headless/png';
import { closeGame, type Game3ds, play } from '../n3ds/play';

/** Con esto delante, solo abre la partida y dice cuántos amigos hay en ella y dónde está el jugador. */
export const COUNT_ONLY = '--contar';
const COUNTED = /amigos en la partida: (\d+), en (.*)/;
const ROUTE = { mapId: 259, x: 459, y: 467 };
/** «Guardar» en el menú, en la pantalla de abajo. */
const SAVE = [60, 180] as const;
/** Lo que tarda el jugador en andar una casilla y en correrla. */
const [WALK, RUN] = [14, 8];

const where = (p: { mapId: number; x: number; y: number } | null) => (p ? `mapa ${p.mapId} (${p.x},${p.y})` : 'fuera del mapa');

export async function countXY(rom: string, sav: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-mapa-'));
  try {
    const game = await play(rom, readFileSync(sav), dir);
    console.log(`amigos en la partida: ${friendsInXY(game.emu)?.length ?? '?'}, en ${where(game.position())}`);
  } finally {
    closeGame();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Abre esa partida en otro proceso: en este ya no se puede cargar otra vez el juego (ADR 0005). */
export function reopened(rom: string, saved: Uint8Array, dir: string): Promise<string> {
  const copy = join(dir, 'guardada.main');
  writeFileSync(copy, saved);
  const args = [...process.execArgv, join(__dirname, 'cli.ts'), COUNT_ONLY, rom, copy];
  return new Promise((done) =>
    execFile(process.execPath, args, { encoding: 'utf8' }, (_, stdout, stderr) => done(COUNTED.exec(stdout)?.[0] ?? `no se ha podido abrir: ${stderr.trim()}`)),
  );
}

/** True si todo está bien. */
export async function overworldXY(rom: string, sav: string, shots: string | null): Promise<boolean> {
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'sslink-mapa-'));
  mkdirSync(dir, { recursive: true });
  let right = true;
  const check = (ok: boolean, what: string) => {
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
    right &&= ok;
  };
  try {
    await friendsOnTheMap(await play(rom, readFileSync(sav), dir), rom, dir, check);
  } finally {
    closeGame();
    if (!shots) rmSync(dir, { recursive: true, force: true });
  }
  return right;
}

async function friendsOnTheMap(game: Game3ds, rom: string, dir: string, check: (ok: boolean, what: string) => void): Promise<void> {
  const { cap, emu, onFrame, position, press, run, touch } = game;
  const [overworld, onScreen, battle, talk] = [cap.get(OVERWORLD), cap.get(ON_SCREEN), cap.get(BATTLE), cap.get(FRIEND_INTERACTION)];
  if (isUnavailable(overworld)) throw new Error(overworld.reason);
  if (isUnavailable(onScreen)) throw new Error(onScreen.reason);
  if (isUnavailable(battle)) throw new Error(battle.reason);
  if (isUnavailable(talk)) throw new Error(talk.reason);

  let friends = new Map<string, Actor>();
  let seen: string[] = [];
  /** Si en algún fotograma ha habido más de los que tocan, o alguno sin la marca que lo deja fuera de la partida. */
  let wrong = '';
  onFrame(() => {
    seen = overworld.show(friends);
    const now = friendsInXY(emu) ?? [];
    if (now.length > 7) wrong ||= `${now.length} a la vez`;
    if (now.some((c) => !c.unsaved)) wrong ||= 'uno sin su marca';
  });
  /** Los que hay y se dibujan. */
  const ours = () => (friendsInXY(emu) ?? []).filter((c) => !c.bare);
  const shot = (name: string) => {
    const image = game.image();
    if (!image) return;
    const marked: VideoFrame = { ...image, rgba: image.rgba.slice() };
    const { self, friends: spots } = onScreen.where();
    for (const spot of [self, ...spots.values()]) {
      for (let d = -4; spot && d <= 4; d++) {
        for (const [x, y] of [
          [Math.round(spot.x) + d, Math.round(spot.y)],
          [Math.round(spot.x), Math.round(spot.y) + d],
        ]) {
          if (x >= 0 && y >= 0 && x < marked.width && y < 240) marked.rgba.set([255, 0, 255, 255], (y * marked.width + x) * 4);
        }
      }
    }
    png(join(dir, `${name}.png`), marked);
  };
  const me = (): Actor => {
    const now = overworld.self();
    if (typeof now === 'string' || isUnavailable(now)) throw new Error(`No está en el mapa: ${typeof now === 'string' ? now : now.reason}`);
    return now;
  };
  /** Un amigo a tantas casillas del jugador, como lo mandaría su app. */
  const beside = (dx: number, dy: number, change: Partial<Actor> = {}): Actor => {
    // Sin la ropa: con ella, que tarda en cargar, los prueba outfits.ts.
    const { outfit: _, ...from } = me();
    const [x, y] = [from.x + dx, from.y + dy];
    return { ...from, x, y, facing: 'down', look: 'girl', pace: 'walk', exact: { x: x * 16 + 8, y: y * 16 + 8, height: from.exact!.height }, ...change };
  };
  const put = async (actor: Actor, frames: number) => {
    friends = new Map([['ana', actor]]);
    await run(frames);
  };
  const stands = (actor: Actor) => {
    const [c] = ours();
    return ours().length === 1 && seen.includes('ana') && Math.hypot(c.position[0] - (actor.x + 0.5) * 18, c.position[2] - (actor.y + 0.5) * 18) < 0.1;
  };
  const crowd = () =>
    new Map(Array.from({ length: 7 }, (_, i): [string, Actor] => [`amigo-${i}`, beside((i % 4) - 2, i < 4 ? 1 : 2, { look: i % 2 ? 'boy' : 'girl' })]));
  const held = async (buttons: string[], until: () => boolean, most: number) => {
    emu.setInput(inputState(buttons));
    for (let i = 0; i < most && !until(); i++) await run(1);
    emu.setInput(inputState([]));
  };

  const fighting = () => !isUnavailable(battle.read());
  const flee = async () => {
    for (let i = 0; i < 60 && typeof overworld.self() !== 'object'; i++) await touch([160, 223], 60);
    await run(200);
  };

  // El motor lee de la ROM los exteriores, y aquí el juego avanza casi sin soltar el hilo.
  for (let i = 0; i < 50 && overworld.self() === 'away'; i++) await new Promise((wait) => setTimeout(wait, 20));
  console.log(`en ${where(position())}`);
  check(where(position()) === where(ROUTE), 'la partida fija, en su sitio');
  const alone = emu.saveState();
  await put(beside(-2, 1), 40);
  shot('1-aparece');
  check(stands(beside(-2, 1)), 'el amigo aparece donde está');
  const first = ours()[0]?.at;

  let walked = true;
  for (let i = 1; i <= 4; i++) {
    await put(beside(-2 + i, 1, { facing: 'right' }), WALK);
    walked &&= ours()[0]?.action === 26 && ours()[0].facing === 3;
    if (i === 2) shot('2-andando');
  }
  await run(30);
  check(walked && stands(beside(2, 1)) && ours()[0].at === first && ours()[0].action === 1, 'anda cuatro casillas siendo el mismo, y se para');
  shot('2-parado');
  let ran = true;
  for (let i = 1; i <= 4; i++) {
    await put(beside(2 - i, 1, { facing: 'left', pace: 'run' }), RUN);
    ran &&= i === 1 || (ours()[0]?.action === 27 && ours()[0].facing === 2);
    if (i === 3) shot('3-corriendo');
  }
  await run(30);
  check(ran && stands(beside(-2, 1)), 'y corriendo, de vuelta');
  await put(beside(4, 2, { look: 'boy' }), 40);
  shot('4-chico');
  check(stands(beside(4, 2)) && ours()[0].model === 147, 'cambia de aspecto y de sitio de golpe');

  await put(beside(-2, 1, { pace: 'surf' }), 40);
  const swims = ours()[0]?.position[1] < me().exact!.height * 1.125 - 11 && ours()[0].action === 1;
  await put(beside(0, 3, { pace: 'surf' }), 5);
  shot('5-surf');
  check(swims && ours()[0].action === 27 && ours()[0].facing === 7, 'haciendo Surf va hundido, y en diagonal mira en diagonal');
  for (const pace of ['bike', 'ride', 'skate'] as const) {
    await put(beside(-2, 1, { pace }), 40);
    await put(beside(1, 1, { pace, facing: 'right' }), 6);
    check(ours()[0]?.action === 27 && ours()[0].facing === 3, `con paso ${pace}, corre`);
  }

  friends = crowd();
  await run(120);
  shot('5-siete');
  check(ours().length === 7 && seen.length === 7, `caben siete (hay ${ours().length})`);
  const full = emu.saveState();
  await press('X', 90);
  shot('6-menu');
  check(ours().length === 7, 'con el menú abierto siguen ahí');
  await press('B', 90);
  // El jugador se vuelve hacia el amigo y le habla. Sin nadie escuchando no pasa nada.
  for (let i = 0; i < 3; i++) {
    await put(beside(0, 1), 60);
    await press('DOWN', 20, 2);
    await press('A', 60);
    if (!fighting() && typeof overworld.self() === 'object') break;
    console.log('      ha salido un salvaje al girarse: se repite');
    await flee();
  }
  check(talk.peer === null && typeof overworld.self() === 'object' && stands(friends.get('ana')!), 'hablarle a un amigo sin que nadie escuche no hace nada');
  // Se intenta ir a un lado, donde no hay nadie: el jugador se gira en cuanto puede.
  const turns = async (way: string) => {
    const from = me();
    await press(way, 20, 4);
    return me().facing !== from.facing || me().x !== from.x;
  };
  talk.listen();
  for (let i = 1; i <= 3; i++) {
    await press('A', 200);
    const opened = talk.peer === 'ana';
    if (i === 1) shot('6-hablando');
    const stuck = !(await turns('LEFT'));
    talk.cancel();
    await run(5);
    check(opened && stuck && talk.peer === null, `al hablarle, el jugador se queda quieto mirándole hasta que se suelta (${i})`);
  }
  const talking = async () => (await press('A', 30), talk.peer === 'ana');
  check(await talking(), '  y otra vez, con un estado de a medias');
  const midway = emu.saveState();
  talk.cancel();
  await run(20);
  emu.loadState(midway!);
  await run(20);
  check(talk.peer === null && (await turns('LEFT')), '  que al cargarlo suelta al jugador');
  while (fighting() || typeof overworld.self() !== 'object') await flee();

  friends = new Map();
  await run(20);
  check(ours().length === 0, 'al irse de la sala desaparecen');
  for (let i = 1; i <= 3; i++) {
    check(!!full && emu.loadState(full), `carga un estado que los tiene dentro (${i})`);
    await run(40);
    check(ours().length === 0, '  y los limpia');
  }
  check(!!alone && emu.loadState(alone), 'vuelve a un estado de antes de que hubiera ninguno');
  friends = crowd();
  await run(200);
  check(ours().length === 7, '  y pueden volver a aparecer');

  // Andando a la zona de al lado, y de vuelta, con los siete alrededor: el juego quita a los de la zona que deja y descarga
  // sus modelos. Por el camino puede salir un salvaje.
  const cross = async (way: string) => {
    const from = position()?.mapId;
    let steps = 0;
    const there = () => {
      if (typeof overworld.self() === 'object' && steps++ % 20 === 0) friends = crowd();
      return (position()?.mapId ?? from) !== from;
    };
    for (let i = 0; i < 6 && !there(); i++) {
      await held([way, 'B'], () => there() || fighting(), 400);
      if (fighting()) await flee();
    }
    await run(60);
    shot(`7-hacia-${way}`);
    check(there() && ours().length === 7, `andando a la zona de al lado (${where(position())}) siguen los siete (hay ${ours().length})`);
  };
  await cross('DOWN');
  const bridge = emu.saveState();
  await cross('UP');

  // La tienda de Pueblo Acuarela: por una puerta el juego quita a todos, y dentro se habla con el tendero.
  emu.loadState(bridge!);
  const crowded = async () => {
    friends = crowd();
    await run(150);
    return ours().length === 7 && seen.length === 7;
  };
  await held(['DOWN', 'B'], () => (position()?.y ?? 0) >= 531, 400);
  await held(['RIGHT', 'B'], () => (position()?.x ?? 0) >= 468, 200);
  const street = position()?.mapId;
  await crowded();
  for (let i = 0; i < 6 && position()?.mapId === street; i++) {
    await held(['DOWN'], () => false, 14);
    await held(['RIGHT'], () => false, 20);
    await run(60);
  }
  await run(180);
  check(position()?.mapId === 10 && (await crowded()), `por una puerta (${where(position())}), dentro están los siete (hay ${ours().length})`);
  await held(['RIGHT'], () => false, 120);
  await press('A', 60);
  shot('8-tendero');
  const counter = where(position());
  await press('LEFT', 30);
  check(where(position()) === counter && ours().length === 7, 'hablando con el tendero, el jugador está quieto y los siete siguen ahí');
  for (let i = 0; i < 8; i++) await press('B', 50);
  await held(['LEFT'], () => position()?.mapId === street, 300);
  await run(180);
  check(position()?.mapId === street && (await crowded()), `y de vuelta en la calle, también (hay ${ours().length})`);

  emu.loadState(alone!);
  // Un combate salvaje, con todos en el mapa.
  await run(5);
  friends = crowd();
  await run(200);
  for (let i = 0; i < 160 && !fighting(); i++) await press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
  check(fighting() && overworld.self() === 'away' && seen.length === 0, 'un combate salvaje, con siete en el mapa');
  await flee();
  shot('9-tras-el-combate');
  check(typeof overworld.self() === 'object' && ours().length === 7, `  y al volver, los siete (hay ${ours().length})`);

  const before = emu.saveRam();
  await press('X', 120);
  await touch(SAVE, 200);
  for (let i = 0; i < 6; i++) await press('A', 100);
  shot('10-guardando');
  const after = emu.saveRam();
  const saved = !!after && !!before && Buffer.compare(after, before) !== 0;
  check(saved && ours().length === 7, 'la partida se guarda con los siete en el mapa');
  check(!wrong, `en todo momento, siete como mucho y todos con su marca${wrong ? `: ${wrong}` : ''}`);
  const at = where(position());
  closeGame();
  if (saved) {
    let found = await reopened(rom, after, dir);
    // Con el equipo muy cargado, alguna vez el juego no llega a tiempo al mapa. Una partida estropeada fallaría las dos.
    if (!COUNTED.test(found)) {
      console.log(`      al abrirla no ha llegado al mapa; se repite (${found.split('\n')[0]})`);
      found = await reopened(rom, after, dir);
    }
    check(COUNTED.exec(found)?.[1] === '0' && found.endsWith(at), `la partida guardada está limpia (${found})`);
  }
}
