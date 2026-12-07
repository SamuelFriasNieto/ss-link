import { join } from 'node:path';

/** Carpeta data/ del proyecto. Funciona igual desde src/game (tests) y desde dist/game (app). */
export const DATA_DIR = join(__dirname, '..', '..', 'data');
