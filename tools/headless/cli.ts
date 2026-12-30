import { plugins as allPlugins } from '../../apps/desktop/src/plugins';
// Arranca un juego sin ventana con una COPIA de la partida, sigue un plan de pulsaciones y vuelca RAM y capturas. En cada
// captura imprime lo que lee el motor (mapa, casilla, equipo, combate y objetos del mapa), para comprobar una versión sin abrir la app.
// Uso (desde la raíz): pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <carpeta-salida> <plan.json> [--panoramica] [--resolucion=2] [--leer=0x005E9E90:4]
// Con una ROM de 3DS, <copia.sav> es el archivo `main` de su partida, y cada volcado son varios archivos: uno por zona de memoria en uso.
// Con un guion (-) en vez de la copia, empieza una partida nueva.
// Con --leer (se puede repetir), cada captura dice además esos bytes de la memoria del juego. [0x03005D8C]+4:2 sigue el puntero que hay en esa dirección.
// Con --panoramica pide 16:9 (ADR 0064) y en cada captura dice qué lleva la imagen: si la lleva, sale apretada a lo ancho.
// Con --resolucion dibuja con OpenGL a tantas veces la de la consola (ADR 0070), y las capturas salen a ese tamaño.
// Un paso `until` juega hasta llegar a un punto (docs/herramientas.md, «Esperar en vez de contar fotogramas»).
// Nunca le pases tu .sav original: usa una copia.
import { openEmulator } from '@ss-link/adapter-libretro-desktop';
import {
  identifyRom,
  isUnavailable,
  MEMORY,
  type MemoryPart,
  PortRegistry,
  ROM,
  startSession,
  systemFor,
  WIDE_VIEW,
  type Session,
  type VideoFrame,
} from '@ss-link/core';
import { GAME_TEXT, INSTANT_TEXT, MAP_ITEMS } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readGame } from '../../apps/desktop/src/engine/reading';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import { inputState } from './input';
import { parsePlan } from './plan';
import { play } from './play';
import { png } from './png';
import { describeBattle, describeGame, describeItems } from './report';
import { describe, runUntil } from './until';
import { describeBytes, hex, hexBytes, locate, parseWatch, type Watch } from './watch';

// pnpm deja pasar el separador "--" y ejecuta el script desde tools/: las rutas relativas son respecto a donde se lanzó.
const from = process.env.INIT_CWD ?? process.cwd();
const NEW_GAME = '-';
const [romPath, savPath, outDir, planPath] = process.argv
  .slice(2)
  .filter((a) => a !== '--' && a !== '--panoramica' && !a.startsWith('--resolucion=') && !a.startsWith('--leer='))
  .map((a) => (a === NEW_GAME ? a : resolve(from, a)));
const resolution = Number(process.argv.find((a) => a.startsWith('--resolucion='))?.split('=')[1] ?? 1);
const watched = process.argv.filter((a) => a.startsWith('--leer=')).map((a) => parseWatch(a.slice('--leer='.length)));
const wide = process.argv.includes('--panoramica') ? 16 / 9 : null;
if (!planPath || !Number.isInteger(resolution) || resolution < 1) {
  console.error(
    'Uso: pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <carpeta-salida> <plan.json> [--panoramica] [--resolucion=2] [--leer=0x005E9E90:4]',
  );
  process.exit(1);
}

const root = resolve(__dirname, '..', '..');
const plugins = { ...allPlugins, features: [] };
const system = systemFor(romPath, plugins);
if (!system) throw new Error(`Ningún sistema reconoce ${romPath}`);
const touch = system.screens.find((s) => s.touch);
const plan = parsePlan(JSON.parse(readFileSync(planPath, 'utf8')), { until: true, touchScreen: touch && [touch.width, touch.height] });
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
  const rom = romFile(romPath);
  const id = await identifyRom(rom, romPath, plugins);
  console.log(`ROM: ${id?.rom.header.gameCode ?? '?'} · ${id?.match ? `${id.match.label} (${id.match.level})` : 'sin motor'} · sha1 ${id?.rom.sha1 ?? '?'}`);

  const saved = savPath === NEW_GAME ? null : new Uint8Array(readFileSync(savPath));
  const emu = openEmulator(system!, join(root, 'cores'), { system: work, save: work }, { resolution });
  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  emu.load(null, romPath);
  const start = () => {
    if (emu.resolution !== resolution)
      throw new Error(`No se puede dibujar a ${resolution}×: ni este equipo ni el núcleo de esta consola dan más de ${emu.resolution}×`);
    if (saved && !emu.writeSaveRam(saved) && system !== ndsSystem) throw new Error('El emulador no aceptó la partida');
    const ports = new PortRegistry();
    ports.set(MEMORY, emu);
    ports.set(ROM, rom);
    return id ? startSession(id, plugins, ports) : null;
  };
  await play(emu, start, (session) => runPlan(emu, session, () => frame));
}

async function runPlan(emu: ReturnType<typeof openEmulator>, session: Session | null, currentFrame: () => VideoFrame | null) {
  /** Lo que lee el motor ahora mismo (o la familia, si el motor no sabe). */
  const game = () => {
    const read = session && readGame(session);
    return `${describeGame(read?.position ?? null, read?.party ?? null)} | ${describeBattle(read?.battle ?? null)}`;
  };

  const text = session?.ctx.capabilities.get(GAME_TEXT);
  // Sin esperarlos: en 3DS no se sabe el idioma hasta que el juego carga la partida.
  let itemNames: readonly string[] | null = null;
  if (text && !isUnavailable(text)) void text.names('item').then((names) => (itemNames = names));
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
  const read = (part: MemoryPart) => emu.read('main', part);
  const look = (watch: Watch) => {
    const part = locate(watch, read);
    return part && read(part);
  };
  const hold = (buttons: string[]) => emu.setInput(inputState(buttons));
  const shoot = async (name: string) => {
    const frame = currentFrame();
    if (frame) png(join(outDir, `${name}.png`), frame);
    console.log(`${name}: ${game()} | ${await items()}${wide === null ? '' : ` | imagen ${shown === null ? 'normal' : 'panorámica'}`}`);
    for (const watch of watched) console.log(`  ${describeBytes(watch, look(watch))}`);
  };
  for (const [i, step] of plan.entries()) {
    if ('until' in step) {
      if (!session) throw new Error(`paso ${i + 1}: sin motor para esta ROM no se puede esperar con "until"`);
      const before = frames;
      try {
        await runUntil(
          { ...step, condition: step.until },
          {
            read: () => readGame(session).now,
            bytes(where) {
              const view = look(where);
              return view && hexBytes(view.raw);
            },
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
      console.log(`paso ${i + 1}: ${describe(step.until)} tras ${frames - before} fotogramas`);
    } else if ('wait' in step) run(step.wait);
    else if ('press' in step) {
      hold(step.press);
      run(step.frames);
      hold([]);
      run(step.after);
    } else if ('touch' in step) {
      emu.setInput(inputState([], step.touch, system!.screens));
      run(step.frames);
      hold([]);
      run(step.after);
    } else if ('save' in step) {
      const now = emu.saveRam();
      if (now) writeFileSync(join(outDir, `${step.save}.sav`), now);
    } else if ('shot' in step) await shoot(step.shot);
    else if ('instantText' in step) instantText = step.instantText;
    else if ('dump' in step) {
      const zones = emu.zones();
      for (const zone of zones) {
        const view = emu.read('main', zone);
        const name = zones.length === 1 ? step.dump : `${step.dump}-${hex(zone.address)}`;
        if (view) writeFileSync(join(outDir, `${name}.ram`), view.raw);
        else console.warn(`${name}: no se ha podido leer (${zone.length} bytes)`);
      }
    }
  }
  console.log(`fotogramas: ${frames} · RAM: ${emu.zones().reduce((sum, zone) => sum + zone.length, 0)} bytes`);
}

main().catch((err: Error) => {
  console.error(err.cause ? err.message : err);
  process.exit(1);
});
