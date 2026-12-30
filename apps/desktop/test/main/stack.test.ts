import { build } from 'esbuild';
import { expect, test } from 'vitest';
import { frames, sourceName } from '../../src/main/stack';

const none = () => null;

test('una traza compilada sale con el archivo y la línea del código fuente', async () => {
  const contents = '// uno\n// dos\nexport function broken() {\n  throw new Error("x");\n}\nbroken();\n';
  const out = await build({
    stdin: { contents, sourcefile: 'src/engine/host.ts', loader: 'ts' },
    bundle: true,
    write: false,
    outfile: 'dist/engine.js',
    sourcemap: 'external',
    sourcesContent: false,
    minifyWhitespace: true,
    minifySyntax: true,
    format: 'cjs',
  });
  const [map, js] = ['.map', '.js'].map((ext) => out.outputFiles.find((f) => f.path.endsWith(ext))!.text);
  const column = js!.split('\n')[0]!.indexOf('throw') + 1;
  const read = (name: string) => (name === 'engine.js' ? map! : null);
  expect(frames(`Error: x\n    at broken (C:\\Users\\Ana\\app.asar\\dist\\engine.js:1:${column})`, read)).toEqual([
    { platform: 'custom', lang: 'javascript', function: 'broken', filename: 'src/engine/host.ts', lineno: 4, colno: 3, resolved: true, in_app: true },
  ]);
});

test('el archivo se llama igual se compile donde se compile', () => {
  const names = [
    '../src/main/a.ts',
    '../../../../src/main/a.ts',
    '../../../proyectos/ss-link/apps/desktop/src/main/a.ts',
    '../../../packages/core/src/b.ts',
    '../../../node_modules/.pnpm/react/c.js',
  ].map(sourceName);
  expect(names).toEqual(['src/main/a.ts', 'src/main/a.ts', 'src/main/a.ts', 'packages/core/src/b.ts', 'node_modules/.pnpm/react/c.js']);
});

test('sin mapa deja solo el nombre del archivo: la ruta lleva el usuario de Windows', () => {
  const stack =
    'Error\n    at async Foo.bar (file:///C:/Users/Ana%20P/app.asar/dist/renderer.js:7:9)\n    at node:internal/fs:1:2\n    at C:\\Users\\Ana\\x.js:3:4';
  const got = frames(stack, none);
  expect(got.map((f) => [f.function, f.filename, f.in_app])).toEqual([
    ['Foo.bar', 'renderer.js', true],
    ['?', 'node:internal/fs', false],
    ['?', 'x.js', false],
  ]);
  expect(JSON.stringify(got)).not.toContain('Ana');
});

test('un mapa roto no impide avisar', () => {
  expect(frames('    at f (C:\\dist\\main.js:1:1)', () => '{')[0]).toMatchObject({ filename: 'main.js' });
});

test('el mensaje de varias líneas no se toma por la traza', () => {
  expect(frames('Error: hola\nAna at home\n', none)).toEqual([]);
});
