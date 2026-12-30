// Deja en cores/ (raíz del repositorio) la versión fijada de cada núcleo: el de DS, el de 3DS y el de GBA. No se versionan: son de terceros.
// En macOS no se bajan: se compilan aquí (ADR 0081).
import { fileURLToPath } from 'node:url';
import { ensureMacosCore, MACOS_CORES } from '../tools/core/macos/cores.mjs';
import { CORES, ensureCore } from '../tools/core/pinned-core.mjs';

const dir = fileURLToPath(new URL('../cores', import.meta.url));
const [cores, ensure] = process.platform === 'darwin' ? [MACOS_CORES, ensureMacosCore] : [CORES, ensureCore];
for (const core of cores) {
  const done = await ensure({ dir, core });
  console.log(done === 'present' ? `${core.name} ${core.version} ya está en ${dir}.` : `Listo: ${core.name} ${core.version} en ${dir}.`);
}
