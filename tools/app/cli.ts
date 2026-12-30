// Prueba la app de verdad, con su ventana, sin tener que reiniciarla en cada intento: se queda abierta entre órdenes, y todo
// se cuenta en fotogramas del juego, así que da igual que el PC vaya cargado (docs/herramientas.md, «Probar la app»).
// Uso (desde la raíz):
//   pnpm --filter @ss-link/tools app open --rom=<rom> --sav=<partida> [--two] [--rom-b=<rom>] [--sav-b=<partida>] [--speed=5] [--shots=<carpeta>] [--no-enter | --new]
//   pnpm --filter @ss-link/tools app do [a|b|ab] <acción>…
//   pnpm --filter @ss-link/tools app close
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildApp, root } from '../coop/launch';
import { preparePlayer } from '../coop/setup';
import { describeBattle, describeGame } from '../headless/report';
import { inputState } from '../headless/input';
import { screensOf, touchSize } from './console';
import { runUntil, type UntilStep } from '../headless/until';
import { DO_USAGE, parseDo, parseOpen, type Action, type PlayerName } from './actions';
import { askClose, lostSession, openSession, sessionFiles, touchSession, type AppSession, type ServeOptions } from './session';
import { AppWindow, type Answer } from './window';

const USAGE = `Uso: app open --rom=<rom> --sav=<partida> [--two] [--rom-b=<rom>] [--sav-b=<partida>] [--speed=5] [--shots=<carpeta>] [--no-enter | --new]
     app do [a|b|ab] <acción>…
     app close
${DO_USAGE}`;
const files = sessionFiles(root);
const NOTHING = inputState([]);
/** Por debajo de esta parte de la velocidad elegida, se avisa. */
const FALLS_SHORT = 0.95;
/** Del texto de la ventana, lo que se enseña siempre; entero, con `text`. */
const TEXT_SHOWN = 500;
/** Lo que se deja a la ventana y al motor tras un clic. */
const AFTER_CLICK = 10;
/** Las esperas largas van por partes: una orden sola podría tardar más de lo que se espera a la ventana. */
const WAIT_PART = 600;
/** Cada cuánto se apunta que la app se está usando, mientras dura una orden. */
const TOUCH_EVERY_MS = 60_000;

const times = (n: number) => `${n.toFixed(1).replace(/\.0$/, '').replace('.', ',')}×`;
const speedOf = ({ real, chosen }: Answer['speed']) =>
  real === null
    ? `velocidad ${times(chosen)}`
    : real < chosen * FALLS_SHORT
      ? `OJO: va a ${times(real)} de ${times(chosen)}, el PC no llega`
      : `va a ${times(real)}`;

async function status(name: PlayerName, window: AppWindow): Promise<void> {
  const { game, speed } = await window.play(0, NOTHING);
  const text = await window.text();
  console.log(`[${name}] ${describeGame(game.position, game.party)} | ${describeBattle(game.battle)} | ${speedOf(speed)}`);
  console.log(`[${name}] ventana: ${text.length > TEXT_SHOWN ? `${text.slice(0, TEXT_SHOWN)}…` : text}`);
}

async function shoot(name: PlayerName, window: AppWindow, shots: string, shot: string): Promise<void> {
  mkdirSync(shots, { recursive: true });
  const file = join(shots, `${shot}-${name.toLowerCase()}.png`);
  writeFileSync(file, await window.screenshot());
  console.log(`[${name}] captura: ${file}`);
}

const until = (window: AppWindow, step: UntilStep) =>
  runUntil(step, {
    read: async () => (await window.play(0, NOTHING)).game.now,
    run: async (frames, buttons) => void (await window.play(frames, inputState(buttons))),
  });

async function act({ name, rom }: AppSession['players'][number], window: AppWindow, shots: string, action: Action): Promise<void> {
  if ('until' in action) await until(window, { ...action, condition: action.until });
  else if ('wait' in action) for (let left = action.wait; left > 0; left -= WAIT_PART) await window.play(Math.min(left, WAIT_PART), NOTHING);
  else if ('press' in action || 'touch' in action) {
    await window.play(action.frames, 'press' in action ? inputState(action.press) : inputState([], action.touch, screensOf(rom)));
    await window.play(action.after, NOTHING);
  } else if ('click' in action) {
    await window.click(action.click);
    await window.play(AFTER_CLICK, NOTHING);
  } else if ('shot' in action) await shoot(name, window, shots, action.shot);
  else if ('js' in action) console.log(`[${name}] ${JSON.stringify(await window.evaluate(action.js))}`);
  else console.log(`[${name}] ${await window.text()}`);
}

/** Hace las acciones, para en la primera que falle y, en todo caso, dice cómo ha quedado. */
async function perform(session: AppSession, name: PlayerName, actions: Action[]): Promise<void> {
  const player = session.players.find((p) => p.name === name);
  if (!player) throw new Error(`No hay copia ${name}: ábrela con --two`);
  const window = await AppWindow.connect(player.port);
  try {
    for (const [i, action] of actions.entries())
      try {
        await act(player, window, session.shots, action);
      } catch (err) {
        console.error(`[${name}] acción ${i + 1}: ${(err as Error).message}`);
        process.exitCode = 1;
        await shoot(name, window, session.shots, 'parado');
        break;
      }
    await status(name, window);
  } finally {
    window.close();
  }
}

async function everyone(session: AppSession, names: PlayerName[], actions: Action[]): Promise<void> {
  touchSession(files);
  const using = setInterval(() => touchSession(files), TOUCH_EVERY_MS);
  const results = await Promise.allSettled(names.map((name) => perform(session, name, actions)));
  clearInterval(using);
  touchSession(files);
  for (const r of results)
    if (r.status === 'rejected') {
      console.error((r.reason as Error).message);
      process.exitCode = 1;
    }
}

async function open(argv: string[]): Promise<void> {
  const o = parseOpen(argv, process.env.INIT_CWD ?? process.cwd());
  if (openSession(files)) throw new Error('Ya hay una app abierta de esta copia del repositorio: úsala con `app do`, o ciérrala con `app close`');
  for (const file of [o.rom, o.romB, o.sav, o.savB]) if (file && !existsSync(file)) throw new Error(`No existe ${file}`);
  buildApp();
  await clearLost();
  mkdirSync(files.dir, { recursive: true });
  const names: PlayerName[] = o.two ? ['A', 'B'] : ['A'];
  for (const name of names) {
    const [rom, sav] = name === 'A' ? [o.rom, o.sav] : [o.romB, o.savB];
    mkdirSync(files.dataDir(name), { recursive: true });
    if (sav) preparePlayer({ dataDir: files.dataDir(name), rom, source: sav, reset: true });
  }
  writeFileSync(
    files.options,
    JSON.stringify({ rom: o.rom, romB: o.romB, two: o.two, speed: o.speed, shots: o.shots ?? join(files.dir, 'capturas') } satisfies ServeOptions),
  );

  const log = openSync(files.log, 'a');
  const server = spawn(process.execPath, [...process.execArgv, join(__dirname, 'serve.ts'), root], {
    cwd: join(root, 'tools'),
    detached: true,
    stdio: ['ignore', log, log],
    windowsHide: true,
  });
  server.unref();
  let session: AppSession | null = null;
  for (let i = 0; i < 300 && !session; i++) {
    if (server.exitCode !== null) throw new Error(`La app no se ha abierto:\n${readFileSync(files.log, 'utf8').slice(-2000)}`);
    await sleep(250);
    session = openSession(files);
  }
  if (!session) throw new Error('La app no se ha abierto en 75 s');
  await Promise.all(session.players.map((p) => ready(p.port)));
  console.log(
    `App abierta. Se cierra con \`app close\`, o sola tras 15 minutos sin órdenes.${o.shots ? '' : ' Al cerrarla se borran sus copias y sus capturas.'}`,
  );
  await everyone(session, names, o.enter ? parseDo(['until:map/A']).actions : []);
}

/** La ventana ya está, pero la ROM tarda un poco más en cargar. */
async function ready(port: number): Promise<void> {
  for (let i = 0; ; i++) {
    let window: AppWindow | null = null;
    try {
      window = await AppWindow.connect(port);
      await window.play(0, NOTHING);
      return;
    } catch (err) {
      if (i >= 120) throw new Error(`El juego no ha arrancado en 30 s: ${(err as Error).message}`, { cause: err });
      await sleep(250);
    } finally {
      window?.close();
    }
  }
}

/** Quita lo que dejara una que se quedó sin su proceso: primero cierra sus ventanas, que tienen la carpeta en uso. */
async function clearLost(): Promise<void> {
  for (const { port } of lostSession(files)?.players ?? [])
    try {
      const window = await AppWindow.connect(port);
      await window.quit().catch(() => undefined); // se cierra sin llegar a contestar
      window.close();
    } catch {
      // Esa ventana ya no estaba.
    }
  try {
    rmSync(files.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  } catch (err) {
    throw new Error(`Una app que se cerró mal sigue usando ${files.dir}: cierra su ventana y repite`, { cause: err });
  }
}

async function close(): Promise<void> {
  if (lostSession(files)) {
    await clearLost();
    console.log('La app se había quedado sin su proceso: cerrada, y sus copias borradas');
    return;
  }
  if (!openSession(files)) {
    console.log('No hay ninguna app abierta');
    return;
  }
  askClose(files);
  for (let i = 0; i < 100 && existsSync(files.dir); i++) await sleep(250);
  if (existsSync(files.dir)) throw new Error(`No se ha cerrado del todo: queda ${files.dir}`);
  console.log('App cerrada, y sus copias borradas');
}

async function main([command, ...argv]: string[]): Promise<void> {
  if (command === 'open') return open(argv);
  if (command === 'close') return close();
  if (command !== 'do') throw new Error(USAGE);
  const session = openSession(files);
  if (!session) throw new Error('No hay ninguna app abierta: ábrela con `app open`');
  const { players, actions } = parseDo(argv, (name) => {
    const player = session.players.find((p) => p.name === name);
    return player && touchSize(screensOf(player.rom));
  });
  await everyone(session, players, actions);
}

main(process.argv.slice(2).filter((a) => a !== '--')).catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});
