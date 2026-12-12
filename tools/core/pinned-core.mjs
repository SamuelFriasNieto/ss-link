// El núcleo del emulador, en una versión fija (ADR 0016): desarrolladores, integración continua y amigos usan el mismo.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PACKAGE = 'melondsds_libretro-win32-x86_64-Release';

/**
 * La versión fijada. Para cambiarla: la versión nueva de https://github.com/JesseTG/melonds-ds/releases, las huellas de
 * su zip y de sus archivos, y probarla con una copia de una partida real.
 */
export const CORE = {
  version: '1.4.0',
  url: `https://github.com/JesseTG/melonds-ds/releases/download/v1.4.0/${PACKAGE}.zip`,
  zipSha256: 'f03af0318fee91a83880f438b369a1368fea6b5c1524a09dde849ca8fa68603f',
  files: {
    'melondsds_libretro.dll': {
      from: `${PACKAGE}/cores/melondsds_libretro.dll`,
      sha256: 'c7e6b58c667075a2a9868f2c3ba7a98e24200410a6da3051a7c555f1f0eef8ef',
    },
    'melondsds-LICENSE.txt': {
      from: `${PACKAGE}/cores/melondsds-LICENSE.txt`,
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
