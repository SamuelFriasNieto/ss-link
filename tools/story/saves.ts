import { testing } from '../engines';
import { UnavailableTest } from '../game';
import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba con el juego real que el motor sabe cuál es el último guardado del cartucho (ADR 0043): guarda tres veces, un
// paso más allá cada vez, y mira que lo leído es de donde está el jugador y que las dos copias valen. No usa la historia,
// así que sirve para un juego que aún no la tenga.
// Uso (desde la raíz): pnpm --filter @ss-link/tools saves -- <rom> <copia.sav> [--capturas <carpeta>]
// X e Y no llevan copias en el cartucho: lo mira `story`.
// Trabaja sobre la partida en memoria: nunca escribe en el .sav que se le pasa, pero dale igualmente una COPIA.
import { LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import {
  CapabilityRegistry,
  EMULATOR,
  EventBus,
  identifyRom,
  isUnavailable,
  MEMORY,
  PortRegistry,
  systemFor,
  type CoreEvents,
  type VideoFrame,
  romBytes,
} from '@ss-link/core';
import { OVERWORLD, POSITION, STORY } from '@ss-link/family-pokemon';
import { n3dsSystem } from '@ss-link/system-3ds';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runFrames } from '../frames';
import { png } from '../headless/png';
import { findSaveButton, press, saveAgain, saveGame, toTheMap } from './save-game';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const at = args.indexOf('--capturas');
const shotsDir = at < 0 ? '' : resolve(from, args.splice(at, 2)[1] ?? 'capturas');
const [romArg, savArg] = args;
if (!savArg) {
  console.error('Uso: pnpm --filter @ss-link/tools saves -- <rom> <copia.sav> [--capturas <carpeta>]');
  process.exit(1);
}
const [romPath, savPath] = [romArg, savArg].map((a) => resolve(from, a));
const work = mkdtempSync(join(tmpdir(), 'sslink-guardados-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  failed ||= !ok;
};

async function main(): Promise<void> {
  if (systemFor(romPath, plugins) === n3dsSystem) {
    throw new UnavailableTest('en X e Y lo comprueba story');
  }
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  const engine = plugins.engines.find((e) => e.id === id?.match?.engineId);
  if (!id?.match || !engine) throw new Error('Ningún motor reconoce la ROM');
  const { alternates, copies, counters, isValid, last, place, saveTouch, toTheMap: steps } = testing(id.match, 'savesTest').savesTest(id.match);

  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(EMULATOR, emu);
  const capabilities = new CapabilityRegistry();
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
  const [position, overworld, story] = [capabilities.get(POSITION), capabilities.get(OVERWORLD), capabilities.get(STORY)];
  if (isUnavailable(position) || isUnavailable(overworld)) throw new Error('El motor no dice dónde está el jugador');

  toTheMap(emu, steps);
  const where = () => {
    const p = position.read();
    if (isUnavailable(p)) throw new Error(p.reason);
    return `${p.mapId}: ${p.x}, ${p.y}`;
  };
  const inMap = () => {
    const me = overworld.self();
    return me !== 'away' && !isUnavailable(me);
  };
  if (!inMap()) throw new Error('El juego no ha llegado al mapa');
  const button = findSaveButton(emu, saveTouch, inMap);

  const move = (): boolean => {
    const start = where();
    return (['LEFT', 'RIGHT', 'UP', 'DOWN'] as const).some((way) => {
      press(emu, way, 16, 20);
      return where() !== start;
    });
  };
  /**
   * Un paso hacia donde se pueda, para que cada guardado sea distinto. En una cueva o en la hierba puede salir un salvaje, y en un
   * combate no se guarda: se vuelve a antes del paso y se da un poco después.
   */
  const step = () => {
    const before = emu.saveState()!;
    for (let tries = 1; tries <= 20; tries++) {
      const moved = move();
      runFrames(emu, 240); // lo que tarda en quitarse el mapa
      if (moved && inMap()) return;
      emu.loadState(before);
      runFrames(emu, 7 * tries);
    }
    throw new Error('El jugador no puede dar un paso sin que salga un salvaje');
  };
  const savedPlace = () => place(emu.saveRam()!);
  const counts = () => counters(emu.saveRam()!);

  console.log(`${id.match.label} · en ${where()} · contadores ${counts()}`);
  let previous: number | null = null;
  for (let n = 1; n <= 3; n++) {
    step();
    check(savedPlace() !== where(), `antes de guardar por ${n}.ª vez, el último guardado es otro (${savedPlace()})`);
    check(saveGame(emu, n === 1 ? button : saveAgain(button)), `se guarda en ${where()}`);
    const copy = last(emu.saveRam()!);
    check(savedPlace() === where(), `lo último guardado es de ahí (copia ${copy === null ? '?' : copies.indexOf(copy) + 1}, contadores ${counts()})`);
    if (alternates && previous !== null) check(copy !== previous, 'el juego ha usado la otra mitad');
    previous = copy;
    if (shotsDir && image) png(join(shotsDir, `guardado-${n}.png`), image);
  }
  check(
    copies.every((copy) => isValid(emu.saveRam()!, copy)),
    'las dos copias del cartucho valen',
  );
  if (isUnavailable(story)) console.log(`      sin historia en este juego: ${story.reason}`);
  else {
    const [progress, trainers] = [story.saved(), story.trainers()];
    check(!isUnavailable(progress) && !isUnavailable(trainers) && progress.trainers.join() === trainers.join(), 'la historia lee ese guardado');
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
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
