// Genera el mapa de la arquitectura: el grafo en JSON y la página para verlo, en `tools/architecture/dist/` (git no lo
// guarda: se rehace del código cada vez). Uso: pnpm architecture
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGraph } from './graph.mjs';
import { checkNotes, readNotes } from './notes.mjs';
import { buildPage } from './page.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = fileURLToPath(new URL('./dist', import.meta.url));

/** Null sin git, o fuera de un clon: el mapa sale igual, sin decir de qué commit. */
function git(...args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

const graph = await readGraph(root);
const notes = readNotes();
const now = new Date();
const made = {
  date: [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-'),
  commit: git('rev-parse', '--short', 'HEAD'),
  dirty: !!git('status', '--porcelain'),
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'architecture.json'), `${JSON.stringify({ made, ...graph, notes }, null, 2)}\n`);
writeFileSync(join(out, 'index.html'), buildPage({ made, graph, notes }));

for (const w of [...graph.warnings, ...checkNotes(notes, graph.packages.map((p) => p.name))]) console.warn(`Aviso: ${w}`);
console.log(`${graph.packages.length} paquetes, ${graph.dependencies.length} dependencias, ${graph.keys.length} capacidades y puertos, ${graph.contracts.length} formatos de red.`);
console.log(`Mapa:  ${join(out, 'index.html')}\nDatos: ${join(out, 'architecture.json')}`);
