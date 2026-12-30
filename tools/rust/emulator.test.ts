// Los tests del emulador, los mismos archivos, con el anfitrión de Rust: cada uno en su motor, porque un proceso solo carga
// una ROM. Sin el motor compilado se saltan (los corre tauri.yml). Uno solo: tsx rust/launch.ts <archivo>.test.ts.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { MOTOR } from './motor';
import { MARKS } from './vitest';

const EMULATOR = join(__dirname, '../../packages/adapters/libretro-desktop/src');
/** Los que miran cómo habla koffi con el núcleo. Lo mismo, en Rust, lo miran los tests de src-tauri/src/core.rs. */
const KOFFI = ['audio-video-enable', 'core-options', 'memory-map', 'native-copy'];
/**
 * core-clock cambia la zona horaria del proceso con `TZ`, y QuickJS siempre usa la del sistema. cpu-placement llama a Windows con
 * koffi: el de Rust (`separate_threads`) tiene su test en core.rs.
 */
const NODE = ['core-clock', 'cpu-placement'];
/** El anfitrión de Electron, dentro de Electron. */
const ELECTRON = ['libretro.electron'];
const files = readdirSync(EMULATOR)
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => f.slice(0, -'.test.ts'.length))
  .filter((f) => ![...KOFFI, ...NODE, ...ELECTRON].includes(f));

function run(name: string) {
  const child = spawn(process.execPath, ['--import', 'tsx', join(__dirname, 'launch.ts'), join(EMULATOR, `${name}.test.ts`)]);
  let said = '';
  for (const out of [child.stdout, child.stderr]) out.on('data', (d) => (said += d));
  return new Promise<{ code: number | null; said: string }>((done) => child.once('close', (code) => done({ code, said })));
}

describe.skipIf(!existsSync(MOTOR)).concurrent('el emulador en el motor de Rust', { timeout: 120_000 }, () => {
  test.each(files)('%s', async (name) => {
    const { code, said } = await run(name);
    expect(code, said).toBe(0);
    expect(said).toMatch(new RegExp(`[${MARKS.ok}${MARKS.skipped}] `)); // que no se haya quedado sin tests
  });
});
