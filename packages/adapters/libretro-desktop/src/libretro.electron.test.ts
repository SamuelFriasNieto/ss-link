import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..', '..');
const DLL = join(ROOT, 'cores', 'melondsds_libretro.dll');
const ELECTRON: string = require('electron') as unknown as string; // en Node, el paquete exporta la ruta del ejecutable

// Electron prohíbe las vistas directas sobre memoria nativa (koffi.view); en Node sí funcionan.
// Este test ejecuta el anfitrión con el runtime de Electron para cazar ese tipo de fallo.
test.skipIf(!existsSync(DLL))('el anfitrión funciona dentro de Electron', () => {
  const TMP = mkdtempSync(join(tmpdir(), 'sslink-')); // el núcleo crea aquí su carpeta "melonDS DS"
  try {
    runInElectron(TMP);
  } finally {
    rmSync(TMP, { recursive: true, force: true });
  }
}, 40000);

function runInElectron(TMP: string) {
  const script = `
    require('ts-node/register/transpile-only');
    const koffi = require('koffi');
    const { LibretroCore, readNative, writeNative } = require(${JSON.stringify(join(__dirname, 'libretro.ts'))});
    const c = new LibretroCore(${JSON.stringify(DLL)}, { system: ${JSON.stringify(TMP)}, save: ${JSON.stringify(TMP)} }, { video() {}, audio() {}, input() { return 0; } });
    process.stdout.write(c.systemInfo().name);
    c.unload();
    // Copias de memoria nativa ↔ JS, pequeña y del tamaño de una ROM de HGSS (128 MiB).
    for (const size of [16, 128 << 20]) {
      const bytes = new Uint8Array(size);
      bytes[0] = 7; bytes[size - 1] = 9;
      const mem = koffi.alloc('uint8_t', size);
      writeNative(mem, bytes);
      const back = readNative(mem, size);
      koffi.free(mem);
      process.stdout.write(' copy' + size + '=' + back[0] + ',' + back[size - 1]);
    }
  `;
  const out = execFileSync(ELECTRON, ['-e', script], {
    // ts-node ignora el tsconfig del paquete (pensado para el empaquetador) y compila a CommonJS.
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', TS_NODE_SKIP_PROJECT: 'true', TS_NODE_COMPILER_OPTIONS: JSON.stringify({ module: 'commonjs', moduleResolution: 'node', esModuleInterop: true }) },
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  expect(out).toMatch(/melonDS/i);
  expect(out).toContain('copy16=7,9');
  expect(out).toContain(`copy${128 << 20}=7,9`);
}
