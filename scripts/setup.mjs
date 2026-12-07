// Descarga el núcleo melonDS DS (libretro) a cores/. No se versiona: es GPLv3 de terceros.
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const URL = 'https://buildbot.libretro.com/nightly/windows/x86_64/latest/melondsds_libretro.dll.zip';
const dir = 'cores';
const dll = join(dir, 'melondsds_libretro.dll');

if (existsSync(dll)) {
  console.log(`Ya existe ${dll}, no se descarga nada.`);
} else {
  mkdirSync(dir, { recursive: true });
  console.log(`Descargando ${URL} ...`);
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`Descarga fallida: HTTP ${res.status}`);
  const zip = join(dir, 'core.zip');
  writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-xf', 'core.zip'], { cwd: dir, stdio: 'inherit' });
  rmSync(zip);
  if (!existsSync(dll)) throw new Error(`El zip no contenía ${dll}`);
  console.log(`Listo: ${dll}`);
}
