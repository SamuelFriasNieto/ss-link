// Comprueba con Pokémon Esmeralda la partida guardada de la GBA, con el motor de la app, el núcleo y el disco de verdad: se
// guarda dentro del juego, se cierra, se vuelve a abrir y sigue donde estaba, con su copia de seguridad. Entre medias, a la
// partida se le añaden 16 bytes, como hacen los emuladores que guardan ahí la hora del reloj: tienen que seguir igual.
// Uso (desde la raíz): pnpm --filter @ss-link/tools gba-save -- <rom> <carpeta-salida>
// Empieza una partida nueva: no usa ninguna tuya. Cada vez que se abre el juego es un proceso (ADR 0005).
import { openEmulator } from '@ss-link/adapter-libretro-desktop';
import { FsStorage } from '@ss-link/adapter-storage-fs';
import type { VideoFrame } from '@ss-link/core';
import { gbaSystem } from '@ss-link/system-gba';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
const PLACE = parseWatch('[0x03005D8C]:6');
/** La rutina que lleva el juego (`gMain.callback1`): en el mapa es siempre la misma, y en el título no hay. */
const LOOP = '0x030022C0:4';
const EXTRA = Uint8Array.from({ length: 16 }, (_, i) => 0xa0 + i);
/** La primera vez que se abre, la segunda y la tercera. */
const VISITS = ['nueva', 'otra-vez', 'final'] as const;
type Visit = (typeof VISITS)[number];
/** Lo que deja dicho cada proceso: dónde aparece el jugador, dónde queda y la rutina del mapa. */
const RESULT = 'RESULTADO ';

const from = process.env.INIT_CWD ?? process.cwd();
const [romArg, outArg, visit, dataArg, loopArg] = process.argv.slice(2).filter((a) => a !== '--');
if (!outArg) {
  console.error('Uso: pnpm --filter @ss-link/tools gba-save -- <rom> <carpeta-salida>');
  process.exit(1);
}
const [romPath, outDir] = [resolve(from, romArg), resolve(from, outArg)];

/** `mapLoop`: la rutina del mapa, para saber que ya se está en él. La dice la primera vez. */
async function open(data: string, visit: Visit, mapLoop: string): Promise<void> {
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
  const bytes = (where: Watch) => {
    const part = locate(where, (p) => emulator.read('main', p));
    const view = part && emulator.read('main', part);
    return view && hexBytes(view.raw);
  };
  const until = (condition: string, keys: string[], max: number, after = 14) =>
    runUntil(
      { condition: parseCondition(condition), keys: keys.map((key) => [key]), frames: keys.includes('RIGHT') ? 24 : 6, after, max },
      { read: () => ({ free: { reason: '' }, battle: { reason: '' }, place: null }), run, bytes },
    );
  const shoot = (name: string) => image && png(join(outDir, `${name}.png`), image);

  try {
    if (visit === 'nueva') {
      await until('mem:[0x03005D8C]+4:2=1928', ['A', 'START'], 30_000); // el camión de la mudanza
      await until('mem:[0x03005D8C]+4:2=0009', ['RIGHT'], 6000, 20); // Villa Raíz
      await until('mem:[0x03005D8C]+4:2=0100', ['A'], 6000); // la casa
      await until('mem:[0x03005D8C]+2:2=0700', ['B'], 6000, 30); // la madre acaba de hablar y el jugador da un paso
      for (let i = 0; i < 4; i++) await press('B', 40);
    } else await until(`mem:${LOOP}=${mapLoop}`, ['A', 'START'], 6000);
    await run(200);
    const opened = bytes(PLACE);

    if (visit !== 'final') {
      if (visit === 'otra-vez') {
        // Para guardar en otra casilla. El primer toque puede que solo lo gire.
        await press('UP', 60);
        await run(24, ['UP']);
        await run(60);
      }
      const before = emulator.saveRam()!;
      await press('START', 60);
      for (const key of ['DOWN', 'DOWN']) await press(key, 20);
      shoot(`${visit}-menu`);
      // Guardar, sí y, si ya había otra, sustituirla. Las que sobran no hacen nada: el juego está escribiendo.
      for (let i = 0; i < 6; i++) await press('A', 100);
      await run(500);
      if (Buffer.compare(before, emulator.saveRam()!) === 0) throw new Error('el juego no ha guardado');
    }
    shoot(visit);
    console.log(RESULT + JSON.stringify([opened, bytes(PLACE), bytes(parseWatch(LOOP))]));
  } catch (err) {
    shoot(`parado-${visit}`);
    throw new Error(`${visit}: ${(err as Error).message}. Mira parado-${visit}.png`, { cause: err });
  }
  await host.stop();
}

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  failed ||= !ok;
};

function all(data: string): void {
  const sav = join(data, 'saves', `${basename(romPath).replace(/\.[^.]+$/, '')}.sav`);
  const read = (path: string) => (existsSync(path) ? readFileSync(path) : Buffer.alloc(0));
  const play = (visit: Visit, mapLoop = ''): [opened: string, closed: string, mapLoop: string] => {
    const child = spawnSync(process.execPath, [...process.execArgv, __filename, romPath, outDir, visit, data, mapLoop], { encoding: 'utf8' });
    const result = child.stdout.split('\n').find((line) => line.startsWith(RESULT));
    if (child.status !== 0 || !result) throw new Error(`${child.stdout}${child.stderr}`);
    return JSON.parse(result.slice(RESULT.length));
  };

  const [, left, mapLoop] = play('nueva');
  const first = read(sav);
  check(first.length === 0x2_0000, `la partida nueva mide 128 KB (${first.length} bytes)`);

  appendFileSync(sav, EXTRA);
  const given = read(sav);
  const [back, moved] = play('otra-vez', mapLoop);
  check(back === left, `se sigue donde se guardó (${left}; ahora, ${back})`);
  check(moved !== left, `el jugador anda antes de volver a guardar (${moved})`);
  const second = read(sav);
  check(second.length === given.length && !second.subarray(0, first.length).equals(first), `lo guardado después está en el disco (${second.length} bytes)`);
  check(second.subarray(first.length).equals(EXTRA), 'los 16 bytes de más siguen igual');
  check(read(`${sav}.bak`).equals(given), 'la copia de seguridad es la partida de antes, entera');

  const [last] = play('final', mapLoop);
  check(last === moved, `se sigue donde se guardó la segunda vez (${last})`);
  check(read(sav).equals(second), 'abrir y cerrar sin guardar no cambia la partida');
}

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  if (VISITS.includes(visit as Visit)) return open(dataArg, visit as Visit, loopArg);
  const data = mkdtempSync(join(tmpdir(), 'sslink-gba-save-'));
  try {
    all(data);
  } finally {
    rmSync(data, { recursive: true, force: true, maxRetries: 5 });
  }
}

main()
  .catch((err) => {
    console.error(err);
    failed = true;
  })
  .finally(() => process.exit(failed ? 1 : 0));
