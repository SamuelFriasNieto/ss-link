import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba dentro del juego que un jefe con escena, una vez dado (ADR 0053), ya no te enfrenta y la historia sigue.
// No hacen falta partidas de cada momento: pone a la copia en el punto de la historia en el que toca y la lleva al sitio.
// Cada prueba se hace dos veces: sin dar al jefe, la escena tiene que saltar (si no, la prueba no prueba nada), y dado, no.
// Uso (desde la raíz): pnpm --filter @ss-link/tools story-scenes -- <rom> <copia.sav> [jefe…] [--capturas <carpeta>]
// La copia tiene que estar guardada al aire libre, cerca de una puerta. Nunca se escribe en el .sav.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { CapabilityRegistry, EventBus, identifyRom, isUnavailable, MEMORY, PortRegistry, type CoreEvents, type VideoFrame } from '@ss-link/core';
import { loadVersions } from '@ss-link/engine-pokemon-gen4';
import { POSITION, STORY } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { png } from '../headless/png';
import { openBag, POCKET } from './bag';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const at = args.indexOf('--capturas');
const shotsDir = at < 0 ? '' : resolve(from, args.splice(at, 2)[1] ?? 'capturas');
const [romArg, savArg, ...only] = args;
if (!savArg) {
  console.error('Uso: pnpm --filter @ss-link/tools story-scenes -- <rom> <copia.sav> [jefe…] [--capturas <carpeta>]');
  process.exit(1);
}
const [romPath, savPath] = [romArg, savArg].map((a) => resolve(from, a));
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

/** Las mismas posiciones que `story.ts`, escritas aparte para no repetir sus errores. */
const VARS = 0xdf4;
const FLAGS = VARS + 368 * 2;
const GAME_CLEAR = 0x964;
/** Un mapa en el que ningún jefe espera: la Ruta 14. */
const NOWHERE = 22;

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
/** Una visita a un mapa: llegar a una casilla, andar o hablar, y mirar qué pasa. */
interface Visit {
  what: string;
  map: number;
  x: number;
  y: number;
  /** Hacia dónde anda y cuántas casillas. */
  walk?: [Direction, number];
  /** Habla con quien tenga encima. */
  talk?: boolean;
  /** ¿Salta una escena (algo que espera a que pulses)? Sin dar al jefe y una vez dado. */
  scene: { before: boolean; after: boolean };
  /** Quién está solo sin dar al jefe y quién solo una vez dado, por el número de personaje que les pone el mapa. */
  gone?: number[];
  arrives?: number[];
  /** Una vez dado, pulsando sin parar la escena tiene que acabar y dejar esta variable al menos así. */
  ends?: [number, number];
  /** Se puede dar estando ya en este mapa: aquí no hay nadie ni nada que cambie de golpe. */
  open?: boolean;
  /** Qué se pulsa para acabarla, si no es A (con A, César pide un Bonguri). */
  with?: 'B';
}
interface Case {
  /** El jefe, o un nombre para un grupo de entrenadores corrientes (`trainers`). */
  boss: string;
  /** Entrenadores corrientes que se dan en vez de un jefe (ADR 0033): no se cuentan, solo dejan de retarte. */
  trainers?: number[];
  /** El punto de la historia en el que el juego te enfrentaría a él. */
  vars?: [number, number][];
  flags?: number[];
  clear?: number[];
  /** Los objetos clave que tienen que verse en la mochila, uno por juego si cambian: [HeartGold, SoulSilver]. */
  items?: [number, number][];
  visits: Visit[];
}

const calm = { before: false, after: false };
const gone = { before: true, after: false };
const appears = { before: false, after: true };

// Los sitios y los números salen de los datos de los mapas de github.com/pret/pokeheartgold.
const CASES: Case[] = [
  {
    boss: 'entrenadores',
    trainers: [51, 52],
    visits: [
      { what: 'el sabio Nicolás, en la Torre Bellsprout', map: 155, x: 20, y: 16, walk: ['UP', 1], scene: gone },
      { what: 'el sabio Edmundo, en la Torre Bellsprout', map: 155, x: 9, y: 27, walk: ['RIGHT', 1], scene: gone },
    ],
  },
  {
    boss: 'gym-clair',
    vars: [[0x410c, 3]],
    flags: [198],
    visits: [
      { what: 'Elm, en su laboratorio', map: 61, x: 4, y: 13, scene: appears, ends: [0x4079, 3] },
      { what: 'la Guarida Dragón, sin otra MT59', map: 253, x: 27, y: 16, walk: ['UP', 4], scene: calm },
    ],
  },
  {
    boss: 'rocket-well',
    vars: [[0x4080, 1]],
    clear: [415], // al llegar al pueblo, un Rocket corta el paso al pozo: tiene que irse
    visits: [
      { what: 'quien corta el paso al pozo', map: 74, x: 420, y: 464, scene: calm, gone: [0, 1], arrives: [5, 6, 7, 8] },
      { what: 'Protón, en el pozo', map: 177, x: 27, y: 4, talk: true, scene: gone, gone: [1, 2, 3, 4] },
      { what: 'César da las gracias en su casa', map: 164, x: 4, y: 7, scene: appears, ends: [0x4080, 4], with: 'B' },
      { what: 'el rival, a la salida de Pueblo Azalea', map: 74, x: 397, y: 463, walk: ['LEFT', 3], scene: appears },
    ],
  },
  {
    boss: 'rival-azalea',
    vars: [[0x4075, 1], [0x4080, 4]],
    flags: [123],
    visits: [{ what: 'el rival, a la salida de Pueblo Azalea', map: 74, x: 397, y: 463, walk: ['LEFT', 3], scene: gone }],
  },
  { boss: 'rival-burned-tower', visits: [{ what: 'el rival, en la Torre Quemada', map: 7, x: 22, y: 21, walk: ['UP', 3], scene: gone, gone: [0] }] },
  {
    boss: 'rocket-hideout',
    vars: [[0x40a8, 1]],
    clear: [504],
    visits: [
      { what: 'Lance, en la tienda de Pueblo Caoba', map: 116, x: 5, y: 8, scene: gone, gone: [4, 5, 7, 8] },
      { what: 'los Rocket, en el segundo sótano', map: 248, x: 30, y: 21, walk: ['UP', 3], scene: gone, gone: [2, 3, 4], arrives: [0, 1] },
      { what: 'Lance, junto a los Electrode', map: 248, x: 30, y: 18, walk: ['RIGHT', 3], scene: { before: true, after: true }, arrives: [0, 1], ends: [0x40ac, 9] },
    ],
  },
  { boss: 'rival-goldenrod-tunnel', visits: [{ what: 'el rival, en el Túnel Trigal', map: 201, x: 21, y: 5, walk: ['LEFT', 3], scene: gone }] },
  {
    boss: 'rocket-radio-tower',
    vars: [[0x4077, 4], [0x40f8, 2]],
    flags: [2459, 0x2c1],
    items: [[475, 475], [476, 476], [483, 482]],
    visits: [
      { what: 'Ciudad Trigal', map: 76, x: 352, y: 370, open: true, scene: calm, gone: [10, 11, 12, 13, 18], arrives: [0, 1, 2, 3] },
      { what: 'el despacho del director', map: 189, x: 5, y: 15, scene: calm, gone: [1], arrives: [] },
      { what: 'Atlas, en el observatorio', map: 190, x: 8, y: 4, talk: true, scene: gone, gone: [0] },
      { what: 'la entrada de la torre', map: 112, x: 8, y: 14, scene: calm, arrives: [1, 2, 3, 4] },
    ],
  },
  {
    boss: 'kimono-girls',
    vars: [[0x410c, 4]],
    clear: [572],
    items: [[474, 503]],
    visits: [
      { what: 'las chicas kimono, en su teatro', map: 86, x: 7, y: 15, scene: gone, gone: [4, 5, 7, 8, 10] },
      { what: 'su baile ante Lugia', map: 244, x: 16, y: 38, walk: ['UP', 3], scene: appears },
    ],
  },
  { boss: 'rival-victory-road', visits: [{ what: 'el rival, en la Calle Victoria', map: 179, x: 38, y: 23, walk: ['UP', 3], scene: gone }] },
  {
    boss: 'gym-misty', // con la pista de Suicune ya empezada en la Ruta 14
    flags: [GAME_CLEAR, 333],
    visits: [{ what: 'Suicune, en la Ruta 25', map: 29, x: 1415, y: 41, walk: ['RIGHT', 4], scene: appears, arrives: [12], ends: [0x4089, 2] }],
  },
  {
    boss: 'rival-mt-moon',
    flags: [GAME_CLEAR],
    visits: [{ what: 'el rival, en el Mt. Moon', map: 107, x: 17, y: 8, scene: gone, gone: [0] }],
  },
  {
    boss: 'red',
    flags: [GAME_CLEAR],
    visits: [
      { what: 'Rojo, en la cima', map: 465, x: 30, y: 12, talk: true, scene: gone, gone: [0] },
      { what: 'Oak y los iniciales de Kanto', map: 505, x: 8, y: 11, scene: appears, arrives: [4, 5, 6], ends: [0x4131, 2] },
    ],
  },
];

async function main(): Promise<number> {
  const unknown = only.filter((b) => !CASES.some((c) => c.boss === b));
  if (unknown.length) throw new Error(`Sin escena que probar: ${unknown.join(', ')}. Hay: ${CASES.map((c) => c.boss).join(', ')}`);
  const work = mkdtempSync(join(tmpdir(), 'sslink-escenas-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(rom, romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  const capabilities = new CapabilityRegistry();
  const engine = plugins.engines.find((e) => e.id === id.match?.engineId);
  if (!engine) throw new Error('No hay motor para esta ROM');
  engine.activate({ ...id, match: id.match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: (region, part) => emu.read(region ?? 'main', part) }, id.match);
  const story = capabilities.get(STORY);
  const position = capabilities.get(POSITION);
  if (isUnavailable(story) || isUnavailable(position)) throw new Error('El motor no ofrece la historia');

  const still = { x: 0, y: 0, pressed: false };
  const run = (n: number) => {
    for (let i = 0; i < n; i++) emu.runFrame();
  };
  const touch = (x: number, y: number) => ({ x: Math.round((x / 256) * 0xfffe - 0x7fff), y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff), pressed: true });
  const press = (button: keyof typeof JOYPAD, frames: number, after: number) => {
    emu.setInput({ buttons: 1 << JOYPAD[button], pointer: still });
    run(frames);
    emu.setInput({ buttons: 0, pointer: still });
    run(after);
  };
  const shot = (name: string) => {
    if (shotsDir && image) png(join(shotsDir, `${name}.png`), image);
  };

  run(400);
  for (const [b, after] of [['START', 120], ['A', 120], ['A', 120], ['A', 200], ['A', 300], ['B', 60]] as const) press(b, 6, after);

  const view = () => emu.read('main')!;
  const where = () => {
    const p = position.read();
    return isUnavailable(p) ? null : p;
  };
  const here = where();
  if (!here) throw new Error('El juego no ha llegado al mapa');

  // El mapa en marcha (`FieldSystem`): se busca por el puntero a la posición del jugador, que apunta dentro de la partida.
  const pointer = loadVersions().find((x) => x.id === id.match!.versionId)?.saveBlockPointer;
  if (!pointer) throw new Error('Esta prueba necesita una versión con datos en versions/*.json');
  const block = () => view().u32(pointer)!;
  const locationAt = () => block() + 0x1244;
  const findField = (): number => {
    const v = view();
    const target = locationAt();
    for (let a = 0x02200000; a < 0x023c0000; a += 4) if (v.u32(a) === target && v.contains(v.u32(a - 0x20 + 0x3c)!) && v.u32(a - 0x20 + 0x0c) !== 0 && v.contains(v.u32(a - 0x20 + 0x14)!)) return a - 0x20;
    throw new Error('No encuentro el mapa en marcha');
  };
  const field = findField();
  const busy = () => view().u32(field + 0x10) !== 0;
  const write32 = (address: number, value: number) => emu.write('main', address, new Uint8Array(Uint32Array.of(value).buffer));
  const setVar = (id: number, value: number) => emu.write('main', block() + VARS + 2 * (id - 0x4000), new Uint8Array(Uint16Array.of(value).buffer));
  const setFlag = (flag: number, on = true) => {
    const a = block() + FLAGS + (flag >> 3);
    const bit = 1 << (flag & 7);
    emu.write('main', a, Uint8Array.of(on ? view().u8(a)! | bit : view().u8(a)! & ~bit));
  };
  const people = (): number[] => {
    const v = view();
    const manager = v.u32(field + 0x3c)!;
    const [count, first] = [v.u32(manager + 4)!, v.u32(manager + 0x124)!];
    return Array.from({ length: count }, (_, i) => first + i * 300).filter((o) => v.u32(o)! & 1).map((o) => v.u32(o + 8)!);
  };

  // Primero, junto a una puerta: se busca el camino probando, con estados de guardado.
  const doors = () => {
    const v = view();
    const events = v.u32(field + 0x14)!;
    const [count, list] = [v.u32(events + 8)!, v.u32(events + 0x18)!];
    return Array.from({ length: count }, (_, i) => ({ x: v.u16(list + i * 12)!, y: v.u16(list + i * 12 + 2)!, map: v.u16(list + i * 12 + 4)!, anchor: v.u16(list + i * 12 + 6)! }));
  };
  const MOVES: [Direction, number, number][] = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];
  const findDoor = () => {
    const all = doors();
    const queue = [{ x: here.x, y: here.y, state: emu.saveState()! }];
    const seen = new Set([`${here.x},${here.y}`]);
    while (queue.length) {
      const node = queue.shift()!;
      const door = all.find((d) => d.x === node.x && d.y === node.y - 1);
      if (door) return { state: node.state, door };
      for (const [dir, dx, dy] of MOVES) {
        const key = `${node.x + dx},${node.y + dy}`;
        if (seen.has(key) || seen.size > 400) continue;
        emu.loadState(node.state);
        press(dir, 20, 12);
        const p = where();
        if (!p || busy() || p.mapId !== here.mapId || `${p.x},${p.y}` !== key) continue;
        seen.add(key);
        queue.push({ x: p.x, y: p.y, state: emu.saveState()! });
      }
    }
    throw new Error('No encuentro ninguna puerta cerca');
  };
  const start = findDoor();
  console.log(`junto a la puerta del mapa ${start.door.map}, en (${start.door.x}, ${start.door.y + 1})`);

  /** Entra por la puerta, y mientras el juego funde a negro le cambia el destino. */
  const goTo = (map: number, x: number, y: number): boolean => {
    emu.setInput({ buttons: 1 << JOYPAD.UP, pointer: still });
    let changed = 0;
    for (let i = 0; i < 240 && !changed; i++) {
      emu.runFrame();
      if (!busy()) continue;
      const v = view();
      // El apunte del destino: {mapa, entrada, x, y, dirección}. La x y la y las pone el juego después.
      for (let a = 0x02200000; a < 0x023c0000; a += 4) {
        if (v.u32(a) !== start.door.map || v.u32(a + 4) !== start.door.anchor || v.u32(a + 16)! > 3 || v.u32(a + 8) !== 0 || v.u32(a + 12) !== 0) continue;
        [map, 0xffffffff, x, y, 0].forEach((n, k) => write32(a + 4 * k, n));
        changed++;
      }
    }
    emu.setInput({ buttons: 0, pointer: still });
    for (let i = 0; i < 900; i++) {
      emu.runFrame();
      if (where()?.mapId === map && i > 200) break;
    }
    run(120);
    return changed > 0 && where()?.mapId === map;
  };

  /** Deja que el juego acabe lo que esté haciendo solo. Si no acaba, es una escena: espera a que pulses. */
  const inScene = (): boolean => {
    let free = 0;
    for (let i = 0; i < 900; i++) {
      emu.runFrame();
      free = busy() ? 0 : free + 1;
      if (free >= 40) return false;
    }
    return true;
  };

  let failures = 0;
  const check = (ok: boolean, what: string) => {
    console.log(`\n${ok ? 'OK   ' : 'FALLO'} ${what}`);
    if (!ok) failures++;
  };
  const variable = (id: number) => view().u16(block() + VARS + 2 * (id - 0x4000))!;
  for (const c of CASES.filter((s) => !only.length || only.includes(s.boss))) {
    for (const [n, v] of c.visits.entries()) {
      const present: number[][] = [];
      for (const given of [false, true]) {
        const when = given ? 'dado' : 'sin darlo';
        const name = `${c.boss}: ${v.what}`;
        emu.loadState(start.state);
        run(5);
        for (const [id, x] of c.vars ?? []) setVar(id, x);
        for (const f of c.flags ?? []) setFlag(f);
        for (const f of c.clear ?? []) setFlag(f, false);
        if (given) {
          let gifts = 0;
          for (let i = 0; i < 300 && !gifts; i++) {
            // Como si estuviera en otro sitio: donde está guardada la copia podría ser uno en el que ese jefe espera.
            const map = view().u32(locationAt())!;
            write32(locationAt(), NOWHERE);
            if (c.trainers) {
              story.catchUp([], c.trainers);
              const now = story.trainers();
              gifts = !isUnavailable(now) && c.trainers.every((t) => now.includes(t)) ? 1 : 0;
            } else gifts = story.catchUp([c.boss]).length;
            write32(locationAt(), map);
            emu.runFrame();
          }
          if (!gifts) check(false, `${name}: no se da`);
          if (c.items && n === 0) {
            emu.setInput({ buttons: 0, pointer: touch(45, 106) });
            run(6);
            emu.setInput({ buttons: 0, pointer: still });
            run(260);
            const key = openBag(view())?.(POCKET.key) ?? [];
            const game = view().u8(block() + 0x74 + 28) === 7 ? 0 : 1;
            check(c.items.every((item) => key.includes(item[game])), `${c.boss}: el juego enseña sus objetos clave en la mochila (${key.join(', ')})`);
            for (let i = 0; i < 4; i++) press('B', 6, 90);
          }
        }
        if (!goTo(v.map, v.x, v.y)) {
          check(false, `${name}: no llega (${JSON.stringify(where())})`);
          continue;
        }
        let scene = inScene();
        present.push(people());
        if (!given && !scene && !v.open && !c.trainers) {
          let gifts = 0;
          for (let i = 0; i < 60; i++) {
            gifts += story.catchUp([c.boss]).length;
            emu.runFrame();
          }
          check(gifts === 0, `${name}: estando ya allí, no se da`);
        } else if (!given && !v.open && !c.trainers) console.log(`\n      ${name}: la escena salta al entrar; no se puede mirar si, estando ya allí, se da`);
        for (let i = 0; i < (v.walk?.[1] ?? 0) && !scene; i++) {
          press(v.walk![0], 16, 2);
          scene = inScene();
        }
        if (v.talk && !scene) {
          press('UP', 2, 20);
          press('A', 4, 10);
          scene = inScene();
        }
        shot(`${c.boss}-${n + 1}-${given ? 'dado' : 'sin-dar'}`);
        const p = where();
        console.log(`\n      ${when}: (${p?.x}, ${p?.y}) del mapa ${p?.mapId}, ${scene ? 'con escena' : 'tranquilo'}; personajes: ${present.at(-1)!.join(' ')}`);
        const expected = given ? v.scene.after : v.scene.before;
        check(scene === expected, `${name}, ${when}: ${expected ? 'salta la escena' : 'no salta nada'}`);
        if (given && v.ends) {
          for (let i = 0; i < 600 && (busy() || i < 5); i++) press(v.with ?? 'A', 2, 14);
          run(60);
          check(!busy() && variable(v.ends[0]) >= v.ends[1], `${name}: la escena acaba bien`);
          shot(`${c.boss}-${n + 1}-acabada`);
        }
      }
      if (present.length < 2) continue;
      const [before, after] = present;
      if (v.gone) check(v.gone.every((x) => before.includes(x) && !after.includes(x)), `${c.boss}: ${v.what}: se van los que tienen que irse`);
      if (v.arrives?.length) check(v.arrives.every((x) => after.includes(x)), `${c.boss}: ${v.what}: están los que tienen que estar`);
    }
  }
  emu.unload();
  return failures;
}

void main().then(
  (failures) => process.exit(failures ? 1 : 0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
