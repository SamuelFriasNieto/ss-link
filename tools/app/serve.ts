// El proceso que mantiene abierta la app entre órdenes. Lo lanza `app open`; nadie más tiene que llamarlo.
// Uso: tsx app/serve.ts <raíz del repositorio>
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { startLocalServer, type LocalServer } from '../../apps/rooms-server/src/node-server';
import { askToClose, desktop, electronPath } from '../coop/launch';
import { instanceArgs } from '../coop/setup';
import type { PlayerName } from './actions';
import { IDLE_MS, sessionFiles, type AppSession, type ServeOptions } from './session';

const files = sessionFiles(process.argv[2]);
const options = JSON.parse(readFileSync(files.options, 'utf8')) as ServeOptions;

/** Windows no deja de pintar una ventana aunque esté tapada: sin esto, las capturas salen viejas y el juego parece parado. */
const KEEP_PAINTING = [
  '--disable-features=CalculateNativeWinOcclusion',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
];

/** El puerto que ha elegido Chromium para manejarlo desde fuera: lo apunta en la carpeta de datos. */
async function portOf(dataDir: string, child: ChildProcess): Promise<number> {
  const file = join(dataDir, 'DevToolsActivePort');
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`La app se ha cerrado al abrirse (código ${child.exitCode})`);
    const port = existsSync(file) ? Number(readFileSync(file, 'utf8').split('\n')[0]) : 0;
    if (port) return port;
    await sleep(250);
  }
  throw new Error('La app no ha arrancado en 30 s');
}

async function closeAll(children: ChildProcess[]): Promise<void> {
  children.forEach(askToClose);
  for (let i = 0; i < 40 && children.some((c) => c.exitCode === null); i++) await sleep(250);
  for (const c of children) if (c.exitCode === null) c.kill();
  for (let i = 0; i < 20 && children.some((c) => c.exitCode === null && c.signalCode === null); i++) await sleep(100);
}

async function main(): Promise<void> {
  const players: PlayerName[] = options.two ? ['A', 'B'] : ['A'];
  const children: ChildProcess[] = [];
  let server: LocalServer | null = null;
  try {
    server = await startLocalServer();
    const opened: AppSession['players'] = [];
    for (const name of players) {
      const dataDir = files.dataDir(name);
      const rom = name === 'A' ? options.rom : options.romB;
      const args = instanceArgs(name, { rom, roomsUrl: server.url, dataDir, speed: options.speed });
      // Con una sola copia no hay sala que compartir.
      const own = options.two ? args : args.filter((a) => !a.startsWith('--room='));
      const child = spawn(electronPath(), [desktop, ...KEEP_PAINTING, '--remote-debugging-port=0', '--muted', ...own], {
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      children.push(child);
      opened.push({ name, port: await portOf(dataDir, child), rom });
    }
    // De una vez: quien espera este archivo no debe leerlo a medias.
    writeFileSync(`${files.session}.tmp`, JSON.stringify({ pid: process.pid, players: opened, shots: options.shots } satisfies AppSession));
    renameSync(`${files.session}.tmp`, files.session);
    while (!existsSync(files.close) && children.every((c) => c.exitCode === null) && Date.now() - statSync(files.session).mtimeMs < IDLE_MS) await sleep(500);
  } finally {
    await closeAll(children);
    await server?.close();
  }
}

main().then(
  () => {
    rmSync(files.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    process.exit(0);
  },
  (err) => {
    console.error(err); // queda en app.log, que enseña `app open`
    process.exit(1);
  },
);
