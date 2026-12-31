// Comprueba con un juego real que se le puede pedir una función y que no usa la memoria que declara
// libre, donde va nuestro código (ADR 0028). Llena esa memoria con marcas y mira si siguen tras andar, abrir los menús,
// guardar, un combate y un cambio de mapa. Sirve aunque el motor aún no ofrezca nada que escriba en ese juego.
// Uso (desde la raíz): pnpm --filter @ss-link/tools free-memory -- <rom> <copia.sav> [--casos menus,guardar,combate] [--capturas <carpeta>]
// El combate es contra el primer entrenador de los datos de prueba; el cambio de mapa, el de llegar hasta él. Usa siempre una
// copia de la partida.
// Con una ROM de 3DS, la partida es su archivo `main` y se prueba todo seguido (`n3ds.ts`).
import { coreFile, JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { identifyRom, type VideoFrame, romBytes } from '@ss-link/core';
import { n3dsSystem } from '@ss-link/system-3ds';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { testing } from '../engines';
import { runFrames } from '../frames';
import { plugins as appPlugins } from '../../apps/desktop/src/plugins';
import { exitCode, required } from '../game';
import { png } from '../headless/png';
import { freeMemory3ds } from './n3ds';

type Button = keyof typeof JOYPAD;
const CASES = ['menus', 'guardar', 'combate'] as const;
type Case = (typeof CASES)[number];

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args.splice(at, 2)[1];
};
const cases = (option('--casos')?.split(',') ?? [...CASES]) as Case[];
const shots = option('--capturas');
const [romPath, savPath] = args.map((a) => resolve(from, a));
if (!savPath || cases.some((c) => !CASES.includes(c))) {
  console.error(`Uso: pnpm --filter @ss-link/tools free-memory -- <rom> <copia.sav> [--casos ${CASES.join(',')}] [--capturas <carpeta>]`);
  process.exit(1);
}
const folder = shots === undefined ? null : resolve(from, shots);
if (folder) mkdirSync(folder, { recursive: true });

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? '  bien' : '  MAL '}  ${what}`);
  failed ||= !ok;
};
const hex = (n: number) => `0x${n.toString(16)}`;

async function run(name: Case, rom: Uint8Array): Promise<void> {
  const id = await identifyRom(romBytes(rom), romPath, { ...appPlugins, features: [] });
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const { freeProbe, mapProgram, testData, travel } = testing(id.match, 'freeProbe', 'mapProgram', 'testData', 'travel');
  const [program, data] = [mapProgram(id.match), testData(id.match)];
  console.log(`\n== ${name} · ${id.match.label}`);
  const work = mkdtempSync(join(tmpdir(), 'sslink-libre-'));
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', coreFile('nds')), { system: work, save: work }, ndsSystem.memoryMap);
  try {
    let image: VideoFrame | null = null;
    emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
    const shot = (what: string) => void (folder && image && png(join(folder, `${name}-${what}.png`), image));
    const frames = (n: number) => {
      runFrames(emu, n);
    };
    const press = (button: Button, held = 6, after = 60) => {
      const pointer = { x: 0, y: 0, pressed: false };
      emu.setInput({ buttons: 1 << JOYPAD[button], pointer });
      frames(held);
      emu.setInput({ buttons: 0, pointer });
      frames(after);
    };

    const trainer = required(data.roles.approaching);
    const walk = trainer.walk ?? 'UP';
    const FACING: Record<string, number> = { UP: 0, DOWN: 1, LEFT: 2, RIGHT: 3 };
    emu.load(rom, romPath);
    emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
    const probe = freeProbe(emu, 'main', program, () => emu.runFrame());

    frames(500);
    for (let i = 0; i < 40 && !probe.where()?.free; i++) press(i % 2 ? 'A' : 'START');
    frames(120);
    const start = probe.where();
    if (!start?.free) return check(false, 'la partida llega al mapa');

    const ask = (when: string) => {
      for (let i = 0; i < 30 && !probe.where()?.free; i++) press('B');
      const { answer, expected } = probe.ask();
      check(answer === expected, `${when}, el juego ejecuta la función y contesta lo que debe (${hex(answer ?? 0)})`);
    };
    ask('al llegar');
    const marks = probe.fill();
    console.log(`  libre: ${hex(marks.from)} a ${hex(marks.to)} (${Math.round((marks.to - marks.from) / 1024)} KiB), sin contar el sitio de GameCaller`);
    const intact = (when: string) => {
      const changed = marks.changed();
      check(
        changed.length === 0,
        `intacta ${when}${
          changed.length
            ? `: ${changed
                .slice(0, 5)
                .map(([a, b]) => `${hex(a)}-${hex(b)}`)
                .join(', ')} (${changed.length} tramos)`
            : ''
        }`,
      );
      shot(when.replaceAll(' ', '-'));
    };

    if (name === 'menus') {
      const before = probe.where();
      let moved = false;
      for (const way of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) {
        press(way, 40, 30);
        const now = probe.where();
        moved ||= now?.x !== before?.x || now?.z !== before?.z;
      }
      check(moved, 'el protagonista anda');
      intact('tras andar');
      let opened = 0;
      for (let option = 0; option < 6; option++) {
        press('X');
        press('DOWN', 6, 20); // el juego recuerda la última opción
        press('A', 6, 150);
        if (!probe.where()) opened++; // una pantalla entera quita el mapa
        intact(`en la opción ${option + 1} del menú`);
        for (let i = 0; i < 8 && !probe.where()?.free; i++) press('B', 6, 80);
      }
      check(opened > 0, `se han abierto pantallas enteras (${opened})`);
    } else if (name === 'guardar') {
      const before = emu.saveRam()!.slice();
      const saved = () => emu.saveRam()!.some((b, i) => b !== before[i]);
      // «Guardar» está en otro sitio en cada juego, y en HG/SS el menú tiene dos columnas.
      for (let option = 0; option < 12 && !saved(); option++) {
        press('X');
        if (option >= 6) press('RIGHT', 6, 20);
        for (let i = 0; i < option % 6; i++) press('DOWN', 6, 20);
        press('A', 6, 200);
        // Guardar no quita el mapa; las demás pantallas, sí: de esas se sale sin tocar nada.
        for (let i = 0; i < 5 && probe.where(); i++) press('A', 6, 200);
        if (saved()) break;
        for (let i = 0; i < 8 && !probe.where()?.free; i++) press('B', 6, 80);
      }
      check(saved(), 'el juego ha guardado');
      intact('tras guardar');
    } else {
      probe.unbeat(trainer.trainer);
      travel(emu, program, { ...trainer, facing: FACING[walk] });
      frames(300);
      const there = probe.where();
      check(there?.map === trainer.map, 'delante del entrenador');
      for (let i = 0; i < 4; i++) press(walk, 16, 16);
      for (let i = 0; i < 60 && probe.where(); i++) press('A');
      check(!probe.where(), 'empieza el combate');
      frames(600);
      intact('en el combate');
      for (let i = 0; i < 400 && !probe.where()?.free; i++) press(i % 4 === 3 ? 'B' : 'A', 6, 40); // la B sale de cambiar de Pokémon
      check(probe.where() !== null, 'acaba el combate');
      intact('tras el combate');
    }
    ask('al acabar');
    intact('tras la última llamada');
  } finally {
    emu.unload();
    rmSync(work, { recursive: true, force: true });
  }
}

async function main() {
  if (n3dsSystem.extensions.some((e) => romPath.toLowerCase().endsWith(e))) await freeMemory3ds(romPath, savPath, folder, check);
  else {
    const rom = new Uint8Array(readFileSync(romPath));
    for (const name of cases) await run(name, rom);
  }
  console.log(failed ? '\nHay algo mal' : '\nTodo bien');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  process.exit(exitCode(err));
});
