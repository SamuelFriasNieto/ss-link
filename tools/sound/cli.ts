// Comprueba con un juego real que el sonido a 1× aguanta a otras velocidades (ADR 0021): graba la misma música con el
// juego sin tocar y con el juego acelerado, y mide cuánto se parecen. Deja las grabaciones en .wav para escucharlas.
// Uso (desde la raíz): pnpm --filter @ss-link/tools sound -- <rom> <copia.sav> <carpeta-salida> <plan.json> [velocidades]
// El plan (como los de tools/headless) lleva el juego, a 1×, hasta donde suene música. Usa siempre una COPIA del .sav.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { ndsSystem } from '@ss-link/system-nds';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SoundSpeed } from '../../apps/desktop/src/engine/sound-speed';
import { parsePlan } from '../headless/plan';
import { similarity } from './similarity';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const [romPath, savPath, outDir, planPath] = args.slice(0, 4).map((a) => resolve(from, a));
if (!planPath) {
  console.error('Uso: pnpm --filter @ss-link/tools sound -- <rom> <copia.sav> <carpeta-salida> <plan.json> [0.5,2,4]');
  process.exit(1);
}
const root = resolve(__dirname, '..', '..');

/** Graba `seconds` de sonido al acabar el plan. `how`: sin tocar la ROM, frenando la consola o comprimiendo. */
function record(how: 'original' | 'slowed' | 'stretched', speed: number, seconds: number, file: string): void {
  const work = mkdtempSync(join(outDir, 'core-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true })); // también si la grabación falla
  const rom = new Uint8Array(readFileSync(romPath));
  const pacing = how === 'slowed' ? ndsSystem.soundPacing!(rom) : null;
  if (how === 'slowed' && !pacing) throw new Error('No se reconoce el programa de sonido de este juego');
  for (const p of pacing?.patches ?? []) rom.set(p.bytes, p.offset);

  const emu = new LibretroEmulator(join(root, 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  const parts: Int16Array[] = [];
  let recording = false;
  let now = 1;
  emu.onAudio((s) => {
    const out = sound.process(s, now, how === 'slowed');
    if (recording) parts.push(out.slice());
  });
  const av = emu.load(rom, romPath);
  const sound = new SoundSpeed(av.sampleRate);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      const w = pacing?.pace(now);
      if (w) emu.write(w.region, w.address, w.bytes);
      emu.runFrame();
    }
  };
  for (const step of parsePlan(JSON.parse(readFileSync(planPath, 'utf8')))) {
    if ('wait' in step) run(step.wait);
    if (!('press' in step)) continue;
    emu.setInput({ buttons: step.press.reduce((m, b) => m | (1 << JOYPAD[b]), 0), pointer: { x: 0, y: 0, pressed: false } });
    run(step.frames);
    emu.setInput({ buttons: 0, pointer: { x: 0, y: 0, pressed: false } });
    run(step.after);
  }
  now = speed;
  recording = true;
  run(Math.round(seconds * av.fps * speed));
  emu.unload();
  writeWav(file, parts, Math.round(av.sampleRate));
}

function writeWav(file: string, parts: Int16Array[], rate: number): void {
  const body = Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + body.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(body.length, 40);
  writeFileSync(file, Buffer.concat([head, body]));
}

function readWav(file: string): { mono: Float64Array; rate: number } {
  const b = readFileSync(file);
  return { rate: b.readUInt32LE(24), mono: Float64Array.from({ length: (b.length - 44) >> 2 }, (_, i) => (b.readInt16LE(44 + i * 4) + b.readInt16LE(46 + i * 4)) / 2) };
}

const only = process.env.SSLINK_RECORD;
if (only) {
  const [how, speed, seconds, file] = JSON.parse(only) as Parameters<typeof record>;
  record(how, speed, seconds, file);
  process.exit(0);
}

mkdirSync(outDir, { recursive: true });
/** Cada grabación va en su proceso: el núcleo no se puede volver a cargar en el mismo (ADR 0005). */
const recorded = (how: Parameters<typeof record>[0], speed: number, seconds: number) => {
  const file = join(outDir, `${how}-${speed}x.wav`);
  const child = spawnSync(process.execPath, [...process.execArgv, __filename, ...args], {
    env: { ...process.env, SSLINK_RECORD: JSON.stringify([how, speed, seconds, file]) },
    encoding: 'utf8',
  });
  if (child.status !== 0) throw new Error(`La grabación ${how} a ${speed}× falló:\n${child.stderr.slice(-2000)}`);
  return readWav(file);
};

const reference = recorded('original', 1, 40);
const compare = (label: string, how: Parameters<typeof record>[0], speed: number) =>
  console.log(`${label.padEnd(34)} ${similarity(reference.mono, recorded(how, speed, 15).mono, reference.rate).toFixed(2)}`);
console.log('Parecido con el juego sin tocar a 1× (1 = igual):');
compare('1× con el sonido preparado', 'slowed', 1);
for (const speed of (args[4] ?? '0.5,2,3,4,5').split(',').map(Number)) compare(`${speed}× con el sonido a 1×`, 'slowed', speed);
compare('4× con la música acelerada', 'stretched', 4);
