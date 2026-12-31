import { runFrames } from '../frames';
import { plugins } from '../../apps/desktop/src/plugins';
// Comprueba los iconos de los Pokémon (ADR 0035) con el juego real. Saca de la ROM los de todas las especies, formas y
// huevos, en hojas PNG para mirarlos; y, en una COPIA de una partida, cambia el equipo en la memoria por otros
// inventados, abre el menú de equipo y busca el icono de cada uno, píxel a píxel, en lo que pinta el juego.
// Uso (desde la raíz): pnpm --filter @ss-link/tools sprites -- <rom> <copia.sav> <carpeta-salida> [--sin-pokedex]
// `--sin-pokedex`: la partida aún no la tiene, y el equipo es lo primero del menú.
// Las hojas llevan dibujos del juego: no las subas al repositorio.
import { coreFile, JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { type CoreEvents, EventBus, CapabilityRegistry, identifyRom, isUnavailable, MEMORY, PortRegistry, ROM, type VideoFrame, romBytes } from '@ss-link/core';
import { lookOf, type MonLook, type PartyMon, type Sprite, speciesName, SPRITES } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { png } from '../headless/png';
import type { Button } from '../headless/plan';
import { testing } from '../engines';
import { exitCode } from '../game';
import { findSprite } from './compare';

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2);
const pokedex = !args.includes('--sin-pokedex');
const [romPath, savPath, outDir] = args.filter((a) => !a.startsWith('--')).map((a) => resolve(from, a));
if (!outDir) {
  console.error('Uso: pnpm --filter @ss-link/tools sprites -- <rom> <copia.sav> <carpeta-salida> [--sin-pokedex]');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
const work = mkdtempSync(join(outDir, 'core-'));

const look = (species: number, over: Partial<MonLook> = {}): MonLook => ({ species, form: 0, egg: false, ...over });
const mon = (over: Pick<PartyMon, 'species'> & Partial<PartyMon>) =>
  partyMon({ pid: 0x12000000 + over.species * 0x100 + 0xf0, nickname: 'PRUEBA', level: 20, hp: 50, maxHp: 50, ...over });
/** Los iconos se mueven: se mira un rato, hasta ver cada uno en su primer fotograma. */
const LOOKS = 40;

const SIZE = 32;

/** Una hoja con los sprites en filas de `columns`. */
function sheet(file: string, sprites: (Sprite | null)[], columns: number): void {
  const width = columns * SIZE;
  const height = Math.ceil(sprites.length / columns) * SIZE;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  sprites.forEach((s, n) => {
    for (let i = 0; s && i < SIZE * SIZE; i++) {
      const at = ((Math.floor(n / columns) * SIZE + Math.floor(i / SIZE)) * width + (n % columns) * SIZE + (i % SIZE)) * 4;
      if (s.rgba[i * 4 + 3]) rgba.set(s.rgba.subarray(i * 4, i * 4 + 4), at);
    }
  });
  png(join(outDir, file), { rgba, width, height });
}

async function main(): Promise<number> {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');

  const { females, forms, setTeam, species: last, teams, touch } = testing(id.match, 'iconTest').iconTest(id.match);
  const ports = new PortRegistry();
  ports.set(ROM, { read: async (offset, length) => rom.slice(offset, offset + length) });
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', coreFile('nds')), { system: work, save: work }, ndsSystem.memoryMap);
  ports.set(MEMORY, emu);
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
  const sprites = capabilities.get(SPRITES);
  if (isUnavailable(sprites)) throw new Error(sprites.reason);

  let failures = 0;
  const all = (looks: MonLook[]) => Promise.all(looks.map((l) => sprites.icon(l)));
  const species = Array.from({ length: last }, (_, i) => i + 1);
  for (const [name, looks, columns] of [
    ['especies', species.map((s) => look(s)), 25],
    [
      'formas-y-huevos',
      [
        ...forms.flatMap(([s, n]) => Array.from({ length: n }, (_, form) => look(s, { form }))),
        ...females.map((s) => look(s, { female: true })),
        look(1, { egg: true }),
        look(490, { egg: true }),
      ],
      14,
    ],
  ] as const) {
    const found = await all([...looks]);
    const missing = looks.filter((_, i) => !found[i]);
    failures += missing.length;
    sheet(`${name}.png`, found, columns);
    console.log(
      `${name}: ${found.length - missing.length} de ${found.length}${missing.length ? ` · faltan ${missing.map((l) => `${speciesName(l.species)} ${l.form}`).join(', ')}` : ''}`,
    );
  }

  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  const run = (n: number) => {
    runFrames(emu, n);
  };
  const press = (button: Button, after: number) => {
    const idle = { x: 0, y: 0, pressed: false };
    emu.setInput({ buttons: 1 << JOYPAD[button], pointer: idle });
    run(6);
    emu.setInput({ buttons: 0, pointer: idle });
    run(after);
  };
  const tap = ([x, y]: [number, number], after: number) => {
    // El puntero de libretro recorre las dos pantallas juntas, una encima de otra.
    emu.setInput({ buttons: 0, pointer: { x: Math.round((x / 256) * 0xfffe - 0x7fff), y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff), pressed: true } });
    run(6);
    emu.setInput({ buttons: 0, pointer: { x: 0, y: 0, pressed: false } });
    run(after);
  };
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  run(400);
  for (const [b, after] of [
    ['START', 120],
    ['A', 120],
    ['A', 120],
    ['A', 200],
    ['A', 300],
    ['B', 60],
  ] as const)
    press(b, after);
  if (touch) run(300); // el cartel con el nombre del mapa: hasta que se va, el menú no se abre

  for (const [t, team] of teams.map((t) => t.map(mon)).entries()) {
    setTeam(emu, team);
    press('X', 60);
    if (touch) tap(touch, 200);
    else {
      // La Pokédex, y debajo el equipo. La segunda vez el cursor ya está en él.
      if (t === 0 && pokedex) press('DOWN', 20);
      press('A', 150);
    }
    const best = team.map(() => Infinity);
    const icons = await Promise.all(team.map((m) => sprites.icon(lookOf(m))));
    if (frame) png(join(outDir, `equipo-${t + 1}.png`), frame);
    const watch = () => {
      for (let n = 0; n < LOOKS && best.some((b) => b > 0); n++, run(3)) {
        const now = frame;
        if (now) icons.forEach((icon, i) => icon && best[i] > 0 && (best[i] = Math.min(best[i], findSprite(now, icon).missed)));
      }
    };
    watch();
    // En Platino, la Ball del elegido tapa parte de su icono: con el cursor en otro se ve entero.
    if (best.some((b) => b > 0)) {
      press('DOWN', 20);
      watch();
    }
    team.forEach((m, i) => {
      const ok = best[i] === 0;
      if (!ok) failures++;
      console.log(
        `${ok ? 'bien' : 'MAL '} ${t + 1}-${i + 1} ${m.egg ? 'huevo de ' : ''}${speciesName(m.species)} forma ${m.form}${ok ? '' : `: le faltan ${best[i]} píxeles`}`,
      );
    });
    press('B', 150);
    press('B', 60);
  }
  emu.unload();
  return failures;
}

main()
  .then((failures) => {
    console.log(failures ? `${failures} no coinciden` : 'todo coincide');
    process.exitCode = failures ? 1 : 0;
  })
  .catch((err) => {
    process.exitCode = exitCode(err);
  })
  .finally(() => rmSync(work, { recursive: true, force: true }));
