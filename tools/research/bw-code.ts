// Saca de una ROM de Blanco o Negro el código descomprimido (ARM9 y todos los trozos) a una carpeta fuera del repositorio.
// Uso: pnpm --filter @ss-link/tools exec tsx research/bw-code.ts <rom> <carpeta-salida>
import { openArm9, openOverlay } from '@ss-link/system-nds';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const from = process.env.INIT_CWD ?? process.cwd();
const [romPath, out] = process.argv.slice(2).filter((a) => a !== '--').map((a) => resolve(from, a));
if (!out) throw new Error('Uso: bw-code.ts <rom> <carpeta-salida>');
const bytes = new Uint8Array(readFileSync(romPath));
const rom = { read: async (o: number, l: number) => bytes.slice(o, o + l) };

async function main() {
  mkdirSync(out, { recursive: true });
  const parts: Record<string, string> = {};
  const arm9 = (await openArm9(rom))!;
  writeFileSync(join(out, 'arm9.bin'), arm9.code);
  parts.arm9 = arm9.base.toString(16);
  for (let i = 0; i < 237; i++) {
    const overlay = await openOverlay(rom, i);
    if (!overlay) continue;
    writeFileSync(join(out, `${i}.bin`), overlay.code);
    parts[i] = overlay.base.toString(16);
  }
  writeFileSync(join(out, 'bases.json'), JSON.stringify(parts));
}
void main();
