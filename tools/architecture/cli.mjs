// Genera el mapa de la arquitectura: el grafo en JSON y la página para verlo, en `tools/architecture/dist/` (git no lo
// guarda: se rehace del código cada vez), y la foto que sí guarda, `snapshot.txt`. Dice también qué cambia la rama.
// Uso: pnpm architecture [--open]      --open   abre la página en el navegador
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGraph } from './graph.mjs';
import { checkNotes, readNotes } from './notes.mjs';
import { buildPage } from './page.mjs';
import { differences, SNAPSHOT, snapshot } from './snapshot.mjs';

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

const page = join(out, 'index.html');
const photo = snapshot(graph);
/** La foto de donde sale la rama. Null si allí aún no la había. */
const base = git('merge-base', 'HEAD', 'origin/main');
const before = base && git('show', `${base}:tools/architecture/snapshot.txt`);

mkdirSync(out, { recursive: true });
writeFileSync(SNAPSHOT, photo);
writeFileSync(join(out, 'architecture.json'), `${JSON.stringify({ made, ...graph, notes }, null, 2)}\n`);
writeFileSync(page, buildPage({ made, graph, notes }));

for (const w of [
  ...graph.warnings,
  ...checkNotes(
    notes,
    graph.packages.map((p) => p.name),
  ),
])
  console.warn(`Aviso: ${w}`);
console.log(
  `${graph.packages.length} paquetes, ${graph.dependencies.length} dependencias, ${graph.keys.length} capacidades y puertos, ${graph.contracts.length} formatos de red.`,
);
console.log(`Mapa:  ${page}\nDatos: ${join(out, 'architecture.json')}\nFoto:  ${SNAPSHOT}`);

const { added, removed } = before ? differences(before, photo) : { added: [], removed: [] };
if (!before) console.log('\nNo se sabe qué cambia esta rama: no hay origin/main, o allí aún no estaba la foto. Mírala con `git diff`.');
if (added.length || removed.length) {
  console.log(`\nEsta rama cambia la arquitectura. La foto va en el commit:\n${[...added.map((l) => `+ ${l}`), ...removed.map((l) => `- ${l}`)].join('\n')}`);
}

if (process.argv.includes('--open')) {
  const opener = { win32: 'explorer', darwin: 'open' }[process.platform] ?? 'xdg-open';
  spawn(opener, [page], { detached: true, stdio: 'ignore' })
    .on('error', () => console.error(`No se ha podido abrir el navegador: abre tú ${page}`))
    .unref();
}
