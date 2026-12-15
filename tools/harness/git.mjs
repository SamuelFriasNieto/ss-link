// Acceso a git para la puerta. Todo recibe un GitRunner inyectable: (args: string[]) => string.
import { execFileSync } from 'node:child_process';

/** Árbol vacío de git: base cuando el repositorio no tiene commits. */
export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** GitRunner real sobre el repositorio en `cwd`. Lanza si git falla. Las rutas con tildes llegan tal cual (sin `core.quotepath`). */
export function realGit(cwd) {
  return (args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

const lines = (out) => out.split(/\r?\n/).filter((l) => l.trim() !== '');
const slash = (p) => p.replaceAll('\\', '/');

function tryGit(git, args) {
  try {
    return git(args).trim();
  } catch {
    return null;
  }
}

/**
 * Punto de partida de la rama de `rev`: origin/main, main, el primer commit o el árbol vacío. Nunca lanza.
 * Con `agentes`, primero origin/agentes: de ahí salen las ramas de los agentes autónomos (ADR 0045), y medir contra main
 * metería en cada revisión lo que ya está en agentes y aún no en main.
 */
export function resolveBase(git, rev = 'HEAD', { agentes = false } = {}) {
  return (
    (agentes && tryGit(git, ['merge-base', rev, 'origin/agentes'])) ||
    tryGit(git, ['merge-base', rev, 'origin/main']) ||
    tryGit(git, ['merge-base', rev, 'main']) ||
    lines(tryGit(git, ['rev-list', '--max-parents=0', rev]) ?? '')[0] ||
    EMPTY_TREE
  );
}

/** Archivos cambiados entre dos commits o árboles, con líneas añadidas/borradas y estado. */
export function diffNumstat(git, from, to) {
  const status = new Map(
    lines(git(['diff', '--name-status', '--no-renames', from, to])).map((l) => {
      const [s, path] = l.split('\t');
      return [slash(path), s[0]];
    }),
  );
  return lines(git(['diff', '--numstat', '--no-renames', from, to])).map((l) => {
    const [added, removed, path] = l.split('\t');
    const p = slash(path);
    return { path: p, added: Number(added) || 0, removed: Number(removed) || 0, status: status.get(p) ?? 'M' };
  });
}
