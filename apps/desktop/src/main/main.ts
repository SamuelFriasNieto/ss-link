// Proceso principal: ventana aislada (sin Node), un proceso de motor por ROM y el canal entre ambos (ADR 0005).
import { app, autoUpdater, BrowserWindow, dialog, ipcMain, nativeImage, MessageChannelMain, screen, shell, utilityProcess } from 'electron';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { userInfo } from 'node:os';
import { promisify } from 'node:util';
import type { Locale } from '@ss-link/core';
import rooms from '../../rooms.json';
import type { Product } from '../build/product';
import { cover, pictureSize } from './covers';
import { Closing } from './closing';
import { Language } from './language';
import { DISCORD_APP_ID, DISCORD_PIPES, DiscordPresence } from './discord';
import { devOptions, half, pressMs } from './dev-options';
import { DISCORD_URL } from './links';
import { crash, isFailure, toFailure, watchConsole, type Problem } from '../failure';
import { plugins, romExtensions } from '../plugins';
import { desktopLibrary } from './library-file';
import { LibrarySession } from './rom-library';
import { RomAccess } from './rom-access';
import { SaveFiles } from './save-files';
import { Reports } from './reports';
import { pickRoomsUrl } from './rooms-url';
import type { EngineConfig } from '../engine/process';
import { RESOLUTIONS } from '../engine/protocol';
import { gameName, texts, type Texts } from '../texts';
import { lockNavigation } from './secure';
import { squirrelShortcuts } from './shortcuts';
import { coresDir, option, startApp } from './startup';
import { EngineSupervisor, type ChildLike } from './supervisor';
import { Updates } from './updates';
import { Usage } from './usage';

/** Qué app es la versión publicada; null en desarrollo. Lo pone build.mjs al compilar. */
declare const __PRODUCT__: Product | null;
/** La clave de las estadísticas (ADR 0079); null salvo en la versión que publica GitHub. */
declare const __POSTHOG_KEY__: string | null;
const product = __PRODUCT__;
const release = product !== null;

/**
 * Opciones de desarrollo: `--rom=<ruta>` carga una ROM al abrir; `--screenshot=<png>` captura la ventana (y su texto, en `<png>.txt`) tras `--after=<ms>` y sale;
 * `--rooms-url=ws://127.0.0.1:8787` usa un servidor de salas local (no en la versión publicada); `--data-dir=<carpeta>` guarda
 * partidas y ajustes en otra carpeta (para una segunda instancia que nunca toque la partida real). Las de `dev-options.ts`
 * son para abrir dos copias a la vez (`tools/coop`) y para acelerar el juego en las pruebas (`--speed=5`).
 */
const arg = (name: string) => option(process.argv, name);
const dev = devOptions(process.argv, { release });
if (!release && arg('speed') !== undefined && dev.speed === null) console.error(`--speed=${arg('speed')} no es una velocidad de la app: se ignora`);
if (!release && arg('resolution') !== undefined && dev.resolution === null)
  console.error(`--resolution=${arg('resolution')} no es una resolución de la app: se ignora`);

const windowsUser = () => {
  try {
    return userInfo().username;
  } catch {
    return '';
  }
};

/** Los errores de los tres procesos (ADR 0079). */
const reports = new Reports({
  key: __POSTHOG_KEY__,
  version: app.getVersion(),
  send: fetch,
  user: windowsUser(),
  readMap: (name) => {
    const file = join(__dirname, `${name}.map`);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  },
});
watchConsole(console, (f) => reports.failure('main', f));
// El «monitor» solo mira: Electron sigue enseñando su aviso.
process.on('uncaughtExceptionMonitor', (err) => reports.failure('main', toFailure(['Error sin capturar en el proceso principal:', err])));
process.on('unhandledRejection', (err) => console.error('Rechazo sin capturar en el proceso principal:', err));
app.on('child-process-gone', (_e, { type, reason, exitCode }) => {
  if (type === 'GPU' && reason !== 'clean-exit') reports.failure('gpu', crash('GpuCrash', exitCode, reason));
});

const configPath = () => join(app.getPath('userData'), 'config.json');

interface Config {
  lastRom?: string;
  /** El idioma elegido (ADR 0075); null o nada: como el sistema. */
  language?: string | null;
  /** El último día que se envió el aviso de uso (ADR 0079). */
  usageDay?: string;
}

function readConfig(): Config {
  try {
    return JSON.parse(readFileSync(configPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(c: Config): void {
  mkdirSync(dirname(configPath()), { recursive: true });
  writeFileSync(configPath(), JSON.stringify(c, null, 2));
}

/** Configuración que necesita el proceso del motor. */
const engineConfig = (resolution: number, locale: Locale) =>
  ({
    t: 'config',
    cores: coresDir({ packaged: app.isPackaged, resources: process.resourcesPath, appPath: app.getAppPath() }),
    system: join(app.getPath('userData'), 'system'),
    saves: join(app.getPath('userData'), 'saves'),
    storageRoot: app.getPath('userData'),
    resolution,
    locale,
  }) satisfies EngineConfig & { t: 'config' };

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    ...(dev.side && half(screen.getPrimaryDisplay().workArea, dev.side)),
    title: 'ss-link',
    backgroundColor: '#15171c',
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  if (dev.muted) win.webContents.setAudioMuted(true);
  lockNavigation(win.webContents);
  win.loadFile(join(__dirname, 'index.html'));
  return win;
}

/** La ventana de la app, para traerla al frente si se intenta abrir otra vez. */
let mainWindow: BrowserWindow | null = null;

function run(): void {
  const win = (mainWindow = createWindow());

  const language = new Language({
    saved: readConfig().language,
    system: () => app.getPreferredSystemLanguages(),
    save: (choice) => writeConfig({ ...readConfig(), language: choice }),
  });
  const locale = () => language.locale;
  const t = () => texts[language.locale];
  // Síncrono: la ventana lo pide una vez, antes de pintar nada.
  ipcMain.on('language', (e) => void (e.returnValue = language.state));
  ipcMain.handle('set-language', (_, choice: unknown) => language.choose(choice));

  ipcMain.on('failure', (_, f: unknown) => isFailure(f) && reports.failure('window', f));
  win.webContents.on('render-process-gone', (_, { reason, exitCode }) => {
    if (reason !== 'clean-exit') reports.failure('window', crash('WindowCrash', exitCode, reason));
  });

  /** La que pide la ventana con cada juego: vale para el proceso que arranca con él (ADR 0070). */
  let resolution = 1;
  const supervisor = new EngineSupervisor(
    () => {
      const child = utilityProcess.fork(join(__dirname, 'engine.js'), [], { serviceName: 'ss-link-motor' });
      child.on('message', (m: { t?: string; failure?: unknown; problem?: Problem; details?: Record<string, string> }) => {
        if (m.t === 'failure' && isFailure(m.failure)) reports.failure('engine', m.failure);
        else if (m.t === 'problem' && m.problem) reports.problem(m.problem, m.details);
      });
      return child as unknown as ChildLike;
    },
    (e) => {
      reports.failure('engine', crash('EngineCrash', e.code));
      win.webContents.send('engine-crashed', e.code);
    },
    (child) => {
      const { port1, port2 } = new MessageChannelMain();
      child.postMessage(engineConfig(resolution, language.locale));
      (child as unknown as Electron.UtilityProcess).postMessage({ t: 'port' }, [port1]);
      win.webContents.postMessage('engine-port', null, [port2]);
    },
    locale,
  );

  // La ventana solo puede cargar ROMs que haya entregado la app (diálogo, última ROM, `--rom`).
  const rom = arg('rom');
  let autoload = rom;
  const library = desktopLibrary(
    app.getPath('userData'),
    async (message, choices, defaultId = 0) => {
      const cancelId = choices.length;
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        message,
        buttons: [...choices, t().cancel],
        cancelId,
        defaultId: defaultId < 0 ? cancelId : defaultId,
        noLink: true,
      });
      return response === cancelId ? -1 : response;
    },
    locale,
    plugins,
    (why, path) => reports.problem(why, { file_type: romExtensions(plugins).find((e) => `.${e}` === extname(path).toLowerCase()) ?? 'other' }, null),
  );
  const session = new LibrarySession(library, readConfig().lastRom);
  const choose = async (last?: string) => {
    const res = await dialog.showOpenDialog(win, {
      title: t().library.chooseRom,
      defaultPath: last ? dirname(last) : undefined,
      filters: [{ name: t().library.rom(plugins.systems.map((s) => s.name)), extensions: romExtensions(plugins) }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  };
  const usage = new Usage({
    key: __POSTHOG_KEY__,
    version: app.getVersion(),
    send: fetch,
    lastDay: () => readConfig().usageDay,
    remember: (usageDay) => writeConfig({ ...readConfig(), usageDay }),
  });
  /** El nombre de la partida del juego abierto. */
  let playingSave: string | null = null;
  const saveFiles = new SaveFiles({
    askWhere: async (suggested) => {
      const res = await dialog.showSaveDialog(win, {
        title: t().saveFile.export,
        defaultPath: suggested,
        filters: [{ name: t().saveFile.file, extensions: ['sav'] }],
      });
      return res.canceled || !res.filePath ? null : res.filePath;
    },
    askWhich: async () => {
      const res = await dialog.showOpenDialog(win, {
        title: t().saveFile.import,
        filters: [
          { name: t().saveFile.file, extensions: ['sav', 'dsv', 'bak'] },
          { name: t().saveFile.anyFile, extensions: ['*'] }, // la de 3DS se llama `main`, sin extensión
        ],
        properties: ['openFile'],
      });
      return res.canceled ? null : (res.filePaths[0] ?? null);
    },
    size: async (path) => (await stat(path)).size,
    read: async (path) => new Uint8Array(await readFile(path)),
    write: (path, data) => writeFile(path, data),
    playing: () => playingSave,
    backups: join(app.getPath('userData'), 'saves'),
    tooBig: () => t().saveFile.tooBig,
  });
  ipcMain.handle('store-save', (_, data: unknown) => saveFiles.store(data));
  ipcMain.handle('pick-save', () => saveFiles.pick());
  const roms = new RomAccess({
    locale,
    rememberLastRom: (lastRom) => writeConfig({ ...readConfig(), lastRom }),
    exists: existsSync,
    load: async (romPath) => {
      const cli = romPath === autoload;
      autoload = undefined;
      const { id, save, sha1, game, verified } = await session.load(resolve(romPath), cli);
      playingSave = save;
      reports.game = game ?? 'unknown';
      if (game && !verified) reports.problem('unverified_version');
      await supervisor.load(romPath, { save, sha1 });
      void usage.started(game); // sin esperar: el juego arranca igual
      return id;
    },
  });

  const { url: roomsUrl, ignoredFlag } = pickRoomsUrl(arg('rooms-url'), rooms.url, { release });
  if (ignoredFlag)
    console.warn(`--rooms-url solo acepta un servidor local (ws://localhost o ws://127.0.0.1), y solo en desarrollo; se usa ${roomsUrl ?? 'ninguno'}`);
  ipcMain.handle('app-info', () => ({ version: app.getVersion(), roomsUrl, joinRoom: dev.room, speed: dev.speed }));
  const games = plugins.engines.flatMap((e) => e.games.map(({ id, name }) => ({ id, name, system: e.systemId })));
  ipcMain.handle('cover', (_, id: string) => {
    const game = plugins.engines.flatMap((e) => e.games).find((g) => g.id === id);
    if (!game) return null;
    return cover(join(app.getPath('userData'), 'covers'), game.coverUrl, fetch, (bytes) => {
      const size = pictureSize(bytes);
      return size !== null && size.width <= 2048 && size.height <= 2048 && !nativeImage.createFromBuffer(bytes).isEmpty();
    });
  });
  ipcMain.handle('catalog', async () => ({ games, entries: await session.list() }));
  ipcMain.handle('preview-rom', async () => {
    const path = await choose(readConfig().lastRom);
    return path ? session.preview(path) : null;
  });
  ipcMain.handle('accept-rom', async (_, id?: string) => (await session.accept(id))?.id ?? null);
  ipcMain.handle('remove-rom', (_, id: string) => session.remove(id));
  ipcMain.handle('library-path', async (_, id: string) => roms.allow(await session.path(id)));
  ipcMain.handle('load-rom', (_e, romPath: unknown, wanted: unknown) => {
    resolution = dev.resolution ?? (RESOLUTIONS.includes(wanted as number) ? (wanted as number) : 1);
    return roms.load(romPath);
  });

  // Cerrar la ventana: primero el motor guarda la partida y para; después se cierra.
  const closing = new Closing((changing) => supervisor.stop(3000, changing), locale);
  ipcMain.handle('change-game', () => closing.changeGame());
  ipcMain.handle('open-discord', () => shell.openExternal(DISCORD_URL));
  win.on('close', (e) => {
    if (closing.done) return;
    e.preventDefault();
    void closing.shutdown().then(() => {
      if (!win.isDestroyed()) win.destroy();
    });
  });

  if (product) {
    const discord = new DiscordPresence({ appId: DISCORD_APP_ID, pid: process.pid, pipes: DISCORD_PIPES });
    ipcMain.on('presence', (_, shown: unknown, playing: { game: string | null } | null) => {
      const game = games.find((g) => g.id === playing?.game);
      discord.update(shown === true, playing && { name: game && gameName(game, language.locale) });
    });
    const updates = new Updates(autoUpdater, { ...product, onReady: (version) => win.webContents.send('update-ready', version) });
    ipcMain.handle('update-news', () => {
      const url = updates.newsUrl();
      if (url) void shell.openExternal(url);
    });
    ipcMain.handle('update-restart', () =>
      updates.restart({ playing: () => supervisor.running, confirm: () => confirmRestart(win, t()), shutdown: () => closing.shutdown() }),
    );
    updates.start();
  }

  if (rom) win.webContents.once('did-finish-load', () => win.webContents.send('autoload', roms.allow(rom)));

  // `--press=6700:Enter,8900:KeyX` pulsa teclas (KeyboardEvent.code) a esos milisegundos (reales, vaya como vaya el juego), para pruebas sin manos.
  for (const step of (arg('press') ?? '').split(',').filter(Boolean)) {
    const [ms, code] = step.split(':');
    const key = (type: string) => win.webContents.executeJavaScript(`window.dispatchEvent(new KeyboardEvent('${type}', { code: ${JSON.stringify(code)} }))`);
    setTimeout(() => {
      void key('keydown');
      setTimeout(() => void key('keyup'), pressMs(dev.speed));
    }, Number(ms));
  }

  const shot = arg('screenshot');
  if (shot) {
    const inWindow = (js: string): Promise<string> => win.webContents.executeJavaScript(js);
    const capture = async () => {
      writeFileSync(`${shot}.txt`, await inWindow('document.body.innerText'));
      try {
        writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
      } catch {
        // Windows no deja capturar una ventana que no está a la vista: se guardan las pantallas del juego, una bajo otra.
        const dataUrl = await inWindow(`(() => {
          const screens = [...document.querySelectorAll('#game > canvas:not(.filtered)')];
          const all = document.createElement('canvas');
          all.width = Math.max(1, ...screens.map((c) => c.width));
          all.height = screens.reduce((h, c) => h + c.height, 0) || 1;
          screens.reduce((y, c) => (all.getContext('2d').drawImage(c, 0, y), y + c.height), 0);
          return all.toDataURL('image/png');
        })()`);
        writeFileSync(shot, Buffer.from(dataUrl.split(',')[1], 'base64'));
      }
    };
    setTimeout(
      () => {
        capture()
          .catch((err) => console.error('No se pudo capturar la ventana:', err))
          .finally(() => win.close());
      },
      Number(arg('after') ?? 10000),
    );
  }
}

async function confirmRestart(win: BrowserWindow, t: Texts): Promise<boolean> {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    title: 'ss-link',
    message: t.update.question,
    detail: t.update.detail,
    buttons: [t.restartNow, t.cancel],
    defaultId: 1, // Enter es Start: no debe reiniciar sin querer
    cancelId: 1,
    noLink: true,
  });
  return response === 0;
}

app.on('window-all-closed', () => app.quit());

// Squirrel da este identificador a los accesos directos: con el mismo, la ventana se agrupa con su icono en la barra de tareas.
if (product) app.setAppUserModelId(`com.squirrel.${product.id}.${product.name}`);

const runFile = promisify(execFile);
void startApp({
  argv: process.argv,
  shortcuts: squirrelShortcuts({
    exe: process.execPath,
    hasDesktopIcon: () => existsSync(join(app.getPath('desktop'), `${app.getName()}.lnk`)),
    run: async (file, args) => void (await runFile(file, args)),
  }),
  setDataDir: (dir) => app.setPath('userData', resolve(dir)),
  lock: () => app.requestSingleInstanceLock(),
  onSecondInstance: (cb) => void app.on('second-instance', cb),
  quit: () => app.quit(),
  open: () => void app.whenReady().then(run),
  focus: () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  },
});
