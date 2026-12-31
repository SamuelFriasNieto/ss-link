import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';

const ROOT = join(__dirname, '..', '..', '..', '..');
const DLL = join(ROOT, 'cores', MELONDS.file);
const ELECTRON: string = require('electron') as unknown as string; // en Node, el paquete exporta la ruta del ejecutable

// Electron prohíbe las vistas directas sobre memoria nativa (koffi.view); en Node sí funcionan.
// Este test ejecuta el anfitrión con el runtime de Electron para cazar ese tipo de fallo.
test.skipIf(!existsSync(DLL))(
  'el anfitrión funciona dentro de Electron',
  () => {
    const out = runInElectron(
      (TMP) => `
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
  `,
    );
    expect(out).toMatch(/melonDS/i);
    expect(out).toContain('copy16=7,9');
    expect(out).toContain(`copy${128 << 20}=7,9`);
  },
  40000,
);

// El truco de la hora (ADR 0026) escribe en la biblioteca de C del núcleo: la hora de Electron no puede cambiar con ella.
test.skipIf(!existsSync(DLL))(
  'la hora fija de la consola funciona dentro de Electron, y la de la app no cambia',
  () => {
    const out = runInElectron(
      (TMP) => `
    const { LibretroEmulator } = require(${JSON.stringify(join(__dirname, 'emulator.ts'))});
    const { consoleClock, idleRom } = require(${JSON.stringify(join(__dirname, 'test-rom.ts'))});
    const emu = new LibretroEmulator(${JSON.stringify(DLL)}, { system: ${JSON.stringify(TMP)}, save: ${JSON.stringify(TMP)} }, [{ name: 'main', base: 0x02000000, size: 0x400000 }]);
    emu.load(idleRom(), 'quieta.nds');
    const zone = () => [new Date().getTimezoneOffset(), new Date(0).getHours(), process.env.TZ].join();
    const before = zone();
    for (const hour of [8, 22]) {
      emu.setClockHour(hour);
      emu.runFrame();
      process.stdout.write(' consola=' + consoleClock(emu.saveState()).hour);
    }
    process.stdout.write(' app=' + (zone() === before));
    emu.unload();
  `,
    );
    expect(out).toContain('consola=8');
    expect(out).toContain('consola=22');
    expect(out).toContain('app=true');
  },
  40000,
);

// Con `TZ` definida, la biblioteca de C no vuelve a calcular la zona si se le pide: hay que devolverle la que tenía.
test.skipIf(!existsSync(DLL))(
  'con la variable TZ definida, al seguir otra vez al PC la consola recupera su hora',
  () => {
    const out = runInElectron(
      (TMP) => `
    const { LibretroEmulator } = require(${JSON.stringify(join(__dirname, 'emulator.ts'))});
    const { consoleClock, idleRom } = require(${JSON.stringify(join(__dirname, 'test-rom.ts'))});
    const emu = new LibretroEmulator(${JSON.stringify(DLL)}, { system: ${JSON.stringify(TMP)}, save: ${JSON.stringify(TMP)} }, [{ name: 'main', base: 0x02000000, size: 0x400000 }]);
    emu.load(idleRom(), 'quieta.nds');
    const hour = (h) => { emu.setClockHour(h); emu.runFrame(); return consoleClock(emu.saveState()).hour; };
    const other = (new Date().getUTCHours() + 12) % 24;
    const before = new Date().getUTCHours();
    process.stdout.write(' fija=' + (hour(other) === other));
    const back = hour(null);
    process.stdout.write(' vuelve=' + [before, new Date().getUTCHours()].includes(back));
    emu.unload();
  `,
      { TZ: 'UTC0' },
    );
    expect(out).toContain('fija=true');
    expect(out).toContain('vuelve=true');
  },
  40000,
);

// En macOS un hilo puede escribir código o ejecutarlo, no las dos cosas, y V8 y melonDS lo cambian en el mismo hilo (ADR
// 0081). Si el núcleo se va sin devolverlo, la siguiente función que V8 tenga compilada tumba el proceso.
test.skipIf(process.platform !== 'darwin' || !existsSync(DLL))(
  'después de cada llamada al núcleo, lo que V8 ha compilado se sigue pudiendo ejecutar',
  () => {
    const out = runInElectron(
      (TMP) => `
    const { LibretroEmulator } = require(${JSON.stringify(join(__dirname, 'emulator.ts'))});
    const { idleRom } = require(${JSON.stringify(join(__dirname, 'test-rom.ts'))});
    let sum = 0;
    const compiled = () => { for (let i = 0; i < 20000; i++) sum = (sum * 31 + i) | 0; };
    for (let i = 0; i < 500; i++) compiled();
    const then = (step, value) => { compiled(); process.stdout.write(' ' + step); return value; };
    const emu = then('crear', new LibretroEmulator(${JSON.stringify(DLL)}, { system: ${JSON.stringify(TMP)}, save: ${JSON.stringify(TMP)} }, [{ name: 'main', base: 0x02000000, size: 0x400000 }]));
    then('cargar', emu.load(idleRom(), 'quieta.nds'));
    for (let i = 0; i < 60; i++) { emu.runFrame(); compiled(); }
    const state = then('guardar', emu.saveState());
    then('volver', emu.loadState(state));
    then('fotograma', emu.runFrame());
    then('descargar', emu.unload());
  `,
    );
    expect(out).toContain('crear cargar guardar volver fotograma descargar');
  },
  40000,
);

// Con OpenGL (ADR 0070) el núcleo y la app se llaman el uno al otro de formas que en Electron tumbaban el proceso a ratos.
test.skipIf(!existsSync(DLL))(
  'a más resolución que la consola funciona dentro de Electron',
  () => {
    const out = runInElectron(
      (TMP) => `
    const { LibretroEmulator } = require(${JSON.stringify(join(__dirname, 'emulator.ts'))});
    const { polygonsRom } = require(${JSON.stringify(join(__dirname, 'test-rom.ts'))});
    const emu = new LibretroEmulator(${JSON.stringify(DLL)}, { system: ${JSON.stringify(TMP)}, save: ${JSON.stringify(TMP)} }, [{ name: 'main', base: 0x02000000, size: 0x400000 }], { resolution: 2 });
    let size = '';
    emu.onVideo((f) => (size = f.width + 'x' + f.height));
    emu.load(polygonsRom(4), 'poligonos.nds');
    for (let i = 0; i < 300; i++) emu.runFrame(i % 3 === 0);
    process.stdout.write(' resolucion=' + emu.resolution + ' imagen=' + size);
    emu.unload();
  `,
    );
    // Sin el OpenGL que hace falta, a la de la consola: tampoco puede caerse.
    expect(out).toMatch(/resolucion=2 imagen=512x768|resolucion=1 imagen=256x384/);
  },
  40000,
);

/** Ejecuta un programa con el runtime de Electron y devuelve lo que escribe. `TMP`: una carpeta para el núcleo, que crea ahí la suya («melonDS DS»). */
function runInElectron(program: (TMP: string) => string, env: Record<string, string> = {}): string {
  const TMP = mkdtempSync(join(tmpdir(), 'sslink-'));
  try {
    return execFileSync(ELECTRON, ['-e', `require(${JSON.stringify(require.resolve('tsx/cjs'))});${program(TMP)}`], {
      env: { ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1' },
      cwd: join(__dirname, '..'), // el paquete que declara koffi: `-e` busca los módulos desde aquí
      encoding: 'utf8',
      timeout: 30000,
    });
  } finally {
    rmSync(TMP, { recursive: true, force: true });
  }
}
