import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { lockNavigation } from './secure';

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

ipcMain.handle('paths', () => ({ userData: app.getPath('userData'), appRoot: app.getAppPath() }));

ipcMain.handle('last-rom', () => {
  const last = readConfig().lastRom;
  return last && existsSync(last) ? last : null;
});

ipcMain.handle('pick-rom', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender)!;
  const last = readConfig().lastRom;
  const res = await dialog.showOpenDialog(win, {
    title: 'Elige tu ROM de Pokémon SoulSilver',
    defaultPath: last ? dirname(last) : undefined,
    filters: [{ name: 'ROM de Nintendo DS', extensions: ['nds'] }],
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  writeConfig({ ...readConfig(), lastRom: res.filePaths[0] });
  return res.filePaths[0];
});

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    title: 'ss-link',
    backgroundColor: '#15171c',
    // La interfaz es local y de confianza: necesita Node para cargar el núcleo nativo (igual que LinkCable).
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false },
  });
  win.removeMenu();
  lockNavigation(win.webContents);
  win.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
