// Comprueba con un juego real los estados de guardado (ADR 0025), con el anfitrión del motor, el núcleo y el disco de
// verdad: que cargar vuelve exactamente al momento guardado, que la memoria de guardado vuelve a la del estado (melonDS
// la repone), que cargar y deshacer no escriben el .sav, y que deshacer devuelve a donde se estaba.
// Uso (desde la raíz): pnpm --filter @ss-link/tools states -- <rom> <copia.sav> [plan.json]
// El plan (como los de tools/headless) lleva el juego a donde se quiera probar; sin plan, se prueba en el arranque.
// Trabaja en una carpeta temporal con otra copia: nunca escribe en el .sav que se le pasa, pero dale igualmente una COPIA.
import { coreFile, JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { FsStorage } from '@ss-link/adapter-storage-fs';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { EngineHost } from '../../apps/desktop/src/engine/host';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import type { FromEngine } from '../../apps/desktop/src/engine/protocol';
import { plugins } from '../../apps/desktop/src/plugins';
import { parsePlan } from '../headless/plan';

const from = process.env.INIT_CWD ?? process.cwd();
const [romPath, savPath, planPath] = process.argv
  .slice(2)
  .filter((a) => a !== '--')
  .map((a) => resolve(from, a));
if (!savPath) {
  console.error('Uso: pnpm --filter @ss-link/tools states -- <rom> <copia.sav> [plan.json]');
  process.exit(1);
}

const root = resolve(__dirname, '..', '..');
const data = mkdtempSync(join(tmpdir(), 'sslink-states-'));
process.on('exit', () => rmSync(data, { recursive: true, force: true }));
const romName = basename(romPath).replace(/\.[^.]+$/, '');
const sav = join(data, 'saves', `${romName}.sav`);
mkdirSync(join(data, 'saves'), { recursive: true });
copyFileSync(savPath, sav);

const nds = plugins.systems.find((s) => s.id === 'nds')!;
const emulator = new LibretroEmulator(join(root, 'cores', coreFile('nds')), { system: data, save: data }, nds.memoryMap);
const posted: FromEngine[] = [];
let now = 0;
const host = new EngineHost({
  emulator,
  storage: new FsStorage(data),
  plugins,
  post: (m) => posted.push(m),
  readRom: async (path) => new Uint8Array(readFileSync(path)),
  romFile,
  locale: 'es',
  now: () => now,
  schedule: () => () => {}, // el bucle se mueve aquí, a mano
  coreVersion: emulator.coreVersion(),
});

const yieldTurn = () => new Promise((r) => setTimeout(r, 0));
/** Pasan `frames` fotogramas de juego (a 60 por segundo) y luego un momento de verdad: lo que toque escribir en el disco llega. */
async function play(frames: number): Promise<void> {
  for (let i = 0; i < frames; i++) {
    now += 1000 / 60;
    host.step();
    if (i % 60 === 0) await yieldTurn();
  }
  await new Promise((r) => setTimeout(r, 500));
}
const press = (buttons: number) => host.handle({ t: 'input', state: { buttons, pointer: { x: 0, y: 0, pressed: false } } });
const ram = () => emulator.read(nds.memoryMap[0].name)!.raw.slice();
const same = (a: Uint8Array | null, b: Uint8Array | null) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
const differing = (a: Uint8Array, b: Uint8Array) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  failed ||= !ok;
};
const lastDone = () => posted.filter((m) => m.t === 'state-done').at(-1);

async function main(): Promise<void> {
  await host.handle({ t: 'load', romPath });
  if (!posted.some((m) => m.t === 'session')) throw new Error(`No arrancó: ${JSON.stringify(posted.filter((m) => m.t === 'error'))}`);
  await play(120);
  for (const step of planPath ? parsePlan(JSON.parse(readFileSync(planPath, 'utf8'))) : []) {
    if ('wait' in step) await play(step.wait);
    if (!('press' in step)) continue;
    await press(step.press.reduce((m, b) => m | (1 << JOYPAD[b]), 0));
    await play(step.frames);
    await press(0);
    await play(step.after);
  }

  // Guardar: la memoria y la memoria de guardado de este momento.
  const atSave = ram();
  const saveAtSave = emulator.saveRam();
  await host.handle({ t: 'state', action: 'save', slot: 1 });
  check(lastDone()?.t === 'state-done' && lastDone()!.ok, `guardar el estado: ${JSON.stringify(lastDone())}`);
  check((saveAtSave?.length ?? 0) > 0, `el juego tiene memoria de guardado (${saveAtSave?.length ?? 0} bytes)`);

  // Como si el juego guardara después del estado: solo cambia la copia de la memoria de guardado, no la del cartucho,
  // así que al cargar melonDS tiene que reponer la del estado. El guardado periódico lo lleva al disco.
  const later = new Uint8Array(saveAtSave!.length).fill(0x5a);
  emulator.writeSaveRam(later);
  await play(6 * 60);
  const onDisk = readFileSync(sav);
  check(same(onDisk, later), 'el guardado periódico lleva al disco lo guardado después del estado');
  const beforeLoad = ram();
  console.log(`      tras 6 s, la memoria ha cambiado en ${differing(atSave, beforeLoad)} bytes`);
  const writesBefore = posted.filter((m) => m.t === 'saved').length;

  await host.handle({ t: 'state', action: 'load', slot: 1 });
  check(lastDone()?.t === 'state-done' && lastDone()!.ok, `cargar el estado: ${JSON.stringify(lastDone())}`);
  const afterLoad = ram();
  check(same(atSave, afterLoad), `la memoria vuelve a la del momento guardado (difieren ${differing(atSave, afterLoad)} bytes)`);
  check(same(emulator.saveRam(), saveAtSave), 'la memoria de guardado vuelve a la del estado');

  await play(6 * 60);
  check(posted.filter((m) => m.t === 'saved').length === writesBefore, 'tras cargar, el guardado periódico no escribe el .sav');
  check(same(readFileSync(sav), onDisk), 'el .sav del disco sigue como estaba (con lo guardado después, no con lo del estado)');

  await host.handle({ t: 'state', action: 'undo' });
  check(lastDone()?.t === 'state-done' && lastDone()!.ok, `deshacer la carga: ${JSON.stringify(lastDone())}`);
  const afterUndo = ram();
  check(same(beforeLoad, afterUndo), `deshacer vuelve a la memoria de antes de cargar (difieren ${differing(beforeLoad, afterUndo)} bytes)`);

  await host.stop();
  check(same(readFileSync(sav), onDisk), 'al cerrar, el .sav sigue como estaba');
}

main()
  .catch((err) => {
    console.error(err);
    failed = true;
  })
  .finally(() => process.exit(failed ? 1 : 0));
