import { plugins as appPlugins } from '../../apps/desktop/src/plugins';
// Arranca un juego sin ventana con una COPIA de la partida, sigue un plan de pulsaciones y vuelca RAM y capturas. En cada
// captura imprime lo que lee el motor (mapa, casilla, equipo, combate y objetos del mapa), para comprobar una versión sin abrir la app.
// Uso (desde la raíz): pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <carpeta-salida> <plan.json> [--panoramica] [--resolucion=2]
// Con --panoramica pide 16:9 (ADR 0064) y en cada captura dice qué lleva la imagen: si la lleva, sale apretada a lo ancho.
// Con --resolucion dibuja con OpenGL a tantas veces la de la consola (ADR 0070), y las capturas salen a ese tamaño.
// Un paso `until` juega hasta llegar a un punto (docs/herramientas.md, «Esperar en vez de contar fotogramas»).
// Nunca le pases tu .sav original: usa una copia.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { identifyRom, isUnavailable, MEMORY, PortRegistry, ROM, startSession, WIDE_VIEW, type VideoFrame } from '@ss-link/core';
import { BATTLE, GAME_TEXT, INSTANT_TEXT, MAP_ITEMS, PARTY, POSITION } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readGame, runUntil } from '../playing/until';
import { parsePlan } from './plan';
import { png } from './png';
import { describeBattle, describeGame, describeItems } from './report';

// pnpm deja pasar el separador "--" y ejecuta el script desde tools/: las rutas relativas son respecto a donde se lanzó.
const from = process.env.INIT_CWD ?? process.cwd();
const [romPath, savPath, outDir, planPath] = process.argv
  .slice(2)
  .filter((a) => a !== '--' && a !== '--panoramica' && !a.startsWith('--resolucion='))
  .map((a) => resolve(from, a));
const resolution = Number(process.argv.find((a) => a.startsWith('--resolucion='))?.split('=')[1] ?? 1);
const wide = process.argv.includes('--panoramica') ? 16 / 9 : null;
if (!planPath || !Number.isInteger(resolution) || resolution < 1) {
  console.error('Uso: pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <carpeta-salida> <plan.json> [--panoramica] [--resolucion=2]');
  process.exit(1);
}

const root = resolve(__dirname, '..', '..');
const plan = parsePlan(JSON.parse(readFileSync(planPath, 'utf8')), { until: true });
mkdirSync(outDir, { recursive: true });
const work = mkdtempSync(join(outDir, 'core-'));
process.on('exit', () => {
  try {
    rmSync(work, { recursive: true, force: true });
  } catch {
    // Al salir por un fallo, el núcleo puede tener aún algo abierto: lo que importa es el mensaje de ese fallo.
  }
});

async function main() {
  const rom = new Uint8Array(readFileSync(romPath));
  const plugins = { ...appPlugins, features: [] };
  const id = await identifyRom(rom, romPath, plugins);
  console.log(`ROM: ${id?.rom.header.gameCode ?? '?'} · ${id?.match ? `${id.match.label} (${id.match.level})` : 'sin motor'} · sha1 ${id?.rom.sha1 ?? '?'}`);

  const emu = new LibretroEmulator(join(root, 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap, { resolution });
  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  if (emu.resolution !== resolution) throw new Error(`Este equipo no puede dibujar a ${resolution}×`);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(ROM, { read: async (offset, length) => rom.slice(offset, offset + length) });
  const session = id ? startSession(id, plugins, ports) : null;
  /** Lo que lee el motor ahora mismo (o la familia, si el motor no sabe). */
  const game = () => {
    const position = session?.ctx.capabilities.get(POSITION);
    const party = session?.ctx.capabilities.get(PARTY);
    const battle = session?.ctx.capabilities.get(BATTLE);
    const read = <T,>(cap: { read(): T } | { unavailable: true; reason: string } | undefined) => (cap === undefined ? null : 'read' in cap ? cap.read() : cap);
    return `${describeGame(read(position), read(party))} | ${describeBattle(read(battle))}`;
  };

  const text = session?.ctx.capabilities.get(GAME_TEXT);
  const itemNames = text && !isUnavailable(text) ? await text.names('item') : null;
  /** Los objetos del mapa (ADR 0067): salen de la ROM, así que la primera vez que se piden en un mapa aún no están. */
  const items = async () => {
    const cap = session?.ctx.capabilities.get(MAP_ITEMS);
    if (!cap || isUnavailable(cap)) return describeItems(cap ?? null, () => undefined);
    cap.here();
    await new Promise((r) => setTimeout(r, 100));
    return describeItems(cap.here(), (n) => itemNames?.[n]);
  };

  let frames = 0;
  let shown: number | null = null;
  /** Como la app, se pide en cada fotograma; null mientras el plan no lo nombre. */
  let instantText: boolean | null = null;
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      const view = wide === null ? undefined : session?.ctx.capabilities.get(WIDE_VIEW);
      shown = !view || isUnavailable(view) ? null : view.apply(wide);
      if (instantText !== null) {
        const text = session?.ctx.capabilities.get(INSTANT_TEXT);
        const can = !text || isUnavailable(text) ? text : text.apply(instantText);
        if (can !== true) throw new Error(`Sin texto instantáneo: ${can?.reason ?? 'sin motor'}`);
      }
      emu.runFrame(i === n - 1); // solo se dibuja el último, como la app acelerada (ADR 0032)
    }
    frames += n;
  };
  const hold = (buttons: string[]) =>
    emu.setInput({ buttons: buttons.reduce((m, b) => m | (1 << JOYPAD[b as keyof typeof JOYPAD]), 0), pointer: { x: 0, y: 0, pressed: false } });
  const shoot = async (name: string) => {
    if (frame) png(join(outDir, `${name}.png`), frame);
    console.log(`${name}: ${game()} | ${await items()}${wide === null ? '' : ` | imagen ${shown === null ? 'normal' : 'panorámica'}`}`);
  };
  for (const [i, step] of plan.entries()) {
    if ('until' in step) {
      if (!session) throw new Error(`paso ${i + 1}: sin motor para esta ROM no se puede esperar con "until"`);
      const before = frames;
      try {
        await runUntil(
          { ...step, condition: step.until },
          {
            read: () => readGame(session),
            run(n, buttons) {
              hold(buttons);
              run(n);
            },
          },
        );
      } catch (err) {
        await shoot(`parado-${i + 1}`);
        throw new Error(`paso ${i + 1}: ${(err as Error).message}. Mira parado-${i + 1}.png`, { cause: err });
      }
      hold([]);
      console.log(`paso ${i + 1}: ${JSON.stringify(step.until)} tras ${frames - before} fotogramas`);
    } else if ('wait' in step) run(step.wait);
    else if ('press' in step) {
      hold(step.press);
      run(step.frames);
      hold([]);
      run(step.after);
    } else if ('touch' in step) {
      const [x, y] = step.touch;
      // El puntero de libretro recorre las dos pantallas juntas, una encima de otra.
      emu.setInput({ buttons: 0, pointer: { x: Math.round((x / 256) * 0xfffe - 0x7fff), y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff), pressed: true } });
      run(step.frames);
      hold([]);
      run(step.after);
    } else if ('save' in step) {
      const saved = emu.saveRam();
      if (saved) writeFileSync(join(outDir, `${step.save}.sav`), saved);
    } else if ('shot' in step) await shoot(step.shot);
    else if ('instantText' in step) instantText = step.instantText;
    else if ('dump' in step) {
      const view = emu.read('main');
      if (view) writeFileSync(join(outDir, `${step.dump}.ram`), view.raw);
    }
  }
  console.log(`fotogramas: ${frames} · RAM: ${emu.read('main')?.size ?? 0} bytes`);
  session?.dispose();
  emu.unload();
}

main().catch((err: Error) => {
  console.error(err.cause ? err.message : err);
  process.exit(1);
});
