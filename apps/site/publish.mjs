// Publica la web en Vercel: `pnpm --filter @ss-link/site run deploy`. Pide haber entrado antes con `pnpm dlx vercel@69 login`.
// Construye la página aparte, en una carpeta temporal fuera del repositorio: así Vercel no guarda datos de git ni deja los suyos aquí.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build.mjs';

/** El proyecto de Vercel, que da la dirección: https://ss-link-app.vercel.app. Si cambia, cambia también en los dos index.html y en fetch-media.mjs. */
export const PROJECT = 'ss-link-app';

/** El plan gratuito tiene un tope al mes, y al pasarlo la web puede quedar en pausa (ADR 0069). */
export const MAX_BYTES = 5_000_000;

const weigh = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .reduce((n, f) => n + statSync(join(f.parentPath, f.name)).size, 0);

function vercel(dir, project) {
  const args = ['dlx', 'vercel@69', 'deploy', '.', '--prod', '--yes', '--project', project, '--create-if-missing'];
  // con shell porque en Windows pnpm es un .cmd; ningún argumento lleva espacios
  const { status } = spawnSync(['pnpm', ...args].join(' '), { cwd: dir, stdio: 'inherit', shell: true });
  if (status !== 0) throw new Error('Vercel no la ha publicado. Si no has entrado en tu cuenta: pnpm dlx vercel@69 login');
}

export async function publish({ mediaDir, upload = vercel } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ss-link-site-'));
  try {
    // sin el mapa del código, que lleva las carpetas del equipo de quien publica
    const { missing } = await buildSite({ outDir: dir, mediaDir, sourcemap: false });
    if (missing.length) throw new Error(`No se publica: en media/ falta ${missing.join(', ')}.`);
    const bytes = weigh(dir);
    if (bytes > MAX_BYTES) throw new Error(`No se publica: pesa ${(bytes / 1e6).toFixed(1)} MB, y el tope son 5 MB.`);
    await upload(dir, PROJECT);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await publish();
    console.log(`Publicada en https://${PROJECT}.vercel.app/`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
