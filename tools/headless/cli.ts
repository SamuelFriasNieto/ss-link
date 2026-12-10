// Arranca un juego sin ventana con una COPIA de la partida, sigue un plan de pulsaciones y vuelca RAM y capturas.
// Uso (desde la raíz): pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <carpeta-salida> <plan.json>
// Nunca le pases tu .sav original: usa una copia.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { identifyRom, type VideoFrame } from '@ss-link/core';
import { hgssEngine } from '@ss-link/engine-pokemon-hgss';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { parsePlan } from './plan';

// pnpm deja pasar el separador "--" y ejecuta el script desde tools/: las rutas relativas son respecto a donde se lanzó.
const from = process.env.INIT_CWD ?? process.cwd();
const [romPath, savPath, outDir, planPath] = process.argv
  .slice(2)
  .filter((a) => a !== '--')
  .map((a) => resolve(from, a));
if (!planPath) {
  console.error('Uso: pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <carpeta-salida> <plan.json>');
  process.exit(1);
}

const root = resolve(__dirname, '..', '..');
const plan = parsePlan(JSON.parse(readFileSync(planPath, 'utf8')));
mkdirSync(outDir, { recursive: true });
const work = mkdtempSync(join(outDir, 'core-'));

function png(file: string, f: VideoFrame): void {
  const { rgba, width: w, height: h } = f;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, body: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type), body]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(tb));
    return Buffer.concat([len, tb, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  writeFileSync(file, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

async function main() {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(rom, romPath, { systems: [ndsSystem], families: [], engines: [hgssEngine], features: [] });
  console.log(`ROM: ${id?.rom.header.gameCode ?? '?'} · ${id?.match ? `${id.match.label} (${id.match.level})` : 'sin motor'} · sha1 ${id?.rom.sha1 ?? '?'}`);

  const emu = new LibretroEmulator(join(root, 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));

  let frames = 0;
  const run = (n: number) => {
    for (let i = 0; i < n; i++, frames++) emu.runFrame();
  };
  for (const step of plan) {
    if ('wait' in step) run(step.wait);
    else if ('press' in step) {
      const buttons = step.press.reduce((m, b) => m | (1 << JOYPAD[b]), 0);
      emu.setInput({ buttons, pointer: { x: 0, y: 0, pressed: false } });
      run(step.frames);
      emu.setInput({ buttons: 0, pointer: { x: 0, y: 0, pressed: false } });
      run(step.after);
    } else if ('shot' in step && frame) png(join(outDir, `${step.shot}.png`), frame);
    else if ('dump' in step) {
      const view = emu.read('main');
      if (view) writeFileSync(join(outDir, `${step.dump}.ram`), view.raw);
    }
  }
  console.log(`fotogramas: ${frames} · RAM: ${emu.read('main')?.size ?? 0} bytes`);
  emu.unload();
  rmSync(work, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
