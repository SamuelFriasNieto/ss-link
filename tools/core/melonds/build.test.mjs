import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

const BUILD = join(__dirname, 'build.sh');
let tmp;
beforeEach(() => (tmp = mkdtempSync(join(tmpdir(), 'sslink-build-'))));
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

test('build.sh no vacía una carpeta de trabajo que no creó él', () => {
  const precious = join(tmp, 'trabajo-sin-commit.txt');
  writeFileSync(precious, 'no me borres');
  const run = spawnSync('bash', [BUILD, tmp.replaceAll('\\', '/')], { encoding: 'utf8' });
  expect(run.status).not.toBe(0);
  expect(run.stderr).toMatch(/no la vacío/);
  expect(existsSync(precious) && readFileSync(precious, 'utf8')).toBe('no me borres');
}, 30_000); // arrancar bash en Windows, con el PC ocupado, puede pasar de los 5 s de fábrica
