// Abre dos copias de la app en este PC, ya juntas en una sala local, para probar lo que se hace con amigos.
// Uso (desde la raíz): pnpm --filter @ss-link/tools coop [--rom=<rom>] [--rom-b=<rom>] [--sav-a=<sav>] [--sav-b=<sav>] [--speed=5] [--reset]
// Cada copia juega con su propia partida, en .pruebas/a y .pruebas/b: la tuya solo se lee, para copiarla.
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { startLocalServer } from '../../apps/rooms-server/src/node-server';
import { instanceArgs, lastRom, parseArgs, preparePlayer, romOf, saveFile, type CoopOptions } from './setup';

const USAGE = 'Uso: pnpm --filter @ss-link/tools coop [--rom=<rom>] [--rom-b=<rom>] [--sav-a=<sav>] [--sav-b=<sav>] [--speed=5] [--reset]';
const root = resolve(__dirname, '..', '..');
const desktop = join(root, 'apps', 'desktop');
/** La carpeta de datos de la app de verdad. De aquí solo se lee. */
const appData = join(process.env.APPDATA ?? join(homedir(), '.config'), 'ss-link');

/** Pide cerrar la ventana, como si se pulsara la X: así el motor guarda la partida antes de salir. */
function askToClose(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') execFile('taskkill', ['/PID', String(child.pid)], () => {}); // sin /F: solo lo pide
  else child.kill('SIGTERM');
}

function openApp(player: 'A' | 'B', args: string[]): { child: ChildProcess; closed: Promise<void> } {
  const electron = createRequire(join(desktop, 'package.json'))('electron') as unknown as string; // en Node, la ruta del ejecutable
  const child = spawn(electron, [desktop, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on('line', (line) => line.trim() && console.log(`[${player}] ${line}`));
  const closed = new Promise<void>((done) => {
    child.on('error', (err) => {
      console.error(`[${player}] No se pudo abrir la app: ${err.message}`);
      process.exitCode = 1;
      done();
    });
    child.on('exit', (code) => {
      console.log(`[${player}] Cerrada${code ? ` (código ${code})` : ''}`);
      if (code) process.exitCode = 1;
      done();
    });
  });
  return { child, closed };
}

async function main(options: CoopOptions): Promise<void> {
  const last = lastRom(appData);
  const [romA, romB] = [romOf('A', options, last), romOf('B', options, last)];
  if (!romA || !romB) throw new Error(`No sé qué juego abrir: pasa --rom, o abre uno antes en la app.\n${USAGE}`);
  for (const file of [romA, romB, options.savA, options.savB]) if (file && !existsSync(file)) throw new Error(`No existe ${file}`);

  const players = (['A', 'B'] as const).map((player) => {
    const given = player === 'A' ? options.savA : options.savB;
    const rom = player === 'A' ? romA : romB;
    const source = given ?? saveFile(appData, rom);
    const dataDir = join(root, '.pruebas', player.toLowerCase());
    const result = preparePlayer({ dataDir, rom, source, reset: options.reset });
    const ignored = given ? `; ${given} no se ha usado: añade --reset para empezar desde ella` : ' (--reset para volver a copiar la tuya)';
    console.log(`[${player}] ${{ copied: `Partida copiada de ${source}`, kept: `Sigue con su partida de pruebas${ignored}`, new: 'Sin partida: empieza de cero' }[result]}`);
    return { player, dataDir, rom };
  });

  console.log('Compilando la app…');
  const built = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'build.mjs'], { cwd: desktop, stdio: 'inherit' });
  if (built.status !== 0) throw new Error('La app no compila');

  const server = await startLocalServer();
  console.log(`[salas] Servidor local en ${server.url}. Cierra las dos ventanas o pulsa Ctrl+C para acabar.`);
  const apps = players.map(({ player, dataDir, rom }) => openApp(player, instanceArgs(player, { rom, roomsUrl: server.url, dataDir, speed: options.speed })));
  // Con Ctrl+C no se sale aquí: se pide cerrar y se espera a que las dos guarden.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => apps.forEach((a) => askToClose(a.child)));
  await Promise.all(apps.map((a) => a.closed));
  await server.close();
}

const run = async () => main(parseArgs(process.argv.slice(2), process.env.INIT_CWD ?? process.cwd()));
run().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});
