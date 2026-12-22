import { game, partnerPath, required, requireSameProgram, UnavailableTest } from '../game';
import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba con un HeartGold o SoulSilver real la historia compartida (ADR 0030): que a una partida se le pueden dar
// jefes vencidos por otra, que el juego sigue bien después y que, al guardar y volver a abrirla, siguen ahí. También guarda
// desde el mismo estado sin dar nada y dándolos, y saca la lista de lo que cambia: solo puede cambiar lo que dan.
// Uso (desde la raíz): pnpm --filter @ss-link/tools story -- <rom> <copia.sav> [--rom-b <rom>] [jefe…] [--capturas <carpeta>] [--plan <plan.json>]
// Sin jefes, da a Pegaso. El plan (como los de tools/headless) lleva el juego hasta el mapa, quieto y sin menús; sin él,
// vale para una partida normal. Trabaja sobre la partida en memoria: nunca escribe en el .sav que se le pasa, pero dale
// igualmente una COPIA.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { CapabilityRegistry, EMULATOR, EventBus, identifyRom, isUnavailable, MEMORY, PortRegistry, type CoreEvents, type VideoFrame } from '@ss-link/core';
import { OVERWORLD, STORY, type StoryGift } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parsePlan, type PlanStep } from '../headless/plan';
import { png } from '../headless/png';
import { findSaveButton, saveAgain, saveGame } from './save-game';
import { openBag, POCKET } from '@ss-link/engine-pokemon-gen4/testing';

/** Con esto delante, solo abre la partida y dice qué jefes tiene vencidos. */
const LIST_ONLY = '--listar';
const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');

const partner = partnerPath(args);
const option = (name: string): string => {
  const i = args.indexOf(name);
  if (i < 0) return '';
  const [, value] = args.splice(i, 2);
  return value ? resolve(from, value) : '';
};
const shotsDir = option('--capturas');
const planPath = option('--plan');
const listOnly = args[0] === LIST_ONLY;
const [romArg, savArg, ...bossArgs] = args.slice(listOnly ? 1 : 0);
if (!savArg) {
  console.error('Uso: pnpm --filter @ss-link/tools story -- <rom> <copia.sav> [--rom-b <rom>] [jefe…] [--capturas <carpeta>] [--plan <plan.json>]');
  process.exit(1);
}
const [romPath, savPath] = [romArg, savArg].map((a) => resolve(from, a));
import { bossesNamed, compareSaves, dataForMatch, halfIsValid, isComplete, mapProgram, sceneChecks, testData, travel } from '@ss-link/engine-pokemon-gen4/testing';

const TO_THE_MAP: unknown = [
  { wait: 400 },
  { press: 'START', after: 120 },
  { press: 'A', after: 120 },
  { press: 'A', after: 120 },
  { press: 'A', after: 200 },
  { press: 'A', after: 300 },
  { press: 'B', after: 60 },
];
const plan: PlanStep[] = parsePlan(planPath ? JSON.parse(readFileSync(planPath, 'utf8')) : TO_THE_MAP);

const work = mkdtempSync(join(tmpdir(), 'sslink-historia-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  failed ||= !ok;
};

async function main(): Promise<void> {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(rom, romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');

  const data = testData(id.match);
  const storyBoss = required(data.storyBoss);
  if (partner) requireSameProgram(data.program, (await game(resolve(from, partner))).program);
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));

  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(EMULATOR, emu);
  const capabilities = new CapabilityRegistry();
  const engine = plugins.engines.find((e) => e.id === id.match?.engineId);
  if (!engine) throw new Error('No hay motor para esta ROM');
  engine.activate({ ...id, match: id.match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: (region, part) => emu.read(region ?? 'main', part) }, id.match);
  const story = capabilities.get(STORY);
  const overworld = capabilities.get(OVERWORLD);
  if (isUnavailable(story)) throw new Error(story.reason);
  if (isUnavailable(overworld)) throw new Error(overworld.reason);

  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) emu.runFrame();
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
    if (shotsDir && image) png(join(shotsDir, `${name}.png`), image);
  };
  const beaten = () => {
    const list = story.beaten();
    return isUnavailable(list) ? [] : list.map((b) => b.key);
  };

  /** Lo que el motor encuentra guardado en el cartucho (ADR 0043). */
  const inSave = () => {
    const progress = story.saved();
    if (isUnavailable(progress)) throw new Error(progress.reason);
    return { bosses: progress.beaten.map((b) => b.key), trainers: progress.trainers };
  };

  for (const step of plan) {
    if ('wait' in step) run(step.wait);
    else if ('press' in step) press(step.press, step.frames, step.after);
  }
  const me = overworld.self();
  if (isUnavailable(me) || typeof me === 'string') throw new Error(`El plan no ha llegado al mapa: ${typeof me === 'string' ? me : me.reason}`);
  if (listOnly) {
    console.log(`jefes vencidos: ${beaten().join(' ') || '(ninguno)'}`);
    emu.unload();
    return;
  }
  const who = story.run();
  console.log(`${id.match.label} · ${isUnavailable(who) ? who.reason : `${who.name}, ID ${who.trainerId & 0xffff}`} · mapa ${me.mapId}`);
  console.log(`      ya vencidos: ${beaten().join(' ') || '(ninguno)'}`);
  const trainers = story.trainers();
  check(
    !isUnavailable(trainers) && trainers.join() === inSave().trainers.join() && beaten().join() === inSave().bosses.join(),
    `recién abierta, lo vencido es lo que hay guardado (${inSave().bosses.length} jefes y ${inSave().trainers.length} entrenadores)`,
  );
  const bosses = bossArgs.length ? bossArgs : [storyBoss.key];
  const outside = required(data.outside);
  if (me.mapId !== outside.map) {
    travel(emu, mapProgram(id.match!), outside);
    run(420);
  }
  const { reset, resetTrainer } = sceneChecks(emu, data);
  const program = dataForMatch(id.match);
  if (!isComplete(program)) throw new Error('Faltan datos del juego');
  const { trainer } = required(data.roles.approaching);
  for (const boss of bosses) reset(boss);
  resetTrainer(trainer);
  const originallySaved = inSave().bosses;
  const missing = bosses.filter((b) => !beaten().includes(b));
  check(missing.length > 0, `la partida aún no tiene a ${bosses.join(', ')} (si no, la prueba no prueba nada)`);

  const button = findSaveButton(emu, data.saveTouch, () => {
    const now = overworld.self();
    return now !== 'away' && !isUnavailable(now);
  });

  // Como la app: se pide en cada vuelta hasta que el motor encuentra el mapa y lo da.
  const gifts: StoryGift[] = [];
  const give = () => {
    let frame = 0;
    for (gifts.length = 0; frame < 600 && gifts.length < missing.length; frame++) {
      gifts.push(...story.catchUp(bosses));
      emu.runFrame();
    }
    return frame;
  };

  // Lo mismo, fotograma a fotograma, sin dar nada y dándolos: lo que cambie entre las dos partidas es por lo dado.
  const start = emu.saveState()!;
  const frames = give();
  const savedGiven = saveGame(emu, button);
  const given = emu.saveRam()!.slice();
  emu.loadState(start);
  run(frames);
  const savedWithout = saveGame(emu, button);
  const without = emu.saveRam()!.slice();
  emu.loadState(start);
  check(savedGiven && savedWithout, 'se guarda dos veces desde el mismo estado: sin dar nada y dando los jefes');
  const changes = compareSaves(without, given, program, bossesNamed(missing));
  console.log(`      cambia en la partida guardada:${changes.map((c) => `\n        ${c.expected ? ' ' : '!'} ${c.what}`).join('')}`);
  check(changes.some((c) => c.expected) && changes.every((c) => c.expected), 'solo cambia lo que dan los jefes');

  give();
  for (const g of gifts) console.log(`      ${g.boss.name}: ${g.got.join(', ')}`);
  check(
    missing.every((b) => beaten().includes(b)),
    'se le dan los jefes que le faltaban',
  );
  check(story.catchUp(bosses).length === 0, 'pedirlo otra vez no da nada más');
  check(inSave().bosses.join() === originallySaved.join(), 'sin guardar, el cartucho sigue igual');
  shot('1-dado');

  // La mochila, abierta en el juego y leída por donde dice él.
  tap(45, 106, 6);
  run(200);
  tap(112, 16, 6);
  run(120);
  shot('1-mochila');
  const bag = openBag(emu.read('main')!);
  check(bag !== null, 'la mochila se abre');
  if (bag) {
    const machines = bag(POCKET.machines);
    const given = gifts.flatMap((g) => g.got).flatMap((x) => /^la MT(\d+)$/.exec(x)?.[1] ?? []).map((n) => 327 + Number(n));
    check(
      given.every((item) => machines.includes(item)),
      `el juego enseña las MT recibidas en su bolsillo (${machines.map((item) => item - 327).join(', ') || 'vacío'})`,
    );
    const isMachine = (item: number) => item >= 328 && item <= 427;
    check(machines.every(isMachine) && !bag(POCKET.key).some(isMachine) && !bag(POCKET.items).some((item) => item >= 428), 'cada objeto está en el bolsillo que le toca');
  }
  for (let i = 0; i < 3; i++) press(['B'], 6, 90);

  // El juego sigue: andar, abrir y cerrar el menú.
  for (const dir of ['DOWN', 'UP', 'LEFT', 'RIGHT'] as const) press([dir], 16, 20);
  press(['X'], 4, 60);
  shot('2-menu');
  press(['B'], 4, 60);
  const after = overworld.self();
  check(!isUnavailable(after) && typeof after !== 'string', 'el juego sigue: anda y abre el menú');

  check(saveGame(emu, button), 'la partida se guarda');
  shot('3-guardada');
  check(missing.every((b) => inSave().bosses.includes(b)), 'una vez guardada la partida, sí');

  // Otra vez, con un entrenador más: el juego usa la otra mitad, y tiene que valer esa.
  const beatenTrainer = () => {
    const list = story.trainers();
    return !isUnavailable(list) && list.includes(trainer);
  };
  for (let i = 0; i < 600 && !beatenTrainer(); i++) {
    story.catchUp([], [trainer]);
    emu.runFrame();
  }
  check(!inSave().trainers.includes(trainer), 'otro entrenador, sin guardar, no está en el cartucho');
  check(saveGame(emu, saveAgain(button)) && inSave().trainers.includes(trainer) && missing.every((b) => inSave().bosses.includes(b)), 'guardada otra vez, se lee el último guardado');
  check(program.halves.every((half) => halfIsValid(emu.saveRam()!, half, program)), 'las dos mitades del cartucho valen');

  const copy = join(work, 'guardada.sav');
  writeFileSync(copy, emu.saveRam()!);
  emu.unload();
  // Otro proceso: en este ya no se puede cargar otra vez el juego (ADR 0005).
  const child = spawnSync(process.execPath, [...process.execArgv, __filename, LIST_ONLY, romPath, copy, ...(planPath ? ['--plan', planPath] : [])], {
    encoding: 'utf8',
  });
  const reopened = /jefes vencidos: (.*)/.exec(child.stdout)?.[1] ?? '';
  check(
    missing.every((b) => reopened.split(' ').includes(b)),
    `al volver a abrir la partida, siguen ahí (${reopened || 'no se ha podido abrir'})`,
  );
}

void main().then(
  () => process.exit(failed ? 1 : 0),
  (err) => {
    if (err instanceof UnavailableTest) {
      console.log('No disponible en este juego:', err.message);
      process.exit(0);
    }
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
