import { testing } from '../engines';
import { overworldGba } from './gba';
import { COUNT_ONLY, countXY, overworldXY } from './xy';
import { game, partnerPath, required, requireSameProgram, UnavailableTest } from '../game';
import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba con un juego real los amigos en el mapa (ADR 0028): que el amigo aparece, anda, corre y va en
// bici, con su Pokémon detrás y su variocolor (ADR 0049), que hace Surf con el Pokémon de Surf debajo (#133), que se limpia al cargar un estado y, sobre todo, que no se queda
// en la partida al guardar lo más deprisa posible. En las capturas, una cruz donde `ON_SCREEN` dice que está cada cabeza.
// Uso (desde la raíz): pnpm --filter @ss-link/tools overworld -- <rom> <copia.sav> [--rom-b <rom>] [carpeta-de-capturas] [plan.json] [--casilla mapa,x,y] [--dialogo] [--interaccion]
// Lo del Pokémon que sigue, solo en los juegos que lo tienen. --casilla: empieza ahí en vez de en el sitio de siempre.
// --dialogo lleva al jugador delante de un personaje. Con --interaccion también se comprueba la prioridad al hablar.
// En Esmeralda (`gba.ts`): overworld -- <rom> <inicial.sav, de emerald> [carpeta-de-capturas]
// En X e Y (`xy.ts`): overworld -- <rom> <copia del archivo main> [carpeta-de-capturas]
// Usa siempre una copia de la partida.
import { coreFile, JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import {
  CapabilityRegistry,
  EventBus,
  identifyRom,
  isUnavailable,
  MEMORY,
  PortRegistry,
  ROM,
  systemFor,
  type CoreEvents,
  type VideoFrame,
  romBytes,
} from '@ss-link/core';
import { type Actor, ON_SCREEN, OVERWORLD } from '@ss-link/family-pokemon';
import { n3dsSystem } from '@ss-link/system-3ds';
import { gbaSystem } from '@ss-link/system-gba';
import { ndsSystem } from '@ss-link/system-nds';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parsePlan, type PlanStep } from '../headless/plan';
import { png } from '../headless/png';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');

const partner = partnerPath(args);
const interaction = args.indexOf('--interaccion');
if (interaction >= 0) args.splice(interaction, 1);
const talkAt = args.indexOf('--dialogo');
if (talkAt >= 0) args.splice(talkAt, 1);
const tileAt = args.indexOf('--casilla');
const tile = tileAt < 0 ? null : args.splice(tileAt, 2)[1]?.split(',').map(Number);
if (tile && (tile.length !== 3 || tile.some((n) => !Number.isInteger(n)))) throw new Error('--casilla lleva mapa,x,y');
const countOnly = args[0] === COUNT_ONLY;
const [romPath, savPath, shotsDir, planPath] = args.slice(countOnly ? 1 : 0).map((a) => (a ? resolve(from, a) : ''));
if (!savPath) {
  console.error(
    'Uso: pnpm --filter @ss-link/tools overworld -- <rom> <copia.sav> [--rom-b <rom>] [carpeta-de-capturas] [plan.json] [--dialogo] [--interaccion]',
  );
  process.exit(1);
}

const TO_THE_MAP: unknown = [
  { wait: 400 },
  { press: 'START', after: 120 },
  { press: 'A', after: 120 },
  { press: 'A', after: 120 },
  { press: 'A', after: 200 },
  { press: 'A', after: 300 },
  { press: 'B', after: 60 },
];

const work = mkdtempSync(join(tmpdir(), 'sslink-mapa-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  failed ||= !ok;
};

async function main(): Promise<void> {
  if (systemFor(romPath, plugins) === gbaSystem) {
    failed = !(await overworldGba(romPath, savPath, shotsDir || null));
    return;
  }
  if (systemFor(romPath, plugins) === n3dsSystem) {
    if (countOnly) return countXY(romPath, savPath);
    failed = !(await overworldXY(romPath, savPath, shotsDir || null));
    return;
  }
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');

  const kit = testing(id.match, 'friendsTest').friendsTest(id.match);
  const { follows, girl, saveTouch, staysWhileSaving } = kit;
  const outside = tile ? { map: tile[0], x: tile[1], y: tile[2] } : required(kit.outside);
  if (partner) requireSameProgram(kit.program, (await game(resolve(from, partner))).program);
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', coreFile('nds')), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));

  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(ROM, { read: async (offset: number, length: number) => rom.slice(offset, offset + length) });
  const capabilities = new CapabilityRegistry();
  const engine = plugins.engines.find((e) => e.id === id.match?.engineId);
  if (!engine) throw new Error('No hay motor para esta ROM');
  engine.activate(
    {
      ...id,
      match: id.match,
      locale: 'es',
      capabilities,
      ports,
      events: new EventBus<CoreEvents>(),
      memory: (region, part) => emu.read(region ?? 'main', part),
    },
    id.match,
  );
  const normal = capabilities.get(OVERWORLD);
  if (isUnavailable(normal)) throw new Error(normal.reason);
  let overworld = normal;
  const onScreen = capabilities.get(ON_SCREEN);
  // El motor lee de la ROM lo que necesita (el trozo del mapa, ADR 0049): aquí el juego avanza sin soltar el hilo.
  await new Promise((resolve) => setTimeout(resolve, 100));

  let friends = new Map<string, Actor>();
  let seen: string[] = [];
  /** El mapa solo se atiende mientras se prueba: contar una partida es mirarla tal como está. */
  let watching = false;
  let speed = 1;
  let ticks = 0;
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      // Como en la app: acelerado, entre dos avisos pasan varios fotogramas del juego.
      if (watching && ticks++ % speed === 0) seen = overworld.show(friends);
      emu.runFrame(i === frames - 1); // solo se puede capturar el último
    }
  };
  const still = { x: 0, y: 0, pressed: false };
  const press = (buttons: (keyof typeof JOYPAD)[], frames: number, after: number) => {
    emu.setInput({ buttons: buttons.reduce((m, b) => m | (1 << JOYPAD[b]), 0), pointer: still });
    run(frames);
    emu.setInput({ buttons: 0, pointer: still });
    run(after);
  };
  /** Toca la pantalla de abajo. Devuelve los fotogramas que han pasado. */
  const tap = (x: number, y: number, frames: number): number => {
    const at = { x: Math.round((x / 256) * 0xfffe - 0x7fff), y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff) };
    emu.setInput({ buttons: 0, pointer: { ...at, pressed: true } });
    run(frames);
    emu.setInput({ buttons: 0, pointer: { ...at, pressed: false } });
    run(2);
    return frames + 2;
  };
  const shot = (name: string) => {
    if (!shotsDir || !image) return;
    const marked = { ...image, rgba: image.rgba.slice() };
    const { self, friends: spots } = isUnavailable(onScreen) ? { self: null, friends: new Map() } : onScreen.where();
    for (const spot of [self, ...spots.values()]) {
      if (!spot) continue;
      for (let d = -4; d <= 4; d++) {
        for (const [x, y] of [
          [Math.round(spot.x) + d, Math.round(spot.y)],
          [Math.round(spot.x), Math.round(spot.y) + d],
        ]) {
          if (x < 0 || y < 0 || x >= marked.width || y >= 192) continue;
          marked.rgba.set([255, 0, 255, 255], ((y + spot.screen * 192) * marked.width + x) * 4);
        }
      }
    }
    png(join(shotsDir, `${name}.png`), marked);
  };
  const { saveOnTalk, ours, inTheGame, mons, lookInstalled, talkingTo } = kit.checks(emu);
  const follow = (steps: PlanStep[]) => {
    for (const step of steps) {
      if ('wait' in step) run(step.wait);
      else if ('press' in step) press(step.press, step.frames, step.after);
    }
  };
  /** Los amigos que hay en la partida, al abrirla en otro proceso: en este ya no se puede cargar otra vez el juego (ADR 0005). */
  const inTheSave = (): string => {
    const copy = join(work, 'guardada.sav');
    writeFileSync(copy, emu.saveRam()!);
    const child = spawnSync(process.execPath, [...process.execArgv, __filename, COUNT_ONLY, romPath, copy, '', planPath ?? ''], { encoding: 'utf8' });
    return (
      /amigos en la partida: (\d+)/.exec(child.stdout)?.[1] ??
      `no se ha podido abrir: ${child.stderr.split('\n').find((l) => l.includes('Error')) ?? child.status}`
    );
  };
  follow(parsePlan(planPath ? JSON.parse(readFileSync(planPath, 'utf8')) : (kit.toTheMap ?? TO_THE_MAP)));

  if (!countOnly && !planPath) {
    const here = overworld.self();
    if (
      typeof here !== 'string' &&
      !isUnavailable(here) &&
      (here.mapId !== outside.map || here.x !== outside.x || here.y !== outside.y || (interaction >= 0 && here.facing !== 'up'))
    ) {
      kit.travel(emu, outside);
      run(420);
    }
  }
  const me = overworld.self();
  if (isUnavailable(me) || typeof me === 'string') throw new Error(`El plan no ha llegado al mapa: ${typeof me === 'string' ? me : me.reason}`);
  if (countOnly) {
    console.log(`amigos en la partida: ${inTheGame()}`);
    emu.unload();
    return;
  }
  console.log(`${id.match.label} · mapa ${me.mapId} (${me.x}, ${me.y}) · ${me.outdoors ? 'exterior' : 'interior'}`);
  console.log(`      tu Pokémon que sigue: ${me.follower ? JSON.stringify(me.follower) : 'ninguno a la vista'}`);

  const conversation = interaction >= 0 ? kit.interaction(emu, ports) : null;
  if (conversation) ({ overworld } = conversation);
  watching = true;
  // Sin el Pokémon que te sigue a ti: el suyo se pone aparte.
  const here: Actor = { ...me };
  delete here.follower;
  const ana: Actor = { ...here, x: me.x - 1, y: me.y - 1, facing: 'down', look: 'girl', pace: 'walk' };
  const put = (change: Partial<Actor>, frames: number) => {
    friends = new Map([['ana', { ...ana, ...change }]]);
    run(frames);
  };
  put({}, 10);
  if (conversation) {
    const { talk, read, lift } = conversation;
    // Casilla de prueba: mirando hacia arriba, con una casilla libre delante.
    const front = { x: me.x, y: me.y - 1, facing: 'up' as const };
    put(front, 70);
    shot('a-antes');
    const state = emu.saveState()!;
    // Simula un desnivel cambiando únicamente la altura 3D del amigo.
    lift();
    press(['A'], 4, 20);
    check(!talk.peer && !read().busy, 'a otra altura no se habla con el amigo');
    check(emu.loadState(state), 'recupera el mapa con los enganches instalados');
    press(['A'], 4, 30);
    check(talk.peer === 'ana' && read().busy, 'A reconoce a Ana');
    put({ x: me.x + 4, pace: 'bike' }, 80);
    press(['DOWN'], 30, 20);
    const { player, friend } = read();
    check(player.x === me.x && player.z === me.y && player.facing === 0, 'el jugador no se mueve');
    check(friend.facing === 1 && friend.x === front.x && friend.z === front.y && friend.sprite === girl.foot, 'Ana se gira y espera aunque se mueva en remoto');
    shot('a-hablando');
    talk.cancel();
    run(60);
    check(!read().busy && !talk.peer && read().friend.x === me.x + 4, 'al cancelar vuelve el mapa y se actualiza Ana');
    shot('a-cancelar');
    friends.clear();
    run(30);
    overworld = normal;
    put({}, 10);
  }
  shot('1-aparece');
  check(seen.includes('ana') && inTheGame() === 1, 'el amigo aparece');
  put({ x: ana.x - 1 }, 8);
  shot('2-andando');
  run(12);
  for (let i = 2; i <= 4; i++) put({ x: ana.x - i }, 18);
  check(seen.includes('ana') && inTheGame() === 1, 'anda cuatro casillas sin perderse ni duplicarse');
  for (let i = 3; i >= 0; i--) put({ x: ana.x - i, pace: 'run' }, 10);
  shot('3-corriendo');
  put({ pace: 'bike' }, 10);
  shot('4-bici');
  check(seen.includes('ana') && inTheGame() === 1, 'corre y se sube a la bici');
  // En un interior, sin salirse del mapa: el juego quita a quien quede fuera.
  put({ x: ana.x - (me.outdoors ? 100 : 10) }, 10);
  check(seen.includes('ana') && inTheGame() === 1, 'al irse lejos de golpe no deja a nadie atrás');
  put({}, 10);

  // Haciendo Surf (#133): sentada, con el Pokémon de Surf debajo, que la sigue; al bajar, a pie y sin él.
  put({ pace: 'surf' }, 30);
  shot('12-surf');
  check(seen.includes('ana') && inTheGame() === 1 && ours()[0]?.sprite === girl.surf && ours()[0].lifted, 'hace Surf: sentada y con el Pokémon de Surf debajo');
  for (let i = 1; i <= 3; i++) put({ pace: 'surf', x: ana.x - i, facing: 'left' }, 18);
  shot('13-surf-andando');
  check(inTheGame() === 1 && ours()[0]?.x === ana.x - 3 && ours()[0].lifted, '  y la sigue al moverse');
  put({}, 40);
  check(inTheGame() === 1 && ours()[0]?.sprite === girl.foot && !ours()[0].lifted, '  al bajar del agua va a pie, sin él');

  // Su Pokémon detrás (ADR 0049): un Quilava variocolor. Sin él en el juego, no lo lleva nadie.
  const quilava = { species: 156, form: 0, female: false, shiny: true, x: ana.x, y: ana.y - 1, facing: 'down' as const };
  if (follows) {
    put({ follower: quilava }, 20);
    shot('7-pokemon');
    const [mon] = mons();
    check(inTheGame() === 2 && mon?.x === quilava.x && mon.z === quilava.y, 'su Pokémon aparece detrás');
    check(mon?.param[0] === 156 && (mon.param[2] & 1) === 1, `  con su especie y su variocolor (datos: ${mon?.param.join(', ')}, dibujo ${mon?.sprite})`);
    check(lookInstalled(), '  y el juego dibuja el variocolor de los nuestros');
    for (let i = 1; i <= 3; i++) put({ x: ana.x - i, follower: { ...quilava, x: ana.x - i + 1, y: ana.y, facing: 'left' } }, 18);
    shot('8-pokemon-andando');
    check(mons()[0]?.x === ana.x - 2 && inTheGame() === 2, '  y la sigue al andar');
    put({ pace: 'bike' }, 10);
    check(inTheGame() === 1, '  en bici se va');
    put({ follower: { ...quilava, shiny: false, species: 74, x: ana.x + 1, y: ana.y } }, 20);
    shot('9-otro-pokemon');
    check(mons()[0]?.param[0] === 74 && (mons()[0].param[2] & 1) === 0, '  si cambia de Pokémon, cambia');
    // Para comparar en la captura: el de Ana, variocolor; el de Luis, el mismo sin variocolor.
    friends = new Map([
      ['ana', { ...ana, follower: { ...quilava, x: ana.x - 1, y: ana.y } }],
      ['luis', { ...ana, x: ana.x + 3, look: 'boy', follower: { ...quilava, shiny: false, x: ana.x + 4, y: ana.y } }],
    ]);
    run(40);
    shot('11-variocolor');
    put({}, 10);
  }

  const withHers = follows ? { follower: quilava } : {};
  put(withHers, 20);
  const state = emu.saveState()!;
  friends = new Map();
  run(10);
  check(inTheGame() === 0, 'al irse de la sala desaparece');
  for (let i = 0; i < 3; i++) {
    check(emu.loadState(state), `carga un estado que lo tiene dentro (${i + 1})`);
    run(10);
    check(inTheGame() === 0, '  y lo limpia');
    put(withHers, 20);
    check(inTheGame() === (follows ? 2 : 1), `  y puede volver a aparecer${follows ? ', con su Pokémon' : ''}`);
    friends = new Map();
  }

  // Lo peor que puede pasar: la sala llena, a 5× y guardando sin soltar la A. El último hace Surf (sin Pokémon detrás).
  const withMon = (a: Actor, i: number): Actor => (!follows ? a : { ...a, follower: { ...quilava, species: 152 + i, shiny: i % 2 === 0, x: a.x, y: a.y - 1 } });
  const someone = (i: number): Actor => (i === 6 ? { ...ana, x: ana.x - i, pace: 'surf' } : withMon({ ...ana, x: ana.x - i, look: i % 2 ? 'boy' : 'girl' }, i));
  friends = new Map(Array.from({ length: 7 }, (_, i): [string, Actor] => [`amigo-${i}`, someone(i)]));
  const everyone = follows ? 13 : 7;
  run(60);
  shot('10-siete');
  check(
    inTheGame() === everyone && ours([232, 238]).some((c) => c.sprite === girl.surf && c.lifted),
    `caben siete amigos${follows ? ' con sus Pokémon' : ''}, uno haciendo Surf (hay ${inTheGame()})`,
  );
  /** Abre el menú y baja hasta «Guardar». Devuelve los fotogramas que han pasado. */
  const openMenu = (option: number): number => {
    press(['X'], 4, 26);
    for (let i = 0; i < option; i++) press(['DOWN'], 4, 6);
    return 30 + option * 10;
  };
  // Qué opción es depende de la partida: se prueban y se vuelve atrás.
  let option = 0;
  if (!saveTouch) {
    const full = emu.saveState()!;
    const saves = (n: number) => {
      const start = emu.saveRam()!.slice();
      openMenu(n);
      // Guardar no quita el mapa; las demás pantallas, sí.
      press(['A'], 4, 150);
      for (let i = 0; i < 8 && overworld.self() !== 'away'; i++) press(['A'], 4, 100);
      return emu.saveRam()!.some((b, i) => b !== start[i]);
    };
    while (option < 8 && !saves(option)) {
      option++;
      emu.loadState(full);
      run(10);
    }
    emu.loadState(full);
    run(30);
    check(option < 8 && inTheGame() === everyone, `«Guardar» es la opción ${option + 1} del menú`);
  }
  speed = 5;
  const before = emu.saveRam()!.slice();
  const saved = () => emu.saveRam()!.some((b, i) => b !== before[i]);
  // Las cuentas empiezan al tocar Guardar, o al abrir el menú.
  let frames = 0;
  if (saveTouch?.menu) {
    press(['X'], 4, 100);
    frames = 104;
  }
  frames += saveTouch ? tap(saveTouch.x, saveTouch.y, 4) : openMenu(option);
  let clean: number | null = null;
  for (; frames < 3000 && !saved(); frames += 4) {
    press(['A'], 2, 2);
    if (clean === null && inTheGame() === 0) clean = frames + 4;
  }
  check(saved(), 'la partida se guarda');
  if (staysWhileSaving) {
    console.log(`      la partida empieza a escribirse a los ${frames} fotogramas`);
    check(clean === null && inTheGame() === everyone, `mientras se guarda siguen todos en el mapa (hay ${inTheGame()})`);
  } else {
    console.log(
      `      tras ${saveTouch ? 'tocar Guardar' : 'abrir el menú'}, los amigos tardan ${clean ?? '?'} fotogramas en irse y la partida empieza a escribirse a los ${frames}`,
    );
    check(inTheGame() === 0, 'mientras se guarda no hay ningún amigo en el juego');
  }
  shot('5-guardando');
  run(900);
  for (let i = 0; i < 4; i++) press(['B'], 4, 60);
  run(120);
  shot('6-despues');
  check(
    inTheGame() === everyone && ours([232, 238]).some((c) => c.sprite === girl.surf && c.lifted),
    `al terminar están todos, también el que hace Surf (hay ${inTheGame()})`,
  );

  const counted = inTheSave();
  check(counted === '0', `la partida guardada está limpia (amigos dentro: ${counted})`);

  // Va lo último: usado suelto, el guion de guardar deja escondido el menú de abajo.
  if (talkAt >= 0) {
    speed = 1;
    friends = new Map();
    run(60);
    kit.travel(emu, required(kit.dialogue));
    run(420);
    const other = conversation?.above();
    if (other) {
      put({ x: other.x, y: other.z }, 30);
      check(
        ours().some((c) => c.id === 232 && c.x === other.x && c.z === other.z),
        'Ana comparte casilla con el personaje',
      );
      shot('a-solapados');
      press(['A'], 4, 40);
      check(talkingTo() === other.at, 'el personaje del juego tiene prioridad');
      shot('a-prioridad');
    } else press(['A'], 4, 40);
    const now = overworld.self();
    const npc = talkingTo();
    if (npc === null || typeof now === 'string' || isUnavailable(now)) throw new Error('No hay diálogo en la casilla de prueba');
    const there: Actor = { ...now };
    delete there.follower;
    const beside: Actor = { ...there, x: now.x - 1, y: now.y + 1, facing: 'down', look: 'girl', pace: 'walk' };
    friends = new Map([['ana', beside]]);
    run(10);
    check(talkingTo() !== null && seen.includes('ana') && inTheGame() === 1, 'el amigo aparece aunque estés hablando');
    shot('hablando-1');
    friends = new Map([['ana', { ...beside, y: beside.y + 2 }]]);
    run(50);
    check(talkingTo() !== null && inTheGame() === 1 && ours()[0].z === beside.y + 2, '  y anda mientras hablas');
    shot('hablando-2');
    let always = true;
    for (let i = 0; i < 40 && talkingTo() !== null; i++) {
      press(['B'], 2, 20);
      always &&= inTheGame() === 1;
    }
    run(30);
    check(talkingTo() === null && always && inTheGame() === 1, '  y sigue ahí hasta que acabas y después');
    shot('hablando-3');

    if (staysWhileSaving) return void emu.unload();
    // Lo peor: alguien que guarda la partida al hablar (aquí, a esa misma persona se le pone el guion común de guardar).
    friends = new Map(Array.from({ length: 7 }, (_, i): [string, Actor] => [`amigo-${i}`, { ...beside, x: beside.x - i, look: i % 2 ? 'boy' : 'girl' }]));
    run(40);
    check(inTheGame() === 7, 'siete amigos antes de hablar con quien guarda');
    saveOnTalk(npc);
    const before = emu.saveRam()!.slice();
    speed = 5;
    let frames = 0;
    let gone: number | null = null;
    for (; frames < 4000 && !emu.saveRam()!.some((b, i) => b !== before[i]); frames += 4) {
      press(['A'], 2, 2);
      if (gone === null && inTheGame() === 0) gone = frames + 4;
    }
    check(frames < 4000, '  la partida se guarda');
    console.log(`      desde que se le habla, los amigos tardan ${gone ?? '?'} fotogramas en irse y la partida empieza a escribirse a los ${frames}`);
    check(inTheGame() === 0, '  mientras se guarda no hay ningún amigo en el juego');
    shot('hablando-4');
    // Este guion borra antes otros datos y tarda: la partida no está entera hasta que acaba.
    for (let i = 0; i < 200 && talkingTo() !== null; i++) press(['B'], 4, 40);
    check(talkingTo() === null, '  el guion de guardar acaba');
    const left = inTheSave();
    check(left === '0', `  la partida está limpia (amigos dentro: ${left})`);
  }
  emu.unload();
}

void main().then(
  () => process.exit(failed ? 1 : 0),
  (err) => {
    if (err instanceof UnavailableTest) {
      console.log('No disponible en este juego:', err.message);
      process.exit(0);
    }
    console.error(err);
    process.exit(1);
  },
);
