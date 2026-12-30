// Los salvajes de Pokémon Esmeralda (`WILD_ENCOUNTERS`), contra los que salen de verdad: lleva una copia de la partida a cada
// sitio, provoca unos cuantos encuentros, cada vez con otra suerte, y mira que todos estén en lo que dice el motor. También lo
// que se sale de las tablas: un brote, el errante, la Cueva Cambiante, el Pike y las casillas de Feebas, una por una.
// Cada caso, en su proceso, desde la `hierba.sav` de `cli.ts`: continúa en otro mapa, como hace el juego en algunas escenas.
import { isUnavailable } from '@ss-link/core';
import { BATTLE, internalSpecies3, type PartyMon, POSITION, speciesName, WILD_ENCOUNTERS, type WildGroup } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { emeraldPlay, emeraldWild as AT, setEmeraldTeam } from '../engines';
import { check, openGame, ready } from './game';
import { Player, type Tile } from './player';

const [ROUTE_102, ROUTE_119, GRANITE_CAVE, ALTERING_CAVE, PIKE_ROOM, PYRAMID_FLOOR] = [0x0011, 0x0022, 0x1807, 0x186a, 0x1a27, 0x1a1a];
const [LATIOS, SEEDOT, FEEBAS] = [381, 273, 349];
const TEAM: PartyMon[] = [partyMon({ pid: 0x222, species: 260, nickname: 'PRUEBA', level: 60, hp: 400, maxHp: 400 })];
/** El lado de una casilla desde el que se mira. */
const SIDES = [['UP', 0, 1], ['DOWN', 0, -1], ['LEFT', 1, 0], ['RIGHT', -1, 0]] as const;
const half = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);

interface Case {
  map: number;
  /** Si se aparece por la primera puerta del mapa. En la Ruta 119, en el agua; en la 102 ya se está. */
  door?: true;
  /** O en esta casilla. */
  at?: Tile;
  method: 'grass' | 'surf' | 'rod';
  /** Cuántos encuentros, como mucho. */
  meetings: number;
  /** Lo que tiene que salir alguna vez: entonces ya no hacen falta más. */
  must?: number;
  /** Un sitio de los seis de Feebas, o uno que no lo es. */
  spot?: number | 'none';
  /** Lo que se cambia en la partida, y lo que se cambia ya en el mapa. */
  save?: (write: (at: number, bytes: Uint8Array) => void) => void;
  here?: (write: (address: number, bytes: Uint8Array) => void) => void;
}

const CASES: Record<string, Case> = {
  ruta: { map: ROUTE_102, method: 'grass', meetings: 15 },
  brote: { map: ROUTE_102, method: 'grass', meetings: 15, must: SEEDOT, save: (write) => (write(AT.outbreak, new Uint8Array([...half(internalSpecies3(SEEDOT)!), 17, 0, 3, 0, 0, 0, ...half(117, 106, 73, 0), 0, 50, ...half(5)]))) },
  errante: {
    map: ROUTE_102, method: 'grass', meetings: 25, must: LATIOS,
    save: (write) => write(AT.roamer, new Uint8Array([0, 0, 0, 0, 1, 2, 3, 4, ...half(internalSpecies3(LATIOS)!, 100), 40, 0, 0, 0, 0, 0, 0, 1])),
    here: (write) => write(AT.roamerMap, Uint8Array.of(0, 17)),
  },
  cueva: { map: GRANITE_CAVE, door: true, method: 'grass', meetings: 12 },
  cambiante: { map: ALTERING_CAVE, door: true, method: 'grass', meetings: 3, must: 179, save: (write) => write(AT.cave, half(1)) },
  pike: { map: PIKE_ROOM, at: { x: 4, y: 15 }, method: 'grass', meetings: 12 },
  piramide: { map: PYRAMID_FLOOR, door: true, method: 'grass', meetings: 8 },
  agua: { map: ROUTE_119, method: 'surf', meetings: 12, spot: 'none' },
  ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`feebas-${i + 1}`, { map: ROUTE_119, method: 'rod', meetings: 16, spot: i, must: FEEBAS }])),
  'sin-feebas': { map: ROUTE_119, method: 'rod', meetings: 14, spot: 'none' },
};
/** En la Ruta 119, una casilla de agua a la que se llega, para mirar desde ahí las de Feebas. */
const IN_RIVER: Tile = { x: 18, y: 18 };
/** Intentos por encuentro: casi la mitad de las veces no pican, y andando puede no salir nadie. */
const TRIES = 6;
const ENOUGH = 3;

async function meet(name: string, romPath: string, outDir: string): Promise<void> {
  const { map, door, at: entrance, method, meetings, must, spot, save, here } = CASES[name];
  const game = await openGame(romPath, outDir);
  const { emu } = game;
  emu.writeSaveRam(new Uint8Array(readFileSync(join(outDir, 'hierba.sav'))));
  const [battle, position, wild] = [game.capability(BATTLE), game.capability(POSITION), game.capability(WILD_ENCOUNTERS)];
  const player = new Player(emu);
  const view = (address: number, length: number) => {
    const raw = emu.read('main', { address, length })!.raw;
    return new DataView(raw.buffer, raw.byteOffset, length);
  };
  const u32 = (address: number) => view(address, 4).getUint32(0, true);
  const write = (address: number, bytes: Uint8Array) => check(`escribir en 0x${address.toString(16)}`, emu.write('main', address, bytes));
  const inSave = (at: number, bytes: Uint8Array) => write(u32(emeraldPlay.block) + at, bytes);
  const foe = () => {
    const now = battle.read();
    return isUnavailable(now) ? null : (now.foes[0]?.mons[0] ?? null);
  };
  const arrive = (to: number) => {
    player.until(`el mapa ${to}`, () => player.place.map === to && u32(emeraldPlay.header) !== 0, ['A', 'START'], 8_000);
    player.run(200);
  };
  /** Guarda para seguir en otro sitio y reinicia, con los cuatro botones del propio juego. */
  const go = (to: number, at?: Tile) => {
    const flags = u32(AT.block2) + AT.elsewhere.at;
    write(flags, Uint8Array.of(view(flags, 1).getUint8(0) | AT.elsewhere.bit));
    inSave(AT.destination, new Uint8Array([to >> 8, to & 0xff, at ? 0xff : 0, 0, ...half(at?.x ?? 0, at?.y ?? 0)]));
    player.save();
    player.run(10, 'A', 'B', 'START', 'SELECT');
    player.until('el reinicio', () => u32(emeraldPlay.header) === 0, [], 600);
    arrive(to);
    player.until('el mapa libre', () => player.onField, ['B'], 2_000);
  };
  /** Los que dice el motor, cuando ya ha leído la ROM. */
  const groups = async (): Promise<WildGroup[]> => {
    wild.here();
    check('no se leen los salvajes de la ROM', (await wild.all!()) !== null);
    return ready(wild.here()).groups;
  };

  try {
    arrive(ROUTE_102);
    player.knowField();
    setEmeraldTeam(emu, TEAM);
    save?.(inSave);
    if (method === 'rod') {
      inSave(AT.registered, half(AT.oldRod));
      inSave(AT.keyItems, half(AT.oldRod, 1 ^ (u32(u32(AT.block2) + AT.key) & 0xffff)));
    }
    /** Hacia dónde mirar, para pescar. */
    let look: string = 'UP';
    if (spot !== undefined) {
      go(map, IN_RIVER);
      const tiles = (await groups()).find((g) => g.tiles)?.tiles;
      check(`casillas de Feebas: ${JSON.stringify(tiles)}`, tiles?.length === 6);
      const { isWater } = player.ground();
      const isSpot = (t: Tile) => tiles!.some((s) => s.x === t.x && s.y === t.y);
      const target = spot === 'none' ? IN_RIVER : tiles![spot];
      check('la casilla de comparación es de Feebas', spot !== 'none' || !isSpot(target));
      const side = SIDES.find(([, x, y]) => isWater({ x: target.x + x, y: target.y + y }));
      if (!side) throw new Error(`Sin agua al lado de ${JSON.stringify(target)}`);
      look = side[0];
      go(map, { x: target.x + side[1], y: target.y + side[2] });
    } else if (door || entrance) go(map, entrance);
    here?.(write);
    if (door || entrance) player.unseen();

    const said = await groups();
    const at = ready(position.read());
    game.shot(`salvajes-${name}`);
    check(`está en el mapa ${at.mapId}`, at.mapId === map);
    const mine = said.filter((g) => (method === 'rod' ? g.method === 'old-rod' || g.method === 'any-rod' : g.method === method) && g.active !== false && g.variant !== 'event');
    check('el motor no da nada para este método', mine.length > 0);

    if (method === 'grass' && map === ROUTE_102) player.toGrass();
    /** De un lado a otro entre dos casillas, lejos de la puerta. */
    let [there, back] = ['LEFT', 'RIGHT'];
    if (method !== 'rod' && map !== ROUTE_102) {
      const start = emu.saveState()!;
      const ways = [['UP', 'DOWN'], ['DOWN', 'UP'], ['LEFT', 'RIGHT'], ['RIGHT', 'LEFT']];
      const way = ways.find(([forth]) => {
        emu.loadState(start);
        const from = player.place;
        player.run(60, forth);
        const to = player.place;
        return player.onField && to.map === map && Math.abs(to.x - from.x) + Math.abs(to.y - from.y) >= 2;
      });
      if (!way) throw new Error('No hay por dónde andar');
      [back, there] = way;
      player.run(20);
    }
    const base = emu.saveState()!;
    const seen = new Map<string, number>();
    const met = (): PartyMon | null => {
      const mon = foe();
      return mon && mon.species ? mon : null;
    };
    const walk = () => {
      if (map === ROUTE_102) player.stroll('un salvaje', () => met() !== null);
      else for (let i = 0; i < 400 && !met(); i++) player.run(12, i % 2 ? back : there);
    };
    const cast = () => {
      // Al aparecer mira hacia abajo: pulsar hacia donde ya se mira es andar.
      if (look !== 'DOWN') player.run(4, look);
      player.run(16);
      const tasks = () => Array.from({ length: AT.tasks.count }, (_, i) => view(AT.tasks.at + i * AT.tasks.size, AT.tasks.size)).filter((t) => t.getUint8(AT.tasks.active));
      const before = new Set(tasks().map((t) => t.getUint32(0, true)));
      player.run(6, 'SELECT');
      for (let i = 0, idle = 0; i < 1_200 && idle < 60 && !met(); i++) {
        const fishing = tasks().filter((t) => !before.has(t.getUint32(0, true)));
        idle = fishing.length || !player.onField ? 0 : idle + 1;
        if (fishing.some((t) => t.getInt16(AT.tasks.step, true) === AT.bite)) player.tap('A', 2);
        else player.run(1);
        // Ha picado: queda pasar su texto.
        if (i > 300 && i % 40 === 0) player.tap('A', 2);
      }
    };
    for (let i = 1, count = 0; count < meetings && !(must !== undefined && count >= ENOUGH && seen.has(speciesName(must))); i++) {
      if (i > meetings * TRIES) throw new Error(`En ${JSON.stringify(player.place)}, mirando a ${look}: solo ${count} encuentros en ${i} intentos y ${player.frames} fotogramas`);
      emu.loadState(base);
      player.run(i * 7);
      if (method === 'rod') cast();
      else walk();
      const mon = met();
      if (!mon) continue;
      count++;
      const { species, level } = mon;
      const known = mine.some((g) => g.mons.some((m) => m.species === species && level >= m.min && level <= m.max));
      check(`ha salido ${speciesName(species)} al ${level}, y el motor dice ${mine.flatMap((g) => g.mons).map((m) => `${speciesName(m.species)} ${m.min}-${m.max}`).join(', ')}`, known);
      check('Feebas fuera de sus casillas', species !== FEEBAS || typeof spot === 'number');
      seen.set(speciesName(species), (seen.get(speciesName(species)) ?? 0) + 1);
    }
    check(`no ha salido ${must && speciesName(must)}`, must === undefined || seen.has(speciesName(must)));
    console.log(`${name} (${player.frames} fotogramas): ${[...seen].map(([species, n]) => `${species} ${n}`).join(', ')} · el motor: ${mine.flatMap((g) => g.mons.map((m) => `${speciesName(m.species)} ${m.chance} %${g.rate ? ` de ${g.rate} %` : ''}`)).join(', ')}`);
  } catch (err) {
    game.shot(`parado-${name}`);
    throw new Error(`${name}: ${(err as Error).message}. Mira parado-${name}.png`, { cause: err });
  }
}

/** Todos los casos, unos cuantos a la vez. `outDir` tiene ya `hierba.sav`. */
export async function checkWild(romPath: string, outDir: string, names = Object.keys(CASES)): Promise<void> {
  const queue = [...names];
  const failed: string[] = [];
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const child = spawn(process.execPath, [...process.execArgv, __filename, romPath, outDir, '--caso', name], { stdio: ['ignore', 'pipe', 'pipe'] });
      const said: Buffer[] = [];
      for (const stream of [child.stdout, child.stderr]) stream.on('data', (d: Buffer) => said.push(d));
      if ((await new Promise((done) => child.on('close', done))) !== 0) failed.push(name);
      process.stdout.write(Buffer.concat(said));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, Math.floor(cpus().length / 2))) }, worker));
  check(`los salvajes: ${failed.join(', ')}`, !failed.length);
}

if (require.main === module) {
  const [romPath, outDir, flag, ...names] = process.argv.slice(2);
  (flag === '--caso' ? meet(names[0], romPath, outDir) : checkWild(romPath, outDir, flag ? [flag, ...names] : undefined)).then(() => process.exit(0), (err: Error) => {
    console.error(err.message);
    process.exit(1);
  });
}
