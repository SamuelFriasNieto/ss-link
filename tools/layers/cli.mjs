// Uso: node tools/layers/cli.mjs [raíz]. Sale con código 1 si hay violaciones de las reglas de capas.
import { fileURLToPath } from 'node:url';
import { checkRepo } from './check.mjs';

const root = process.argv[2] ?? fileURLToPath(new URL('../..', import.meta.url));
const violations = checkRepo(root);
if (violations.length) {
  console.error(`Reglas de capas: ${violations.length} violación(es). Ver CLAUDE.md y docs/adr/0003.`);
  for (const v of violations) console.error(`  [${v.rule}] ${v.file}: ${v.message}`);
  process.exit(1);
}
console.log('Reglas de capas: OK');
