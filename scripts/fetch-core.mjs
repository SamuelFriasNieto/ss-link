// Deja en cores/ (raíz del repositorio) la versión fijada de melonDS DS. No se versiona: es GPLv3 de terceros.
import { fileURLToPath } from 'node:url';
import { CORE, ensureCore } from '../tools/core/pinned-core.mjs';

const dir = fileURLToPath(new URL('../cores', import.meta.url));
const done = await ensureCore({ dir });
console.log(done === 'present' ? `melonDS DS ${CORE.version} ya está en ${dir}.` : `Listo: melonDS DS ${CORE.version} en ${dir}.`);
