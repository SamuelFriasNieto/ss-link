// Lanza Turborepo sobre todos los paquetes (ADR 0004): `node tools/harness/turbo.mjs <tarea> [opciones de turbo]`.
// Existe por lo que no cabe en `turbo.json`: apagar la telemetría y los colores, y que lo aprobado con una versión de Node no
// valga para otra.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const turboEnv = (env, terminal) => ({
  ...env,
  // Turborepo fuerza los colores en lo que lanza, también cuando la salida la lee otro programa (`pnpm ready`, la puerta)
  ...(terminal || env.FORCE_COLOR ? {} : { NO_COLOR: '1' }),
  TURBO_TELEMETRY_DISABLED: '1',
  SSLINK_RUNTIME: `${process.version} ${process.platform} ${process.arch}`,
});

/**
 * ¿Lo instalado no es lo que dice el lockfile? La caché calcula la huella con el lockfile, así que guardaría como bueno algo
 * probado con las dependencias viejas. pnpm deja en `node_modules` una copia del que instaló.
 */
export function outdatedInstall(read) {
  const text = (path) => read(path)?.replace(/\r\n/g, '\n');
  return text('pnpm-lock.yaml') !== text('node_modules/.pnpm/lock.yaml');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cwd = fileURLToPath(new URL('../..', import.meta.url));
  const read = (path) => {
    try {
      return readFileSync(join(cwd, path), 'utf8');
    } catch {
      return undefined;
    }
  };
  if (outdatedInstall(read)) {
    console.error('Error: lo instalado no es lo que dice pnpm-lock.yaml. Haz `pnpm install` y repite.');
    process.exit(1);
  }
  const turbo = createRequire(new URL('../../package.json', import.meta.url)).resolve('turbo');
  const { status, error } = spawnSync(process.execPath, [turbo, 'run', ...process.argv.slice(2)], {
    cwd,
    env: turboEnv(process.env, process.stdout.isTTY),
    stdio: 'inherit',
  });
  if (error) console.error(error.message);
  process.exit(status ?? 1);
}
