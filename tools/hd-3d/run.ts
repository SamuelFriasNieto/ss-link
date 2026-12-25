/* eslint-disable @typescript-eslint/no-explicit-any -- FFI con punteros sin tipo, como en libretro-desktop */
// Prototipo (issue #373): arranca el juego sin ventana con un dibujado y una resolución, y mide o captura.
// Uso: tsx hd-3d/run.ts --rom=<rom> --sav=<copia.sav> --out=<carpeta> --mode=software|opengl|compute --scale=1 [opciones]
//   --plan=<plan.json>    pasos de tools/headless (wait, press, touch, shot) · --state=<archivo> empieza en un estado
//   --save-state=<archivo> guarda el estado al terminar el plan · --bench mide · --late lectura sin esperar
//   --wide panorámica 16:9
import { JOYPAD, LibretroEmulator, separateCoreThreads } from '@ss-link/adapter-libretro-desktop';
import { identifyRom, isUnavailable, MEMORY, PortRegistry, ROM, startSession, WIDE_VIEW, type VideoFrame } from '@ss-link/core';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { plugins as appPlugins } from '../../apps/desktop/src/plugins';
import { parsePlan } from '../headless/plan';
import { png } from '../headless/png';
import { HiddenGl, useGl } from './gl';

export async function run(argv: string[], root: string, onFrame?: (f: VideoFrame) => void) {
  const opt = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split(/=(.*)/s).slice(0, 2))) as Record<string, string | undefined>;
  const has = (k: string) => k in opt;
  const mode = opt.mode ?? 'software';
  const scale = Number(opt.scale ?? 1);
  const out = resolve(opt.out!);
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(out, 'core-'));
  separateCoreThreads();
  const DLL = join(root, 'cores', 'melondsds_libretro.dll');
  const hidden = mode === 'software' ? null : new HiddenGl(scale, has('late'));
  if (hidden) useGl(hidden);

  const rom = new Uint8Array(readFileSync(opt.rom!));
  const emu = new LibretroEmulator(DLL, { system: work, save: work }, ndsSystem.memoryMap);
  const options = (emu as any).core.options;
  options.chosen = { ...options.chosen, melonds_render_mode: mode, melonds_opengl_resolution: String(scale) };
  let frame: VideoFrame | null = null;
  emu.onVideo((f) => {
    frame = f;
    onFrame?.(f);
  });
  const t0 = performance.now();
  emu.load(rom, opt.rom!);
  const loadMs = performance.now() - t0;
  if (opt.sav) emu.writeSaveRam(new Uint8Array(readFileSync(opt.sav)));

  let wide: { apply(r: number | null): number | null } | null = null;
  if (has('wide')) {
    const plugins = { ...appPlugins, features: [] };
    const id = await identifyRom(rom, opt.rom!, plugins);
    const ports = new PortRegistry();
    ports.set(MEMORY, emu);
    ports.set(ROM, { read: async (o, n) => rom.slice(o, o + n) });
    const view = id && startSession(id, plugins, ports).ctx.capabilities.get(WIDE_VIEW);
    if (view && !isUnavailable(view)) wide = view;
  }
  let shown: number | null = null;
  const step = (draw: boolean) => {
    if (wide) shown = wide.apply(16 / 9);
    emu.runFrame(draw);
  };
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) step(i === n - 1);
  };
  frames(120); // el compute compila sus shaders en los primeros fotogramas
  if (opt.state) {
    const ok = emu.loadState(new Uint8Array(readFileSync(opt.state)));
    console.log(`estado cargado: ${ok}`);
    frames(10);
  }
  const up = { x: 0, y: 0, pressed: false };
  const shot = (name: string) => {
    if (frame) png(join(out, `${name}.png`), frame);
    console.log(`${name}: ${frame?.width}x${frame?.height}${wide ? ` panorámica ${shown}` : ''}`);
  };
  for (const s of opt.plan ? parsePlan(JSON.parse(readFileSync(opt.plan, 'utf8'))) : []) {
    if ('wait' in s) frames(s.wait);
    else if ('press' in s) {
      emu.setInput({ buttons: s.press.reduce((m, b) => m | (1 << JOYPAD[b]), 0), pointer: up });
      frames(s.frames);
      emu.setInput({ buttons: 0, pointer: up });
      frames(s.after);
    } else if ('touch' in s) {
      const [x, y] = s.touch;
      emu.setInput({ buttons: 0, pointer: { x: Math.round((x / 256) * 0xfffe - 0x7fff), y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff), pressed: true } });
      frames(s.frames);
      emu.setInput({ buttons: 0, pointer: up });
      frames(s.after);
    } else if ('shot' in s) {
      frames(has('late') ? 2 : 1);
      shot(s.shot);
    } else throw new Error(`Este paso del plan no vale aquí: ${JSON.stringify(s)}`);
  }
  if (opt['save-state']) writeFileSync(opt['save-state'], emu.saveState()!);

  if (has('bench')) {
    const N = 300;
    const batch = (every: number) => {
      hidden?.finish();
      const reads = hidden ? { ...hidden.stats } : null;
      const t = performance.now();
      for (let i = 0; i < N; i++) step(i % every === every - 1);
      hidden?.finish();
      const ms = (performance.now() - t) / N;
      const read = reads && hidden ? (hidden.stats.readMs - reads.readMs) / Math.max(1, hidden.stats.reads - reads.reads) : 0;
      return { ms, read };
    };
    batch(1);
    const result: Record<string, unknown> = { mode, scale, late: has('late'), load: Math.round(loadMs), gl: hidden?.stats.version };
    // Alternadas, para que un tirón del PC no caiga siempre en la misma.
    const runs: Record<number, { ms: number; read: number }[]> = { 1: [], 3: [], 5: [] };
    for (let r = 0; r < 3; r++) for (const every of [1, 3, 5]) runs[every].push(batch(every));
    const mid = (v: number[]) => v.sort((a, b) => a - b)[1].toFixed(2);
    for (const every of [1, 3, 5]) result[`1de${every}`] = `${mid(runs[every].map((x) => x.ms))} ms (leer ${mid(runs[every].map((x) => x.read))})`;
    console.log(JSON.stringify(result));
  }
  emu.unload();
  rmSync(work, { recursive: true, force: true });
}

if (!process.versions.electron)
  run(process.argv.slice(2), process.env.HD_ROOT ?? resolve(__dirname, '..', '..')).then(() => process.exit(0), (err) => {
    console.error(err);
    process.exit(1);
  });
