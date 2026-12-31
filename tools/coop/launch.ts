// Compilar, abrir y cerrar la app de este repositorio (la de Tauri, con el motor en Rust), para coop y app.
import { spawn, spawnSync, type ChildProcess, type StdioOptions } from 'node:child_process';
import { join, resolve } from 'node:path';

export const root = resolve(__dirname, '..', '..');
const rust = join(root, 'apps', 'desktop', 'prototype-tauri', 'src-tauri');
const exe = join(process.env.CARGO_TARGET_DIR ?? join(rust, 'target'), 'release', `ss-link-prototype${process.platform === 'win32' ? '.exe' : ''}`);

export function buildApp(): void {
  console.log('Compilando la app…');
  const run = (command: string, args: string[], cwd: string, env = {}) => spawnSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  const page = run(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'build.mjs'], join(rust, '..'));
  if (page.status !== 0) throw new Error('La app no compila');
  const built = run('cargo', ['build', '--release', '--bin', 'ss-link-prototype'], rust, {
    TAURI_CONFIG: '{"bundle":{"externalBin":[]}}', // el motor de Bun, que aquí no se usa
    // Para probar basta: corre igual y se compila antes.
    CARGO_PROFILE_RELEASE_LTO: 'false',
    CARGO_PROFILE_RELEASE_CODEGEN_UNITS: '16',
  });
  if (built.error) throw new Error('No se encuentra cargo: hace falta Rust (docs/herramientas.md, «El motor de Rust»)', { cause: built.error });
  if (built.status !== 0) throw new Error('La app no compila (docs/herramientas.md, «El motor de Rust»)');
}

/** Se cierra sola, guardando, si quien la abre acaba sin despedirse. */
export const openWindow = (args: readonly string[], output: 'inherit' | 'pipe'): ChildProcess =>
  spawn(exe, ['--close-with-stdin', ...args], {
    stdio: ['pipe', output, output] satisfies StdioOptions,
    detached: true, // si no, Windows la mata con quien la abre, sin dejarle guardar
    env: { ...process.env, SS_RESOURCES: root },
  });

/** Pide cerrar la app, que guarda la partida antes de salir. */
export const askToClose = (child: ChildProcess): void => void child.stdin?.end();
