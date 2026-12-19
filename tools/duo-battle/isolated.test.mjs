import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const loader = fileURLToPath(new URL('./isolated.js', import.meta.url));

test('dos jugadores TS aislados reciben sus órdenes en orden y conservan sus bytes', () => {
  const root = mkdtempSync(join(tmpdir(), 'ss-test-duo-'));
  try {
    const dir = join(root, 'tools', 'duo-battle');
    const temp = join(root, 'temp');
    mkdirSync(dir, { recursive: true });
    mkdirSync(temp);
    writeFileSync(join(dir, 'player.ts'), `
      const side: string = process.argv[2];
      process.on('message', (id: number) => process.send({side, bytes: new Uint8Array([id])}));
    `);
    writeFileSync(join(dir, 'cli.ts'), `
      import { fork } from 'node:child_process';
      for (const side of ['A', 'B']) {
        const child = fork('tools/duo-battle/player.ts', [side]);
        child.on('message', ({side, bytes}) => {
          if (!(bytes instanceof Uint8Array)) throw Error('tipo inesperado');
          console.log(side + bytes[0]);
          if (bytes[0] === 2) child.kill();
        });
        child.send(1);
        child.send(2);
      }
    `);
    const output = execFileSync(process.execPath, ['-r', loader, 'tools/duo-battle/cli.ts'], {
      cwd: root, env: { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp }, encoding: 'utf8', timeout: 20000,
    }).trim().split(/\r?\n/);
    for (const side of ['A', 'B']) expect(output.filter(s => s.startsWith(side))).toEqual([side + 1, side + 2]);
    expect(readdirSync(temp).filter(f => f.startsWith('ss-duo-ipc-'))).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 25000);
