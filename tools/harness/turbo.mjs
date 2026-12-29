// Lanza Turborepo sobre todos los paquetes (ADR 0004): `node tools/harness/turbo.mjs <tarea> [opciones de turbo]`.
// Existe porque dos cosas no caben en `turbo.json`: apagar la telemetría, y que lo aprobado con una versión de Node no
// valga para otra.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const turboEnv = (env) => ({ ...env, TURBO_TELEMETRY_DISABLED: '1', SSLINK_RUNTIME: `${process.version} ${process.platform} ${process.arch}` });

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cwd = fileURLToPath(new URL('../..', import.meta.url));
  const turbo = createRequire(new URL('../../package.json', import.meta.url)).resolve('turbo');
  const { status, error } = spawnSync(process.execPath, [turbo, 'run', ...process.argv.slice(2)], { cwd, env: turboEnv(process.env), stdio: 'inherit' });
  if (error) console.error(error.message);
  process.exit(status ?? 1);
}
