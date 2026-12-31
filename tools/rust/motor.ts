import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const name = process.platform === 'win32' ? 'motor.exe' : 'motor';
const target = process.env.CARGO_TARGET_DIR ?? join(__dirname, '../../apps/desktop/prototype-tauri/src-tauri/target');
/** El motor de Rust sin ventana, donde lo deja cargo. SS_MOTOR dice otro. */
export const MOTOR = process.env.SS_MOTOR ?? join(target, 'release', name);

const BUILD = 'Compílalo con `pnpm --filter @ss-link/desktop motor` (docs/herramientas.md, «El motor de Rust»)';

/** Por qué no se puede probar con el motor compilado, o null: falta, o su código en Rust ha cambiado después. */
export function whyNoMotor(motor = MOTOR): string | null {
  if (!existsSync(motor)) return `Falta el motor de Rust (${motor}). ${BUILD}`;
  // Al lado deja cargo de qué archivos sale. El TypeScript que lleva dentro no cuenta: aquí corre el de la herramienta.
  const list = motor.replace(/(\.exe)?$/, '.d');
  if (!existsSync(list)) return null;
  const sources = readFileSync(list, 'utf8')
    .split('\n')[0]
    .split(/(?<!\\) /)
    .slice(1);
  const built = statSync(motor).mtimeMs;
  const newer = sources.map((f) => f.replaceAll('\\ ', ' ').trim()).find((f) => f.endsWith('.rs') && existsSync(f) && statSync(f).mtimeMs > built);
  return newer ? `El motor de Rust es anterior a su código (${basename(newer)} ha cambiado). ${BUILD}` : null;
}
