// Pokémon Esmeralda con el motor de la app, el núcleo y el disco de verdad, y sin ventana: lo que usan las pruebas de esta
// carpeta. Empieza una partida nueva: no usa ninguna tuya. Cada vez que se abre es un proceso (ADR 0005).
import { openEmulator } from '@ss-link/adapter-libretro-desktop';
import { FsStorage } from '@ss-link/adapter-storage-fs';
import type { VideoFrame } from '@ss-link/core';
import { gbaSystem } from '@ss-link/system-gba';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { EngineHost } from '../../apps/desktop/src/engine/host';
import type { FromEngine } from '../../apps/desktop/src/engine/protocol';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import { pluginsFor } from '../../apps/desktop/src/plugins';
import { inputState } from '../headless/input';
import { png } from '../headless/png';
import { parseCondition, runUntil } from '../headless/until';
import { hexBytes, locate, parseWatch, type Watch } from '../headless/watch';

const FPS = 59.73;
/** Casilla (x, y) y mapa, desde `gSaveBlock1Ptr`. El juego la carga ya en la pantalla de título. */
export const PLACE = '[0x03005D8C]:6';
/** La rutina que lleva el juego (`gMain.callback1`): en el mapa es siempre la misma, y en el título no hay. */
export const LOOP = '0x030022C0:4';
/** Lo que deja dicho cada proceso. */
const RESULT = 'RESULTADO ';

/** El nombre de su partida y de la carpeta de sus estados. */
export const saveName = (romPath: string) => basename(romPath).replace(/\.[^.]+$/, '');

export type Emerald = Awaited<ReturnType<typeof openEmerald>>;

export async function openEmerald(romPath: string, data: string, outDir: string) {
  const system = join(data, 'nucleo');
  mkdirSync(system, { recursive: true });
  const emulator = openEmulator(gbaSystem, resolve(__dirname, '..', '..', 'cores'), { system, save: system });
  const posted: FromEngine[] = [];
  let now = 0;
  const host = new EngineHost({
    emulator,
    storage: new FsStorage(data),
    plugins: pluginsFor({ release: false }),
    post: (m) => posted.push(m),
    readRom: async (path) => new Uint8Array(readFileSync(path)),
    romFile,
    locale: 'es',
    now: () => now,
    schedule: () => () => {}, // el bucle se mueve aquí, a mano
    coreVersion: emulator.coreVersion(),
  });
  await host.handle({ t: 'load', romPath });
  if (!posted.some((m) => m.t === 'session')) throw new Error(`No arrancó: ${JSON.stringify(posted.filter((m) => m.t === 'error'))}`);
  let image: VideoFrame | null = null;
  emulator.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));

  const run = async (frames: number, buttons: string[] = []) => {
    await host.handle({ t: 'input', state: inputState(buttons) });
    for (let i = 0; i < frames; i++) {
      now += 1000 / FPS;
      host.step();
    }
    await new Promise((r) => setImmediate(r)); // lo que toque escribir en el disco
  };
  const press = async (button: string, after: number) => {
    await run(6, [button]);
    await run(after);
  };
  const read = (where: Watch) => {
    const part = locate(where, (p) => emulator.read('main', p));
    const view = part && emulator.read('main', part);
    return view && hexBytes(view.raw);
  };
  /** Los bytes de ese sitio (como `--leer` de headless), en hexadecimal. */
  const bytes = (where: string) => read(parseWatch(where));
  const until = (condition: string, keys: string[], max: number, after = 14) =>
    runUntil(
      { condition: parseCondition(condition), keys: keys.map((key) => [key]), frames: keys.includes('RIGHT') ? 24 : 6, after, max },
      { read: () => ({ free: { reason: '' }, battle: { reason: '' }, place: null }), run, bytes: read },
    );

  return {
    host,
    emulator,
    posted,
    run,
    press,
    bytes,
    until,
    shoot: (name: string) => image && png(join(outDir, `${name}.png`), image),
    /** Desde el arranque, una partida nueva hasta poder andar por la casa. */
    async newGame() {
      await until('mem:[0x03005D8C]+4:2=1928', ['A', 'START'], 30_000); // el camión de la mudanza
      await until('mem:[0x03005D8C]+4:2=0009', ['RIGHT'], 6000, 20); // Villa Raíz
      await until('mem:[0x03005D8C]+4:2=0100', ['A'], 6000); // la casa
      await until('mem:[0x03005D8C]+2:2=0700', ['B'], 6000, 30); // la madre acaba de hablar y el jugador da un paso
      for (let i = 0; i < 4; i++) await press('B', 40);
      await run(200);
    },
    /** Desde el arranque, la partida guardada. `mapLoop`: la rutina del mapa, para saber que ya se está en él. */
    async resume(mapLoop: string) {
      await until(`mem:${LOOP}=${mapLoop}`, ['A', 'START'], 6000);
      await run(200);
    },
    /** Guarda dentro del juego, con el jugador libre. `again`: ya se ha guardado sin cerrar, y el menú se abre en Guardar. */
    async save(name: string, again = false) {
      const before = emulator.saveRam()!;
      await press('START', 60);
      for (let i = 0; i < (again ? 0 : 2); i++) await press('DOWN', 20);
      this.shoot(`${name}-menu`);
      // Guardar, sí y, si ya había otra, sustituirla. Las que sobran no hacen nada: el juego está escribiendo.
      for (let i = 0; i < 6; i++) await press('A', 100);
      await run(500);
      if (Buffer.compare(before, emulator.saveRam()!) === 0) throw new Error('el juego no ha guardado');
    },
  };
}

/** Lo que un proceso de `inOwnProcess` contesta. */
export const answer = (result: unknown) => console.log(RESULT + JSON.stringify(result));

/** Corre el mismo programa en otro proceso, con esos argumentos, y devuelve lo que conteste. */
export function inOwnProcess<T>(file: string, ...args: string[]): T {
  const child = spawnSync(process.execPath, [...process.execArgv, file, ...args], { encoding: 'utf8' });
  const lines = child.stdout.split('\n');
  const result = lines.find((line) => line.startsWith(RESULT));
  for (const line of lines) if (/^(OK|FALLO) /.test(line)) console.log(line);
  if (child.status !== 0 && result) throw new Error('no ha salido bien: mira los FALLO');
  if (!result) throw new Error(`${child.stdout}${child.stderr}`);
  return JSON.parse(result.slice(RESULT.length));
}
