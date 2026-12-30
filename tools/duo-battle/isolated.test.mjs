import { execFileSync, spawnSync } from 'node:child_process';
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
    // Lo que usan las herramientas y Node no entiende por su cuenta: importar sin extensión, una carpeta y un JSON,
    // propiedades en el constructor, `require` y `__dirname`.
    mkdirSync(join(dir, 'parts'));
    writeFileSync(join(dir, 'parts', 'index.ts'), 'export class Player { constructor(readonly side: string) {} }');
    writeFileSync(join(dir, 'step.json'), '{"step": 0}');
    writeFileSync(
      join(dir, 'order.ts'),
      `
      import data from './step.json';
      export const order = (id: number): number => id + data.step + require('./step.json').step;
    `,
    );
    writeFileSync(
      join(dir, 'player.ts'),
      `
      import { existsSync } from 'node:fs';
      import { join } from 'node:path';
      import { order } from './order';
      import { Player } from './parts';
      const { side } = new Player(process.argv[2]);
      if (!existsSync(join(__dirname, 'order.ts'))) throw Error('__dirname');
      process.on('message', (id: number) => process.send({side, bytes: new Uint8Array([order(id)])}));
    `,
    );
    writeFileSync(
      join(dir, 'cli.ts'),
      `
      import { fork } from 'node:child_process';
      for (const side of ['A', 'B']) {
        const child = fork('tools/rust/launch.ts', ['tools/duo-battle/player.ts', side]);
        child.on('message', ({side, bytes}) => {
          if (!(bytes instanceof Uint8Array)) throw Error('tipo inesperado');
          console.log(side + bytes[0]);
          if (bytes[0] === 2) child.kill();
        });
        child.send(1);
        child.send(2);
      }
    `,
    );
    const output = execFileSync(process.execPath, ['-r', loader, 'tools/duo-battle/cli.ts'], {
      cwd: root,
      env: { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp },
      encoding: 'utf8',
      timeout: 20000,
    })
      .trim()
      .split(/\r?\n/);
    for (const side of ['A', 'B']) expect(output.filter((s) => s.startsWith(side))).toEqual([side + 1, side + 2]);
    expect(readdirSync(temp).filter((f) => f.startsWith('ss-duo-ipc-'))).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 25000);

test('un error en un .ts dice la línea del archivo, aunque al quitar los tipos cambie', () => {
  const root = mkdtempSync(join(tmpdir(), 'ss-test-duo-'));
  try {
    // La propiedad en el constructor se convierte en varias líneas, y mueve las que van detrás.
    writeFileSync(
      join(root, 'fail.ts'),
      [
        'class Player {',
        '  constructor(readonly side: string, readonly step: number) {}',
        '}',
        'interface Unused { a: string }',
        "throw Error(new Player('A', 1).side);",
      ].join('\n'),
    );
    const { status, stderr } = spawnSync(process.execPath, ['-r', loader, 'fail.ts'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 20000,
    });
    expect(status).toBe(1);
    expect(stderr).toMatch(/fail\.ts:5\b/);
    expect(stderr).not.toMatch(/fail\.ts:(?!5\b)\d/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 25000);
