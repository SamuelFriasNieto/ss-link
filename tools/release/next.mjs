// La versión con la que se ensaya la publicación en un PR (ADR 0017). La de verdad la elige release-please al unir su
// PR de versión. La usa .github/workflows/release.yml:
//   node tools/release/next.mjs   → imprime `version=0.3.63`
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const parse = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * Una más que la última versión publicada o que package.json, la que vaya por delante, para que el ensayo pueda
 * actualizar desde la publicada. Sin ninguna publicada, la de package.json.
 */
export function rehearsalVersion({ tags, packageVersion }) {
  if (!/^\d+\.\d+\.\d+$/.test(packageVersion)) throw new Error(`La versión de apps/desktop/package.json tiene que ser X.Y.Z: ${packageVersion}`);
  const versions = tags.filter((t) => t.startsWith('v') && parse(t)).map(parse);
  if (versions.length === 0) return packageVersion;
  const [major, minor, patch] = [...versions, parse(packageVersion)].sort((a, b) => compare(b, a))[0];
  return `${major}.${minor}.${patch + 1}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const packageVersion = JSON.parse(readFileSync(join(root, 'apps/desktop/package.json'), 'utf8')).version;
  console.log(`version=${rehearsalVersion({ tags, packageVersion })}`);
}
