// Los núcleos de los emuladores, cada uno en una versión fija (ADR 0016): desarrolladores, integración continua y amigos usan los mismos.
// En macOS no se bajan: cada Mac compila los suyos con lo de macos/ (ADR 0081). Al cambiar una versión, mira también su LEEME.md: la
// integración continua no prueba macOS.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RELEASES = 'https://github.com/SamuelFriasNieto/ss-link/releases';
const DS_TAG = 'core-1.4.0-sslink.1';
const N3DS_TAG = 'core-azahar-2127.1.1-sslink.3';
const GBA_TAG = 'core-mgba-0.11-0756cfb-sslink.2';
const GPL = 'GNU GPL, versión 3 o posterior';

/**
 * El de DS: el núcleo propio (ADR 0032), que publica `.github/workflows/core.yml` desde `tools/core/melonds`.
 * Para cambiarla: la release nueva, las huellas de su zip y de sus archivos, y probarla con una copia de una partida real.
 * `license` y `source` van tal cual en el aviso de licencias del instalador: cuál es, si lleva cambios y dónde está su código.
 */
export const CORE = {
  name: 'melonDS DS',
  tag: DS_TAG,
  version: '1.4.0-sslink.1',
  license: GPL,
  url: `${RELEASES}/download/${DS_TAG}/melondsds_libretro-sslink-win64.zip`,
  zipSha256: '709e47a59505cb05d4a1bd1a1d9270c753bf7e86b9c55d243b8a7f02c8da9501',
  source:
    'Con cambios de ss-link (no dibuja el 2D de los fotogramas que no se ven, ADR 0032). Código y cambios: ' +
    `${RELEASES}/tag/${DS_TAG} (FUENTES.txt, dentro del zip), sobre ` +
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

/** El de 3DS (ADR 0073), que publica `core-azahar.yml` desde `tools/core/azahar`. */
export const CORE_3DS = {
  name: 'Azahar',
  tag: N3DS_TAG,
  version: '2127.1.1-sslink.3',
  license: GPL,
  url: `${RELEASES}/download/${N3DS_TAG}/azahar_libretro-sslink-win64.zip`,
  zipSha256: 'e4ade474c6d83ce2f44a18d6a2c3bd6e56ed8c7710054dd3a6ddc0b03174d065',
  source:
    'Con cambios de ss-link (Vulkan dentro del núcleo, lectura de la memoria y la hora, ADR 0073). Código y cambios: ' +
    `${RELEASES}/tag/${N3DS_TAG} (FUENTES.txt, dentro del zip), sobre https://github.com/azahar-emu/azahar/tree/2127.1.1`,
  files: {
    'azahar_libretro.dll': { from: 'azahar_libretro.dll', sha256: '151ce102313161621f6fea6429881931a2a0843bbea25d180f98e859444e1305' },
    'azahar-LICENSE.txt': { from: 'azahar-LICENSE.txt', sha256: '52b66866c785f554207a4685d3d6f5f067938050f61c4cdc0a05b4bf20c6e037' },
  },
};

/** El de GBA (ADR 0080), que publica `core-mgba.yml` desde `tools/core/mgba`. */
export const CORE_GBA = {
  name: 'mGBA',
  tag: GBA_TAG,
  version: '0.11-0756cfb-sslink.2',
  license: 'Mozilla Public License 2.0',
  url: `${RELEASES}/download/${GBA_TAG}/mgba_libretro-sslink-win64.zip`,
  zipSha256: '970cfd097d5098a8ce7be561c41bcf01253d073f087d718c89817662683b8c6c',
  source:
    'Con cambios de ss-link (el sonido del chip va más despacio si el juego lo pide, ADR 0080). Código y cambios: ' +
    `${RELEASES}/tag/${GBA_TAG} (FUENTES.txt, dentro del zip), sobre ` +
    'https://github.com/libretro/mgba/tree/0756cfb071bf1031b60777cfa02efa360a015c32',
  files: {
    'mgba_libretro.dll': { from: 'mgba_libretro.dll', sha256: 'd8fc0e2a31848ec89492f791f9eb077c3045e0a044b30e8f2843a06c392726ca' },
    'mgba-LICENSE.txt': { from: 'mgba-LICENSE.txt', sha256: 'f7b6f65be605bdfcca7fb3e6dcf6237d9d70d711a37a092be7a352d839e12221' },
  },
};

/** Todos: los que baja `pnpm fetch-core` y lleva el instalador. */
export const CORES = [CORE, CORE_3DS, CORE_GBA];

/** El tar de Windows abre zips; el de Git Bash, que puede ir antes en el PATH, no. */
export const TAR = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export const matches = (path, hash) => existsSync(path) && sha256(readFileSync(path)) === hash;

/** ¿Están en `dir` exactamente los archivos de esta versión? */
export const hasCore = (dir, core = CORE) => Object.entries(core.files).every(([name, f]) => matches(join(dir, name), f.sha256));

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Descarga fallida de ${url}: HTTP ${res.status}`);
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
