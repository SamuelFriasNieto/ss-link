// Lo que usan las herramientas de Node, de una en una. Lo corre rust.test.ts dentro del motor y también en Node: tiene que dar lo mismo.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { basename, extname, join, resolve, win32 } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const say = (name: string, x: unknown) => console.log(`${name}: ${JSON.stringify(x)}`);
const throws = (f: () => void) => {
  try {
    f();
    return false;
  } catch {
    return true;
  }
};
const slashes = (p: string) => p.replaceAll('\\', '/');

say('argumentos', process.argv.slice(2));
say('entorno', [process.env.SS_UNA, process.env.SS_OTRA ?? null]);
say('dónde', [basename(__dirname), basename(__filename), require.main === module]);
say('procesadores', cpus().length);
say('rutas', [
  basename('a/b.sav', '.sav'),
  extname('a.b/c.nds'),
  extname('a.b/c'),
  win32.basename('C:\\a\\b.dll'),
  slashes(join('a', '..', 'b', './c')),
  slashes(join('..', 'x')),
  slashes(resolve(tmpdir(), '..', 'c')),
  slashes(resolve('x')) === `${slashes(process.cwd())}/x`,
]);

const dir = mkdtempSync(join(tmpdir(), 'sslink-prueba-'));
process.on('exit', (code) => {
  rmSync(dir, { recursive: true, force: true });
  console.log(`al salir: ${code} ${existsSync(dir)}`);
});
mkdirSync(join(dir, 'una', 'dos'), { recursive: true });
writeFileSync(join(dir, 'ñ.txt'), 'año');
appendFileSync(join(dir, 'ñ.txt'), ' nuevo');
copyFileSync(join(dir, 'ñ.txt'), join(dir, 'b.txt'));
say('archivos', [readFileSync(join(dir, 'b.txt'), 'utf8'), readFileSync(join(dir, 'b.txt')).length, readdirSync(dir).sort()]);
rmSync(join(dir, 'b.txt'));
rmSync(join(dir, 'no está'), { force: true });
say('sin él', [existsSync(join(dir, 'b.txt')), throws(() => readFileSync(join(dir, 'b.txt')))]);

const all = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
say('base64', [0, 1, 2, 3, 4].map((n) => all.subarray(250, 250 + n).toString('base64')));
say('de base64', [...Buffer.from(all.toString('base64'), 'base64')].join() === [...all].join());
say('hex', [all.subarray(8, 12).toString('hex'), [...Buffer.from('00ff10', 'hex')]]);
say('latin1', [Buffer.from('ñÿ', 'latin1').length, all.toString('latin1', 0xf1, 0xf3), Buffer.from('ñ').length]);
const some = Buffer.concat([Buffer.alloc(2, 7), all.subarray(0, 3), Buffer.from('fin')]);
some.writeUInt32BE(0x01020304, 1);
say('bytes', [[...some], some.indexOf('fin'), some.indexOf(Buffer.from([3, 4])), some.indexOf('nada'), some.readUInt32LE(1), some.equals(Buffer.from(some))]);
say('comparar', [Buffer.compare(Buffer.from('a'), Buffer.from('b')), Buffer.compare(Buffer.from('ab'), Buffer.from('a'))]);
const letters = Buffer.alloc(5);
say('escribir', [letters.write('RIFF', 1), [...letters], letters.write('ñÿ', 0, 'latin1'), [...letters]]);
const wide = Buffer.alloc(9);
say('escribir 64 bits', [wide.writeBigUInt64LE(0x0102030405060708n, 1), [...wide]]);
const into = Buffer.alloc(4);
say('copiar', [all.copy(into, 1, 5), [...into]]);
some.slice(0, 1)[0] = 99;
say('trozo', some[0]);

say('iguales', [isDeepStrictEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), isDeepStrictEqual([1], [1, 2]), isDeepStrictEqual(Uint8Array.of(1), Uint8Array.of(2))]);
say('assert', [throws(() => assert(0)), throws(() => assert.equal(1, 2)), throws(() => assert.deepEqual({ a: 1 }, { a: 1 }))]);
// Lo que hace una herramienta que se abre a sí misma.
const again = spawnSync(process.execPath, [...process.execArgv, join(__dirname, 'hijo.ts'), 'uno'], { encoding: 'utf8' });
say('otro', [again.status, again.stdout.trim()]);

void crypto.subtle.digest('SHA-1', all).then((b) => say('sha1', Buffer.from(b).toString('hex')));

setTimeout(() => console.log('después'), 30);
setTimeout(() => console.log('antes'), 10);
process.exitCode = 3;
