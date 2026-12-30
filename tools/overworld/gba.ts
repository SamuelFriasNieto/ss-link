// Los amigos en el mapa de Pokémon Esmeralda (ADR 0028), con el motor de la app y una partida en Villa Raíz: `inicial.sav`, de
// `emerald`. Cinco casos a la vez, cada uno en su proceso:
// - `ver`: aparece, anda, corre, en bici, con Surf, los dos aspectos, siete a la vez, estados y volver de una pantalla;
// - `guardar`: con siete a la vista y a 5×, y que al reabrir la partida sin nosotros no haya nadie de más;
// - `hablar`: pulsar A ante un amigo, con y sin nadie que escuche, y ante alguien del juego con un amigo encima y otro andando, con el texto instantáneo;
// - `mapas`: a uno se le ve desde el mapa de al lado y al cruzar, y una casa;
// - `agua`: con Surf los dos, buceando, y junto a un charco que refleja.
// Uso (desde la raíz): pnpm --filter @ss-link/tools overworld -- <rom> <inicial.sav> [carpeta-de-capturas]
import { isUnavailable, type VideoFrame } from '@ss-link/core';
import { type Actor, FRIEND_INTERACTION, INSTANT_TEXT, ON_SCREEN, OVERWORLD } from '@ss-link/family-pokemon';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openGame } from '../emerald/game';
import { Player } from '../emerald/player';
import { emeraldFriends as AT, emeraldMount, emeraldPlay, warpEmerald } from '../engines';
import { png } from '../headless/png';

const CASES = ['ver', 'guardar', 'hablar', 'mapas', 'agua'] as const;
type Case = (typeof CASES)[number] | 'contar';
/** En la Ruta 124, un sitio con agua alrededor por el que se bucea, y el de debajo. */
const SEA = { map: 0x0027, x: 15, y: 27 };
const DEEP = { map: 0x0032, x: 15, y: 27 };
/** Tierra con un charco debajo. */
const PUDDLE = { map: 0x001a, x: 12, y: 105 };
const MAP = { town: 0x0009, route101: 0x0010, house: 0x0100 };

async function run(name: Case, romPath: string, savPath: string, shots: string): Promise<boolean> {
  let good = true;
  const check = (ok: boolean, what: string) => {
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${name}: ${what}`);
    good &&= ok;
  };
  const game = await openGame(romPath, shots || tmpdir());
  const { emu } = game;
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const overworld = game.capability(OVERWORLD);
  const screen = game.capability(ON_SCREEN);
  let friends = new Map<string, Actor>();
  let seen: string[] = [];
  let watching = false;
  let speed = 1;
  let ticks = 0;
  const player = new Player(emu, () => {
    if (watching && ticks++ % speed === 0) {
      overworld.self();
      seen = overworld.show(friends);
    }
  });
  const view = (address: number, length: number) => {
    const raw = emu.read('main', { address, length })!.raw;
    return new DataView(raw.buffer, raw.byteOffset, length);
  };
  /** Los personajes del mapa, tal como los tiene el juego. */
  const people = () =>
    Array.from({ length: AT.object.count }, (_, i) => view(emeraldPlay.objects + i * AT.object.size, AT.object.size))
      .filter((o) => o.getUint8(0) & 1)
      .map((o) => ({
        id: o.getUint8(AT.object.id),
        graphic: o.getUint8(AT.object.graphic),
        x: o.getInt16(AT.object.x, true) - 7,
        y: o.getInt16(AT.object.y, true) - 7,
      }));
  const ours = () => people().filter((o) => o.id >= AT.ids.from && o.id <= AT.ids.to);
  const locked = () => view(AT.locked, 1).getUint8(0) !== 0;
  const alive = () => {
    const before = view(AT.frames, 4).getUint32(0, true);
    player.run(10);
    return view(AT.frames, 4).getUint32(0, true) !== before;
  };
  const shot = (what: string) => {
    const image = game.image();
    if (!shots || !image) return;
    const marked: VideoFrame = { ...image, rgba: image.rgba.slice() };
    const { self, friends: spots } = screen.where();
    for (const spot of [self, ...spots.values()]) {
      for (let d = -2; spot && d <= 2; d++) {
        for (const [x, y] of [
          [Math.round(spot.x) + d, Math.round(spot.y)],
          [Math.round(spot.x), Math.round(spot.y) + d],
        ]) {
          if (x >= 0 && y >= 0 && x < marked.width && y < marked.height) marked.rgba.set([255, 0, 255, 255], (y * marked.width + x) * 4);
        }
      }
    }
    png(join(shots, `${name}-${what}.png`), marked);
  };
  const me = (): Actor => {
    const self = overworld.self();
    if (typeof self === 'string' || isUnavailable(self)) throw new Error(`No hay mapa: ${JSON.stringify(self)}`);
    return self;
  };

  player.until('la partida', () => player.place.map !== 0 && view(emeraldPlay.header, 4).getUint32(0, true) !== 0, ['A', 'START'], 6_000);
  player.run(200);
  player.knowField();
  if (name === 'contar') {
    console.log(`amigos en la partida: ${ours().length}, personajes: ${people().length}`);
    return true;
  }
  watching = true;
  player.run(5);
  const here = me();
  console.log(`      ${name}: ${JSON.stringify(here)}`);
  const ana: Actor = { ...here, x: here.x - 1, y: here.y + 1, facing: 'down', look: 'girl', pace: 'walk' };
  const luis: Actor = { ...ana, x: here.x + 1, look: 'boy' };
  const put = (list: Record<string, Actor>, frames: number) => {
    friends = new Map(Object.entries(list));
    player.run(frames);
  };
  const versionId = game.match.versionId ?? '';
  const seven = () =>
    Object.fromEntries(
      Array.from({ length: 7 }, (_, i): [string, Actor] => [
        `amigo-${i}`,
        { ...ana, x: here.x - 3 + i, y: here.y + 1 + (i % 2), look: i % 2 ? 'boy' : 'girl', pace: i === 6 ? 'surf' : 'walk' },
      ]),
    );
  /** Dónde está ese amigo, contado desde ti. */
  const near = (id: number) => {
    const o = ours().find((c) => c.id === id);
    const you = people().find((c) => c.id === AT.player)!;
    return o ? `${o.x - you.x},${o.y - you.y}` : 'nada';
  };

  if (name === 'ver') {
    put({ ana, luis }, 60);
    shot('1-dos');
    check(seen.length === 2 && near(200) === '-1,1' && near(201) === '1,1', `aparecen los dos en su sitio (${near(200)} y ${near(201)})`);
    for (let i = 1; i <= 3; i++) {
      put({ ana: { ...ana, x: ana.x - i, facing: 'left' }, luis: { ...luis, x: luis.x + i, facing: 'right', pace: 'run' } }, 10);
      if (i === 2) shot('2-andando');
      player.run(8);
    }
    player.run(20);
    check(near(200) === '-4,1' && near(201) === '4,1' && ours().length === 2, `andan y corren tres casillas (${near(200)} y ${near(201)})`);
    put({ ana: { ...ana, pace: 'bike' }, luis: { ...luis, pace: 'bike', facing: 'right' } }, 60);
    shot('3-bici');
    check(ours().length === 2, 'en bici');
    put({ ana: { ...ana, pace: 'surf' }, luis: { ...luis, pace: 'surf', facing: 'right' } }, 60);
    shot('4-surf');
    check(ours().length === 2 && mounts() === 2, `con Surf, cada uno con su Pokémon (${mounts()})`);
    put({ ana, luis }, 60);
    check(mounts() === 0, 'al bajar no queda ninguno suelto');
    put(seven(), 90);
    shot('5-siete');
    check(ours().length === 7 && mounts() === 1, `caben siete (${ours().length})`);
    const state = emu.saveState()!;
    put({}, 40);
    check(ours().length === 0 && mounts() === 0, 'al irse no queda nadie');
    check(emu.loadState(state), 'carga un estado con los siete');
    player.run(40);
    check(ours().length === 0 && mounts() === 0 && alive(), '  y se quitan, y el juego sigue');
    put({ ana, luis }, 60);
    player.tap('START', 30);
    shot('6-menu');
    check(ours().length === 2, 'siguen con el menú abierto');
    player.until('una pantalla', () => !player.onField, ['A'], 600);
    player.run(100);
    player.until('volver', () => player.onField, ['B'], 1_200);
    player.run(90);
    player.talk(2);
    player.run(30);
    shot('7-vuelta');
    check(ours().length === 2 && seen.length === 2, 'y al volver de otra pantalla');
  } else if (name === 'guardar') {
    put(seven(), 90);
    speed = 5;
    const sav = player.save();
    speed = 1;
    player.run(60);
    shot('despues');
    check(ours().length === 7 && alive(), `mientras se guarda y después siguen los siete (${ours().length})`);
    const work = mkdtempSync(join(tmpdir(), 'ss-esmeralda-sav-'));
    writeFileSync(join(work, 'guardada.sav'), sav);
    const said = await child('contar', romPath, join(work, 'guardada.sav'), '');
    rmSync(work, { recursive: true, force: true });
    const counted = /amigos en la partida: (\d+)/.exec(said.text)?.[1];
    check(counted === '0', `en la partida no hay ninguno (${counted ?? said.text})`);
  } else if (name === 'hablar') {
    check(game.capability(INSTANT_TEXT).apply(true) === true, 'con el texto instantáneo puesto a la vez');
    const ahead = (from: Actor): Actor => {
      const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[from.facing];
      return { ...from, x: from.x + dx, y: from.y + dy };
    };
    /** Pulsa A unas veces, y dice si ha abierto algo. */
    const talks = () => {
      let opened = false;
      for (let i = 0; i < 4 && !opened; i++) {
        player.run(4, 'A');
        player.run(20);
        opened = locked();
      }
      return opened;
    };
    // Donde sin él no haya nada que leer: abajo, lejos del cartel.
    player.to(player.place.x + 1, player.place.y + 1);
    put({}, 20);
    check(!talks(), 'en la casilla de prueba no hay nada que leer');
    put({ ana: { ...ahead(me()), look: 'girl' } }, 40);
    shot('1-ante-un-amigo');
    check(seen.length === 1 && !talks() && alive() && player.onField, 'si nadie escucha, pulsar A ante un amigo no hace nada, y el juego sigue');
    const talk = game.capability(FRIEND_INTERACTION);
    talk.listen();
    /** Intenta apartarse del amigo, y dice si se ha movido. */
    const moves = () => {
      const from = player.place;
      player.run(40, 'LEFT');
      player.run(20);
      return player.place.x !== from.x || player.place.y !== from.y;
    };
    const greet = () => {
      put({}, 20);
      put({ ana: { ...ahead(me()), look: 'girl' } }, 40);
      player.run(4, 'A');
      player.run(10);
      return talk.peer === 'ana';
    };
    check(greet() && !moves() && !talks() && talk.peer === 'ana' && !locked(), 'si alguien escucha, dice con quién, y el jugador se queda quieto');
    shot('2-hablando-con-ana');
    const waiting = emu.saveState()!;
    talk.cancel();
    check(moves() && talk.peer === null, '  al soltarlo, se mueve');
    check(emu.loadState(waiting), '  carga un estado guardado mientras se hablaba');
    player.run(5);
    check(moves() && talk.peer === null, '  y no se queda parado');
    check(greet(), '  se le puede volver a hablar');
    watching = false;
    player.run(70);
    check(moves(), '  si la app deja de mirar, la espera caduca');
    watching = true;
    speed = 5;
    player.run(20);
    check(greet() && !moves(), '  y a 5×, igual');
    speed = 1;
    talk.cancel();
    player.run(5);
    let now = me();
    // Los vecinos se mueven: se prueba hasta pillar a uno.
    for (let i = 0; i < 10 && !locked(); i++) {
      put({}, 20);
      player.nextTo(player.people()[0]);
      now = me();
      put({ encima: ahead(now), luis: { ...now, x: now.x + 1, y: now.y + 2, look: 'boy' } }, 16);
      player.run(4, 'A');
      player.run(30);
    }
    check(locked() && seen.includes('encima') && talk.peer === null, 'con un amigo encima, se habla con quien hay debajo');
    const before = near(201);
    put({ luis: { ...now, x: now.x + 3, y: now.y + 2, look: 'girl' }, encima: ahead(now) }, 80);
    shot('3-hablando-con-un-vecino');
    check(locked() && ours().length === 2 && near(201) !== before, `mientras, los amigos andan (de ${before} a ${near(201)})`);
    player.until('acabar de hablar', () => !locked(), ['B'], 2_000);
    player.run(30);
    check(ours().length === 2, 'y siguen al terminar');
  } else if (name === 'agua') {
    const go = (to: typeof SEA) => {
      warpEmerald(emu, versionId, to, (frames) => player.run(frames));
      player.until('llegar', () => player.place.map === to.map && player.onField && !locked(), [], 1_000);
      player.run(60);
    };
    for (const [what, place, own] of [
      ['surf', SEA, 1],
      ['buceo', DEEP, 0],
    ] as const) {
      put({}, 10);
      go(place);
      const now = me();
      check(now.pace === 'surf', `${what}: vas por el agua (${now.pace})`);
      put({ ana: { ...now, x: now.x - 2, look: 'girl' }, luis: { ...now, x: now.x + 2, look: 'boy' } }, 60);
      check(ours().length === 2 && mounts() === own * 3, `${what}: se ven los dos (${ours().length}), con ${mounts()} Pokémon en total`);
      put({ ana: { ...now, x: now.x - 2, y: now.y + 1, look: 'girl', facing: 'left' }, luis: { ...now, x: now.x + 3, look: 'boy', facing: 'right' } }, 40);
      shot(what);
      check(near(200) === '-2,1' && near(201) === '3,0' && alive(), `${what}: y se mueven (${near(200)} y ${near(201)})`);
      player.tap('DOWN', 30);
      check(ours().length === 2 && mounts() === own * 3, `${what}: y tú también`);
    }
    put({}, 10);
    go(PUDDLE);
    const now = me();
    put({ ana: { ...now, x: now.x + 1, look: 'girl' }, luis: { ...now, x: now.x - 1, look: 'boy' } }, 60);
    shot('charco');
    check(ours().length === 2 && alive() && mounts() === 0, 'junto a un charco, el juego sigue');
  } else {
    // Al borde de arriba, con un amigo al otro lado.
    player.cross(MAP.route101, 'UP');
    const beyond = me();
    check(
      beyond.outdoors && beyond.area === here.area && Math.abs(beyond.y - here.y) < 40,
      `la casilla sigue de un mapa a otro (${here.x},${here.y} y ${beyond.x},${beyond.y})`,
    );
    put({ ana: { ...beyond, x: beyond.x + 1, look: 'girl', pace: 'walk' } }, 40);
    const there = near(200);
    player.cross(MAP.town, 'DOWN');
    player.run(40);
    const back = me();
    check(
      seen.length === 1 && near(200) === `${beyond.x + 1 - back.x},${beyond.y - back.y}`,
      `de vuelta, se le ve al otro lado (${there}, y ahora ${near(200)})`,
    );
    shot('1-al-otro-lado');
    player.enter(MAP.house, 'UP');
    player.run(40);
    check(me().outdoors === false && seen.length === 0 && ours().length === 0, 'dentro de una casa ya no');
    const inside = me();
    put({ ana: { ...inside, x: inside.x + 1, look: 'girl' } }, 40);
    shot('2-en-casa');
    check(near(200) === '1,0', `y se ve a quien está en ella (${near(200)})`);
  }
  return good;

  function mounts(): number {
    const { count, size, routine, marks } = AT.sprite;
    const all = view(AT.sprites, count * size);
    const mount = emeraldMount(versionId) | 1;
    return Array.from({ length: count }, (_, i) => i * size).filter((at) => all.getUint8(at + marks) & 1 && all.getUint32(at + routine, true) === mount).length;
  }
}

async function child(name: Case, romPath: string, savPath: string, shots: string): Promise<{ ok: boolean; text: string }> {
  const proc = spawn(process.execPath, [...process.execArgv, __filename, romPath, savPath, shots, name], { stdio: ['ignore', 'pipe', 'pipe'] });
  const said: Buffer[] = [];
  for (const stream of [proc.stdout, proc.stderr]) stream.on('data', (d: Buffer) => said.push(d));
  const code = await new Promise((done) => proc.on('close', done));
  return { ok: code === 0, text: Buffer.concat(said).toString() };
}

/** Los casos, a la vez. */
export async function overworldGba(romPath: string, savPath: string, shots: string | null): Promise<boolean> {
  const all = await Promise.all(CASES.map((name) => child(name, romPath, savPath, shots ?? '')));
  all.forEach(({ text }) => process.stdout.write(text));
  return all.every(({ ok }) => ok);
}

if (require.main === module) {
  const [romPath, savPath, shots, name] = process.argv.slice(2);
  run(name as Case, romPath, savPath, shots).then(
    (ok) => process.exit(ok ? 0 : 1),
    (err: Error) => {
      console.error(`FALLO ${name}: ${err.message}`);
      process.exit(1);
    },
  );
}
