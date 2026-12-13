// Informes de los agentes revisor y revisor-ligero en .claude/reviews/<rama>/<tree>.md, con frontmatter tree/base/round/blocking/level.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function parse(path) {
  // sin BOM: PowerShell 5.1 lo añade con Set-Content -Encoding utf8
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  if (!m) return null;
  const fields = Object.fromEntries(
    m[1].split(/\r?\n/).map((l) => {
      const i = l.indexOf(':');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
  );
  if (!fields.tree || !fields.base || !fields.blocking) return null;
  return {
    tree: fields.tree,
    base: fields.base,
    round: Number(fields.round) || 1,
    blocking: fields.blocking !== 'false', // solo `false` aprueba: ante la duda, bloquea
    level: levelOf(fields.level),
    path,
  };
}

/** Qué revisor escribió el informe (ADR 0034). Los anteriores no lo dicen y eran todos completos; otro valor cuenta como ligero. */
function levelOf(value) {
  if (value === undefined || value === 'completo') return 'full';
  return 'light';
}

/** Informes válidos, del más reciente al más antiguo. */
function all(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({ path: join(dir, f), time: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time)
    .map((f) => parse(f.path))
    .filter(Boolean);
}

export function latestReport(dir) {
  return all(dir)[0] ?? null;
}

export function reportFor(dir, tree) {
  return all(dir).find((r) => r.tree === tree) ?? null;
}

/** Cuántos informes bloqueantes seguidos hay desde el último que no lo fue. */
export function consecutiveBlockingRounds(dir) {
  let n = 0;
  for (const r of all(dir)) {
    if (!r.blocking) break;
    n++;
  }
  return n;
}
