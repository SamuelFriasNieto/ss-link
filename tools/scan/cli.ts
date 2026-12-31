// Busca un dato en volcados de RAM de `tools/headless`: las direcciones cuyo valor cambia como se le dice.
// Uso (desde la raíz): pnpm --filter @ss-link/tools scan -- <carpeta> <ancho> <volcado> [<relación> <volcado>]...
// Ejemplo, la X tras dos pasos a la derecha y uno abajo (plan-ejemplo.json):
//   pnpm --filter @ss-link/tools scan -- salida 16 runA-a sube runA-b sube runA-c igual runA-d
import { ndsSystem } from '@ss-link/system-nds';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseScanArgs, scan } from './scan';

/** Donde ve el juego el principio de la RAM principal: los volcados de `headless` son de ella. */
const BASE = ndsSystem.memoryMap.find((r) => r.name === 'main')!.base;
const SHOWN = 40;

const from = process.env.INIT_CWD ?? process.cwd();
const [dir, ...rest] = process.argv.slice(2).filter((a) => a !== '--');
if (!dir || rest.length < 2) {
  console.error('Uso: pnpm --filter @ss-link/tools scan -- <carpeta> <8|16|32> <volcado>[=valor] [<sube|baja|igual|cambia|+N|-N> <volcado>[=valor]]...');
  process.exit(1);
}

try {
  const query = parseScanArgs(rest);
  const dumps = query.dumps.map((name) => new Uint8Array(readFileSync(join(resolve(from, dir), `${name}.ram`))));
  const found = scan(dumps, query);
  const views = dumps.map((d) => new DataView(d.buffer, d.byteOffset, d.byteLength));
  const read = (v: DataView, at: number) => (query.width === 8 ? v.getUint8(at) : query.width === 16 ? v.getUint16(at, true) : v.getUint32(at, true));
  console.log(`${found.length} candidatos${found.length > SHOWN ? ` (los ${SHOWN} primeros)` : ''}:`);
  for (const at of found.slice(0, SHOWN)) {
    const address = `0x${(BASE + at).toString(16).toUpperCase().padStart(8, '0')}`;
    console.log(`  ${address}  ${views.map((v) => read(v, at)).join(' → ')}`);
  }
  if (found.length > 0 && found.length <= SHOWN)
    console.log('Para hacerla estable: python tools/chains.py <carpeta> <volcado>:<dirección> … (docs/herramientas.md, «Cómo encontrar direcciones»).');
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
