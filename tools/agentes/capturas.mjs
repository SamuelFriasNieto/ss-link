// Solo la hoja que el agente ha comprobado y destinado expresamente al PR.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function screenshot(dir) {
  const path = join(dir, 'pr.png');
  if (!existsSync(path)) return null;
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 10 * 1024 * 1024) throw new Error('Captura inválida');
  const data = readFileSync(path);
  if (data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Se esperaba un PNG');
  return data;
}

export function publishScreenshot(data, number) {
  const dir = mkdtempSync(join(tmpdir(), 'ss-gist-'));
  const run = (cmd, args) => execFileSync(cmd, args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim();
  try {
    writeFileSync(join(dir, 'pr.md'), 'Captura de pruebas de ss-link para el issue #' + number);
    const url = run('gh', ['gist', 'create', 'pr.md']);
    const match = /^https:\/\/gist\.github\.com\/(?:[\w-]+\/)?([a-f0-9]+)$/i.exec(url);
    if (!match) throw new Error('URL de gist inesperada');
    const git = args => run('git', ['-C', 'gist', ...args]);
    run('gh', ['gist', 'clone', match[1], 'gist']);
    writeFileSync(join(dir, 'gist', 'pr.png'), data);
    git(['add', 'pr.png']);
    git(['commit', '-m', 'Prueba de ss-link #' + number]);
    git(['push']);
    return '![Pruebas del juego](https://gist.githubusercontent.com/' + run('gh', ['api', 'user', '--jq', '.login']) + '/' + match[1] + '/raw/pr.png)';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
