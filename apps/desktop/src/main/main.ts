// Proceso principal: ventana aislada (sin Node), un proceso de motor por ROM y el canal entre ambos (ADR 0005).
import { app, BrowserWindow, dialog, ipcMain, MessageChannelMain, utilityProcess } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { lockNavigation } from './secure';
import { EngineSupervisor, type ChildLike } from './supervisor';

/** Opciones de desarrollo: `--rom=<ruta>` carga una ROM al abrir; `--screenshot=<png>` captura la ventana tras `--after=<ms>` y sale. */
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

const configPath = () => join(app.getPath('userData'), 'config.json');

function readConfig(): { lastRom?: string } {
  try {
    return JSON.parse(readFileSync(configPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(c: { lastRom?: string }): void {
  mkdirSync(dirname(configPath()), { recursive: true });
  writeFileSync(configPath(), JSON.stringify(c, null, 2));
}

/** Configuración que necesita el proceso del motor. */
const engineConfig = () => ({
  t: 'config',
  dll: join(app.getAppPath(), '..', '..', 'cores', 'melondsds_libretro.dll'), // cores/ está en la raíz del repositorio
  system: join(app.getPath('userData'), 'system'),
  saves: join(app.getPath('userData'), 'saves'),
  storageRoot: app.getPath('userData'),
});

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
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
  lockNavigation(win.webContents);
  win.loadFile(join(__dirname, 'index.html'));
  return win;
}

app.whenReady().then(() => {
  const win = createWindow();

  const supervisor = new EngineSupervisor(
    () => utilityProcess.fork(join(__dirname, 'engine.js'), [], { serviceName: 'ss-link-motor' }) as unknown as ChildLike,
    (e) => win.webContents.send('engine-crashed', e.code),
    (child) => {
      const { port1, port2 } = new MessageChannelMain();
      child.postMessage(engineConfig());
      (child as unknown as Electron.UtilityProcess).postMessage({ t: 'port' }, [port1]);
      win.webContents.postMessage('engine-port', null, [port2]);
    },
  );

  ipcMain.handle('last-rom', () => {
    const last = readConfig().lastRom;
    return last && existsSync(last) ? last : null;
  });

  ipcMain.handle('pick-rom', async () => {
    const last = readConfig().lastRom;
    const res = await dialog.showOpenDialog(win, {
      title: 'Elige tu ROM',
      defaultPath: last ? dirname(last) : undefined,
      filters: [{ name: 'ROM de Nintendo DS', extensions: ['nds'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    writeConfig({ ...readConfig(), lastRom: res.filePaths[0] });
    return res.filePaths[0];
  });

  ipcMain.handle('load-rom', async (_e, romPath: string) => {
    if (typeof romPath !== 'string' || !existsSync(romPath)) throw new Error('La ROM no existe');
    await supervisor.load(romPath); // si había otra ROM, su motor guarda la partida antes
  });

  // Cerrar la ventana: primero el motor guarda la partida y para; después se cierra.
  let closing = false;
  win.on('close', (e) => {
    if (closing) return;
    e.preventDefault();
    closing = true;
    supervisor.stop(3000).finally(() => win.destroy());
  });

  const rom = arg('rom');
  if (rom) win.webContents.once('did-finish-load', () => win.webContents.send('autoload', rom));

  // `--press=6700:Enter,8900:KeyX` pulsa teclas (KeyboardEvent.code) a esos milisegundos, para pruebas sin manos.
  for (const step of (arg('press') ?? '').split(',').filter(Boolean)) {
    const [ms, code] = step.split(':');
    const key = (type: string) => win.webContents.executeJavaScript(`window.dispatchEvent(new KeyboardEvent('${type}', { code: ${JSON.stringify(code)} }))`);
    setTimeout(() => {
      void key('keydown');
      setTimeout(() => void key('keyup'), 120);
    }, Number(ms));
  }

  const shot = arg('screenshot');
  if (shot) {
    setTimeout(async () => {
      try {
        writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
      } catch {
        // Windows no deja capturar una ventana que no está a la vista: se guarda el canvas del juego y el texto.
        const dataUrl: string = await win.webContents.executeJavaScript("document.getElementById('screen').toDataURL('image/png')");
        writeFileSync(shot, Buffer.from(dataUrl.split(',')[1], 'base64'));
        writeFileSync(`${shot}.txt`, await win.webContents.executeJavaScript('document.body.innerText'));
      } finally {
        win.close();
      }
    }, Number(arg('after') ?? 10000));
  }
});

app.on('window-all-closed', () => app.quit());
