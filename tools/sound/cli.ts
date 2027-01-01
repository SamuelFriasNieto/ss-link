// Comprueba con un juego real que el sonido a 1× aguanta a otras velocidades (ADR 0021): graba la misma música con el
// juego sin tocar y con el juego acelerado, y mide cuánto se parecen. Deja las grabaciones en .wav para escucharlas.
// Uso (desde la raíz): pnpm --filter @ss-link/tools sound -- <rom> <copia.sav> <carpeta-salida> <plan.json> [velocidades] [--minimo=0.75]
// Con `-` en lugar de la partida, el juego empieza sin ella; también vale un estado guardado del emulador (`.state`).
// `--minimo`: falla si alguna velocidad con el sonido a 1× se parece menos que eso.
// El plan (como los de tools/headless) lleva el juego, a 1×, hasta donde suene música. Usa siempre una COPIA del .sav.
import { openEmulator } from '@ss-link/adapter-libretro-desktop';
import { systemFor } from '@ss-link/core';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SoundSpeed } from '../../apps/desktop/src/engine/sound-speed';
import { plugins } from '../../apps/desktop/src/plugins';
import { inputState } from '../headless/input';
import { parsePlan } from '../headless/plan';
import { LAUNCHER } from '../rust/inside';
import { similarity } from './similarity';

const from = process.env.INIT_CWD ?? process.cwd();
const all = process.argv.slice(2);
const args = all.filter((a) => !a.startsWith('--'));
const minimum = Number(all.find((a) => a.startsWith('--minimo='))?.slice('--minimo='.length) ?? 0);
if (Number.isNaN(minimum)) throw new Error('--minimo tiene que ser un número, con punto: --minimo=0.75');
const [romPath, savPath, outDir, planPath] = args.slice(0, 4).map((a) => resolve(from, a));
const savArg = args[1];
const isState = savArg?.endsWith('.state');
if (!planPath) {
  console.error('Uso: pnpm --filter @ss-link/tools sound -- <rom> <copia.sav> <carpeta-salida> <plan.json> [0.5,2,4]');
  process.exit(1);
}
const root = resolve(__dirname, '..', '..');
/** Grabaciones a la vez, además de la de referencia. */
const AT_ONCE = 3;
const system = systemFor(romPath, plugins);
if (!system) throw new Error(`Ninguna consola abre ese archivo: ${romPath}`);

/** Graba `seconds` de sonido al acabar el plan. `how`: sin tocar la ROM, frenando la consola o comprimiendo. */
function record(how: 'original' | 'slowed' | 'stretched', speed: number, seconds: number, file: string): void {
  const work = mkdtempSync(join(outDir, 'core-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true })); // también si la grabación falla
  // Como en la app (`host.ts`): la ROM solo se lee para cambiarla. Las de 3DS no caben en memoria, y ahí frena el emulador.
  const rom = system!.soundPacing ? new Uint8Array(readFileSync(romPath)) : null;
  const pacing = rom && how === 'slowed' ? system!.soundPacing!(rom) : null;
  if (rom && how === 'slowed' && !pacing) throw new Error('No se reconoce el programa de sonido de este juego');
  for (const p of pacing?.patches ?? []) rom!.set(p.bytes, p.offset);

  const emu = openEmulator(system!, join(root, 'cores'), { system: work, save: work });
  const ownPace = how === 'slowed' && !pacing;
  if (ownPace && !emu.setSoundSlowdown) throw new Error('En esa consola el sonido no se puede llevar a su ritmo');
  const parts: Int16Array[] = [];
  let recording = false;
  let now = 1;
  emu.onAudio((s) => {
    const out = sound.process(s, ownPace ? 1 : now, how === 'slowed');
    if (recording) parts.push(out.slice());
  });
  const av = emu.load(rom, romPath);
  const sound = new SoundSpeed(av.sampleRate);
  if (savArg !== '-' && !isState && !emu.writeSaveRam(new Uint8Array(readFileSync(savPath)))) throw new Error('El emulador no aceptó la partida');
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      const w = pacing?.pace(now);
      if (w) emu.write(w.region, w.address, w.bytes);
      if (ownPace && !emu.setSoundSlowdown!(now)) throw new Error(`El emulador no acepta ${now}×`);
      emu.runFrame();
    }
  };
  if (isState) {
    run(10); // antes no hay memoria
    if (!emu.loadState(new Uint8Array(readFileSync(savPath)))) throw new Error('El emulador no aceptó el estado');
  }
  for (const step of parsePlan(JSON.parse(readFileSync(planPath, 'utf8')))) {
    if ('wait' in step) run(step.wait);
    if (!('press' in step)) continue;
    emu.setInput(inputState(step.press));
    run(step.frames);
    emu.setInput(inputState([]));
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
  return {
    rate: b.readUInt32LE(24),
    mono: Float64Array.from({ length: (b.length - 44) >> 2 }, (_, i) => (b.readInt16LE(44 + i * 4) + b.readInt16LE(46 + i * 4)) / 2),
  };
}

const only = process.env.SSLINK_RECORD;
if (only) {
  const [how, speed, seconds, file] = JSON.parse(only) as Parameters<typeof record>;
  record(how, speed, seconds, file);
  process.exit(0);
}

/** Cada grabación va en su proceso: el núcleo no se puede volver a cargar en el mismo (ADR 0005). Solo ellas van en el motor de Rust: comparar es calcular, y en Node tarda mucho menos. */
const recorded = (how: Parameters<typeof record>[0], speed: number, seconds: number) => {
  const file = join(outDir, `${how}-${speed}x.wav`);
  const child = spawn(process.execPath, [...process.execArgv, LAUNCHER, __filename, ...args], {
    env: { ...process.env, SSLINK_RECORD: JSON.stringify([how, speed, seconds, file]) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', (text) => (errors += text));
  return new Promise<ReturnType<typeof readWav>>((done, fail) =>
    child
      .on('error', fail)
      .on('close', (status) => (status === 0 ? done(readWav(file)) : fail(new Error(`La grabación ${how} a ${speed}× falló:\n${errors.slice(-2000)}`)))),
  );
};

async function main() {
  mkdirSync(outDir, { recursive: true });
  const speeds = (args[4] ?? '0.5,2,3,4,5').split(',').map(Number);
  const wanted = [
    { label: '1× con el sonido preparado', how: 'slowed', speed: 1 },
    ...speeds.map((speed) => ({ label: `${speed}× con el sonido a 1×`, how: 'slowed', speed }) as const),
    { label: '4× con la música acelerada', how: 'stretched', speed: 4 },
  ] as const;
  const reference = recorded('original', 1, 40);
  const results: string[] = [];
  const low: string[] = [];
  let next = 0;
  const work = async () => {
    for (let i = next++; i < wanted.length; i = next++) {
      const { label, how, speed } = wanted[i];
      const [ref, got] = await Promise.all([reference, recorded(how, speed, 15)]);
      const like = similarity(ref.mono, got.mono, ref.rate);
      results[i] = `${label.padEnd(34)} ${like.toFixed(2)}`;
      if (how === 'slowed' && like < minimum) low.push(label);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  console.log('Parecido con el juego sin tocar a 1× (1 = igual):');
  results.forEach((line) => console.log(line));
  if (low.length) throw new Error(`Se parece menos de ${minimum}: ${low.join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
