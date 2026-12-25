import { testing } from '../engines';
import { UnavailableTest } from '../game';
import { runFrames } from '../frames';
import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba con el juego real que el motor sabe cuál es el último guardado del cartucho (ADR 0043): guarda tres veces, un
// paso más allá cada vez, y mira que lo leído es de donde está el jugador y que las dos mitades valen. No usa la historia,
// así que sirve para un juego que aún no la tenga.
// Uso (desde la raíz): pnpm --filter @ss-link/tools saves -- <rom> <copia.sav> [--capturas <carpeta>]
// Trabaja sobre la partida en memoria: nunca escribe en el .sav que se le pasa, pero dale igualmente una COPIA.
import { LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { CapabilityRegistry, EMULATOR, EventBus, identifyRom, isUnavailable, MEMORY, PortRegistry, type CoreEvents, type VideoFrame } from '@ss-link/core';
import { OVERWORLD, POSITION, STORY } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { png } from '../headless/png';
import { findSaveButton, press, saveAgain, saveGame } from './save-game';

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
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(rom, romPath, plugins);
  const engine = plugins.engines.find((e) => e.id === id?.match?.engineId);
  if (!id?.match || !engine) throw new Error('Ningún motor reconoce la ROM');
  const { dataForMatch, halfIsValid, lastHalf, lastSaved, testData } = testing(id.match, 'dataForMatch', 'halfIsValid', 'lastHalf', 'lastSaved', 'testData');
  const { halves, cartridgeSize, footer, blockHeader, saveLayout } = dataForMatch(id.match);
  if (!halves || !cartridgeSize || !footer || blockHeader === undefined) throw new Error('Faltan los datos de la partida guardada');
  const cartridge = { halves, cartridgeSize, footer, blockHeader };

  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(EMULATOR, emu);
  const capabilities = new CapabilityRegistry();
  engine.activate({ ...id, match: id.match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: (region, part) => emu.read(region ?? 'main', part) }, id.match);
  const [position, overworld, story] = [capabilities.get(POSITION), capabilities.get(OVERWORLD), capabilities.get(STORY)];
  if (isUnavailable(position) || isUnavailable(overworld)) throw new Error('El motor no dice dónde está el jugador');

  runFrames(emu, 400);
  for (const [button, after] of [['START', 120], ['A', 120], ['A', 120], ['A', 200], ['A', 300], ['B', 60]] as const) press(emu, button, 6, after);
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
  const button = findSaveButton(emu, testData(id.match).saveTouch, inMap);

  /** Un paso hacia donde se pueda, para que cada guardado sea distinto. */
  const step = () => {
    const start = where();
    for (const way of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) {
      press(emu, way, 16, 20);
      if (where() !== start) return;
    }
    throw new Error('El jugador no puede moverse');
  };
  const savedPlace = () => {
    const view = lastSaved(emu.saveRam()!, cartridge);
    const l = saveLayout.location;
    return view && `${view.u32(l)}: ${view.u32(l + 8)}, ${view.u32(l + 12)}`;
  };
  const counters = () => {
    const sram = emu.saveRam()!;
    const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
    return halves.map((half) => {
      const end = half + cartridgeSize - footer.size;
      return [footer.count, footer.partCount].flatMap((o) => (o === undefined ? [] : dv.getUint32(end + o, true))).join('/');
    }).join(' y ');
  };

  console.log(`${id.match.label} · en ${where()} · contadores ${counters()}`);
  let previous: number | null = null;
  for (let n = 1; n <= 3; n++) {
    step();
    check(savedPlace() !== where(), `antes de guardar por ${n}.ª vez, el último guardado es otro (${savedPlace()})`);
    check(saveGame(emu, n === 1 ? button : saveAgain(button)), `se guarda en ${where()}`);
    const half = lastHalf(emu.saveRam()!, cartridge);
    check(savedPlace() === where(), `lo último guardado es de ahí (mitad ${half === null ? '?' : halves.indexOf(half) + 1}, contadores ${counters()})`);
    if (previous !== null) check(half !== previous, 'el juego ha usado la otra mitad');
    previous = half;
    if (shotsDir && image) png(join(shotsDir, `guardado-${n}.png`), image);
  }
  check(halves.every((half) => halfIsValid(emu.saveRam()!, half, cartridge)), 'las dos mitades valen');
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
