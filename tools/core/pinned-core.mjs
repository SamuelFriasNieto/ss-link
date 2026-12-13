// El núcleo del emulador, en una versión fija (ADR 0016): desarrolladores, integración continua y amigos usan el mismo.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TAG = 'core-1.4.0-sslink.1';
const RELEASE = `https://github.com/SamuelFriasNieto/ss-link/releases/download/${TAG}`;

/**
 * La versión fijada: el núcleo propio (ADR 0032), que publica `.github/workflows/core.yml` desde `tools/core/melonds`.
 * Para cambiarla: la release nueva, las huellas de su zip y de sus archivos, y probarla con una copia de una partida real.
 * `source` va tal cual en el aviso de licencias del instalador: si lleva cambios y dónde está su código.
 */
export const CORE = {
  version: '1.4.0-sslink.1',
  url: `${RELEASE}/melondsds_libretro-sslink-win64.zip`,
  zipSha256: '709e47a59505cb05d4a1bd1a1d9270c753bf7e86b9c55d243b8a7f02c8da9501',
  source:
    'Con cambios de ss-link (no dibuja el 2D de los fotogramas que no se ven, ADR 0032). Código y cambios: ' +
    `https://github.com/SamuelFriasNieto/ss-link/releases/tag/${TAG} (FUENTES.txt, dentro del zip), sobre ` +
    'https://github.com/JesseTG/melonds-ds/tree/v1.4.0',
  files: {
    'melondsds_libretro.dll': {
      from: 'melondsds_libretro.dll',
      sha256: 'e45022a4d396a02304d481f1e8c6fe1aa19249ae5f118b780d5a41328df28dcc',
    },
    'melondsds-LICENSE.txt': {
      from: 'melondsds-LICENSE.txt',
      sha256: '03567229d97e95c45251ab1b0603e9e9489a042a9bf87f07f582e12ea454221c',
    },
  },
};

/** El tar de Windows abre zips; el de Git Bash, que puede ir antes en el PATH, no. */
export const TAR = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const matches = (path, hash) => existsSync(path) && sha256(readFileSync(path)) === hash;

/** ¿Están en `dir` exactamente los archivos de esta versión? */
export const hasCore = (dir, core = CORE) => Object.entries(core.files).every(([name, f]) => matches(join(dir, name), f.sha256));

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Descarga fallida: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Deja en `dir` la versión fijada del núcleo. Todo se comprueba en una carpeta aparte antes de sustituir nada: si algo
 * no cuadra, lo que hubiera sigue como estaba.
 * @returns {Promise<'present' | 'installed'>}
 */
export async function ensureCore({ dir, core = CORE, download = fetchBytes }) {
  if (hasCore(dir, core)) return 'present';
  const zip = await download(core.url);
  if (sha256(zip) !== core.zipSha256) throw new Error(`La huella de ${core.url} no es la esperada: no se instala.`);
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(dir, '.tmp-'));
  try {
    writeFileSync(join(tmp, 'core.zip'), zip);
    execFileSync(TAR, ['-xf', 'core.zip'], { cwd: tmp, stdio: 'inherit' });
    for (const [name, f] of Object.entries(core.files)) {
      if (!matches(join(tmp, f.from), f.sha256)) throw new Error(`El zip no contiene el ${name} esperado.`);
    }
    for (const [name, f] of Object.entries(core.files)) renameSync(join(tmp, f.from), join(dir, name));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return 'installed';
}
