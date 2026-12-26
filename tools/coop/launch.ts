// Compilar, abrir y cerrar la app de este repositorio, para las herramientas que la usan (coop y app).
import { execFile, spawnSync, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

export const root = resolve(__dirname, '..', '..');
export const desktop = join(root, 'apps', 'desktop');

export function buildApp(): void {
  console.log('Compilando la app…');
  const built = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'build.mjs'], { cwd: desktop, stdio: 'inherit' });
  if (built.status !== 0) throw new Error('La app no compila');
}

/** En Node, el paquete `electron` es la ruta de su ejecutable. */
export const electronPath = () => createRequire(join(desktop, 'package.json'))('electron') as unknown as string;

/** Pide cerrar la ventana, como si se pulsara la X: así el motor guarda la partida antes de salir. */
export function askToClose(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') execFile('taskkill', ['/PID', String(child.pid)], () => {}); // sin /F: solo lo pide
  else child.kill('SIGTERM');
}
