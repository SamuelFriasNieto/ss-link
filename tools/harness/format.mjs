import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OXFMT = join(ROOT, 'node_modules/oxfmt/bin/oxfmt');
// windows limita el largo de una orden, y unir main puede traer cientos de archivos
export const AT_ONCE = 100;

export function formatFiles(root, files) {
  try {
    for (let i = 0; i < files.length; i += AT_ONCE) {
      const args = [OXFMT, '-c', join(ROOT, '.oxfmtrc.json'), '--no-error-on-unmatched-pattern', ...files.slice(i, i + AT_ONCE)];
      execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    }
    return { ok: true, output: '' };
  } catch (err) {
    return { ok: false, output: `${err.stdout ?? ''}\n${err.stderr ?? err.message}` };
  }
}

// lo que oxfmt no formatea cuenta como formateado
export function isFormatted(root, file, text) {
  try {
    const args = [OXFMT, '-c', join(ROOT, '.oxfmtrc.json'), `--stdin-filepath=${file}`];
    return execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8', input: text, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 }) === text;
  } catch (err) {
    return /Unsupported file type/.test(err.stderr ?? '');
  }
}
