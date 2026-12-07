import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const DLL = join(ROOT, 'cores', 'melondsds_libretro.dll');
const ELECTRON: string = require('electron') as unknown as string; // en Node, el paquete exporta la ruta del ejecutable

// Electron prohíbe las vistas directas sobre memoria nativa (koffi.view); en Node sí funcionan.
// Este test ejecuta el anfitrión con el runtime de Electron para cazar ese tipo de fallo.
test.skipIf(!existsSync(DLL))('el anfitrión funciona dentro de Electron', () => {
  const script = `
    require('ts-node/register/transpile-only');
    const { LibretroCore } = require(${JSON.stringify(join(ROOT, 'src', 'core', 'libretro.ts'))});
    const c = new LibretroCore(${JSON.stringify(DLL)}, { system: '.', save: '.' }, { video() {}, audio() {}, input() { return 0; } });
    process.stdout.write(c.systemInfo().name);
    c.unload();
  `;
  const out = execFileSync(ELECTRON, ['-e', script], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  expect(out).toMatch(/melonDS/i);
}, 40000);
