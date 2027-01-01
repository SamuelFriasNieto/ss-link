// Dónde corre una herramienta que abre un juego: dentro del motor de Rust, como la app (ADR 0083).
import { join } from 'node:path';

/** `fork(LAUNCHER, [herramienta, …])` es como `fork(herramienta, […])`, pero dentro del motor. */
export const LAUNCHER = join(__dirname, 'launch.ts');
