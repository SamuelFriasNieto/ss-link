// Qué versión de la app toca publicar al unir algo a main (ADR 0017). La usa .github/workflows/release.yml:
//   node tools/release/next.mjs             → imprime `version=0.3.1`, o `version=` si no toca publicar.
//   node tools/release/next.mjs --rehearse  → la versión con la que ensayar un PR: siempre hay una.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Lo que acaba dentro de la app instalada, o cambia cómo se construye. */
const APP = [/^apps\/desktop\//, /^packages\//, /^tools\/core\//, /^package\.json$/, /^pnpm-lock\.yaml$/, /^tsconfig\.base\.json$/, /^LICENSE$/];
const NOT_APP = [/\.md$/i, /\.test\.[a-z]+$/, /(^|\/)test\//, /(^|\/)vitest\.config\.ts$/, /\/try-installer\.ps1$/];

/** @param {string[]} paths */
export const affectsApp = (paths) => paths.some((p) => APP.some((re) => re.test(p)) && !NOT_APP.some((re) => re.test(p)));

const parse = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** La etiqueta de la última versión, o undefined si aún no hay ninguna. */
const lastTag = (tags) => tags.filter((t) => t.startsWith('v') && parse(t)).sort((a, b) => compare(parse(b), parse(a)))[0];

/** Una más que la última (0.3.0 → 0.3.1), salvo que package.json vaya por delante (0.4.0). */
export function nextVersion({ tags, packageVersion }) {
  if (!/^\d+\.\d+\.\d+$/.test(packageVersion)) throw new Error(`La versión de apps/desktop/package.json tiene que ser X.Y.Z: ${packageVersion}`);
  const last = lastTag(tags);
  if (!last || compare(parse(packageVersion), parse(last)) > 0) return packageVersion;
  const [major, minor, patch] = parse(last);
  return `${major}.${minor}.${patch + 1}`;
}

/**
 * La versión que toca publicar, o null si desde la última no ha cambiado nada de la app.
 * `position`: dónde está este código respecto a una etiqueta. Al relanzar una publicación antigua va por detrás de la
 * última versión: publicarlo repartiría código viejo con un número más alto.
 * @param {{ tags: string[], packageVersion: string, changedSince: (tag: string) => string[], position: (tag: string) => 'ahead' | 'behind' | 'diverged' }} repo
 */
export function nextRelease(repo, { rehearse = false } = {}) {
  const last = lastTag(repo.tags);
  if (!last || rehearse) return nextVersion(repo);
  const position = repo.position(last);
  if (position === 'diverged') throw new Error(`Este código no viene de la última versión publicada (${last}): no se publica.`);
  return position === 'ahead' && affectsApp(repo.changedSince(last)) ? nextVersion(repo) : null;
}

/** Lo que `nextRelease` necesita saber del repositorio de `root`. */
export function gitRepo(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  /** ¿`a` es `b` o un antepasado suyo? */
  const isAncestor = (a, b) => {
    const { status, stderr } = spawnSync('git', ['merge-base', '--is-ancestor', a, b], { cwd: root, encoding: 'utf8' });
    if (status !== 0 && status !== 1) throw new Error(`git merge-base: ${stderr}`);
    return status === 0;
  };
  return {
    tags: git('tag', '--list', 'v*'),
    packageVersion: JSON.parse(readFileSync(join(root, 'apps/desktop/package.json'), 'utf8')).version,
    changedSince: (tag) => git('diff', '--name-only', tag, 'HEAD'),
    position: (tag) => (isAncestor(tag, 'HEAD') ? 'ahead' : isAncestor('HEAD', tag) ? 'behind' : 'diverged'),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = gitRepo(fileURLToPath(new URL('../..', import.meta.url)));
  console.log(`version=${nextRelease(repo, { rehearse: process.argv.includes('--rehearse') }) ?? ''}`);
}
