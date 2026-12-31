// La caché de Turborepo no puede dar por bueno lo que no ha probado: un paquete que lee fuera de su carpeta tiene que decirlo
// en `turbo.json` (ADR 0004).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { outsidePaths, undeclaredReads, undeclaredVariables } from './outside.mjs';
import { outdatedInstall, turboEnv } from './turbo.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('outsidePaths: lo que un archivo nombra fuera de su paquete', () => {
  const paths = (source, file = 'packages/a/b/src/x.test.ts') => outsidePaths(source, file, 'packages/a/b');

  test('un import o una ruta relativa', () => {
    expect(paths(`import { x } from '../../../../apps/web/src/x';`)).toEqual(['apps/web/src/x']);
    expect(paths(`import { x } from './x'; import y from '../y';`)).toEqual([]);
    expect(paths('readFileSync(`../../../../docs/${name}.md`)')).toEqual(['docs']);
  });

  test('una ruta hecha con join o resolve, por trozos', () => {
    expect(paths(`const f = join(__dirname, '..', '..', '..', '..', 'cores', 'x.dll'); load(f);`)).toEqual(['cores/x.dll']);
    expect(paths(`read(resolve(import.meta.dirname, '../../../../docs'));`)).toEqual(['docs']);
    expect(paths(`const f = join(__dirname, 'fixtures', 'a.bin');`)).toEqual([]);
  });

  test('una ruta que parte de otra con nombre', () => {
    const root = `const ROOT = join(__dirname, '..', '..', '..', '..');\n`;
    expect(paths(`${root}const DLL = join(ROOT, 'cores', 'x.dll');\nload(DLL);`)).toEqual(['cores/x.dll']);
    expect(paths(`const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));\nread(join(ROOT, 'docs/a.md'));`)).toEqual(['docs/a.md']);
  });

  test('si no se sabe adónde va, cuenta la carpeta de la que parte', () => {
    expect(paths(`const ROOT = join(__dirname, '../../../..');\nread(join(ROOT, name));`)).toEqual(['.']);
  });
});

describe('undeclaredReads: lo que la caché no vería', () => {
  const packages = [
    { name: 'web', dir: 'apps/web', deps: ['core'] },
    { name: 'core', dir: 'packages/core', deps: [] },
    { name: 'other', dir: 'packages/other', deps: [] },
  ];
  const tasks = { transit: { dependsOn: ['^transit'] }, typecheck: { dependsOn: ['transit'] }, test: { dependsOn: ['transit'] } };
  const read = (path, file = 'apps/web/a.test.ts') => [{ package: 'web', file, path }];
  const check = (reads, more = {}, globalDependencies = []) =>
    undeclaredReads({ packages, reads, turbo: { globalDependencies, tasks: { ...tasks, ...more } } });

  test('lo de un paquete del que depende no hace falta declararlo; lo de otro, sí', () => {
    expect(check(read('packages/core/src/a'))).toEqual([]);
    expect(check(read('packages/other/src/a'))).toEqual(['web#test: apps/web/a.test.ts lee packages/other/src/a']);
  });

  test('basta con declararlo en inputs, con dependsOn o no guardar la tarea', () => {
    expect(check(read('docs/a.md'))).toHaveLength(1);
    expect(check(read('docs/a.md'), { 'web#test': { dependsOn: ['transit'], inputs: ['$TURBO_DEFAULT$', '$TURBO_ROOT$/docs/**'] } })).toEqual([]);
    expect(check(read('docs'), { 'web#test': { dependsOn: ['transit'], inputs: ['$TURBO_DEFAULT$', '$TURBO_ROOT$/docs/**'] } })).toEqual([]);
    expect(check(read('packages/other/a'), { 'web#test': { dependsOn: ['transit', 'other#transit'] } })).toEqual([]);
    expect(check(read('docs/a.md'), { 'web#test': { cache: false } })).toEqual([]);
    expect(check(read('tsconfig.base.json'), {}, ['tsconfig.base.json'])).toEqual([]);
  });

  test('una carpeta de paquetes vale si se siguen todos los que tiene', () => {
    expect(check(read('packages'))).toHaveLength(1);
    expect(check(read('packages'), { 'web#test': { dependsOn: ['transit', 'other#transit'] } })).toEqual([]);
  });

  test('los tipos solo siguen a los imports de TypeScript', () => {
    const imported = [{ package: 'web', file: 'apps/web/a.ts', path: 'packages/other/a', imported: true }];
    expect(check(imported, { 'web#test': { cache: false } })).toEqual(['web#typecheck: apps/web/a.ts lee packages/other/a']);
  });
});

test('en este repositorio, todo lo que se lee fuera del paquete está declarado', () => {
  expect(undeclaredReads()).toEqual([]);
});

test('ninguna tarea que depende de otros paquetes se guarda sin seguirlos', () => {
  const { tasks } = JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8'));
  for (const [name, task] of Object.entries(tasks))
    if (task.cache !== false) expect(task.dependsOn, name).toContain(name === 'transit' ? '^transit' : 'transit');
});

test('una tarea con inputs propios sigue mirando los archivos del paquete', () => {
  const { tasks } = JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8'));
  for (const [name, { inputs }] of Object.entries(tasks)) if (inputs) expect(inputs, name).toContain('$TURBO_DEFAULT$');
});

test('las variables que leen los tests les llegan: Turborepo quita las que no están declaradas', () => {
  const { tasks } = JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8'));
  expect(tasks['@ss-link/adapter-libretro-desktop#test'].env).toEqual(['SSLINK_3DS_PROGRAM', 'SSLINK_NO_VULKAN']);
  expect(undeclaredVariables()).toEqual([]);
});

test('una variable nueva sin declarar se nota', () => {
  const sources = [{ package: 'web', file: 'apps/web/a.test.ts', source: "const a = process.env.SSLINK_A; const b = process.env['SSLINK_B'];" }];
  const check = (task) => undeclaredVariables({ sources, turbo: { tasks: { test: task } } });
  expect(check({})).toEqual(['web#test: apps/web/a.test.ts lee SSLINK_A', 'web#test: apps/web/a.test.ts lee SSLINK_B']);
  expect(check({ env: ['SSLINK_A', 'SSLINK_B'] })).toEqual([]);
});

test('con el lockfile cambiado y sin instalar no se comprueba nada: daría por buenas las dependencias viejas', () => {
  const files = { 'pnpm-lock.yaml': 'a\r\nb\n', 'node_modules/.pnpm/lock.yaml': 'a\nb\n' };
  const read = (path) => files[path];
  expect(outdatedInstall(read)).toBe(false);
  files['pnpm-lock.yaml'] = 'a\nc\n';
  expect(outdatedInstall(read)).toBe(true);
  delete files['node_modules/.pnpm/lock.yaml'];
  expect(outdatedInstall(read)).toBe(true);
});

test('PowerShell recibe su caché de módulos: sin ella, en la CI cada llamada tarda más de un minuto', () => {
  const { globalPassThroughEnv } = JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8'));
  expect(globalPassThroughEnv).toEqual(expect.arrayContaining(['PSModulePath', 'PSModuleAnalysisCachePath']));
});

test('Turborepo va sin telemetría y sin compartir la caché entre versiones de Node', () => {
  const env = turboEnv({ PATH: 'x' });
  expect(env).toMatchObject({ PATH: 'x', TURBO_TELEMETRY_DISABLED: '1' });
  expect(env.SSLINK_RUNTIME).toContain(process.version);
  expect(JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8')).globalEnv).toContain('SSLINK_RUNTIME');
});

// `isTTY` es undefined, no false, cuando la salida va a otro programa
test('sin terminal, sin colores: Turborepo los fuerza, y `pnpm ready` no encontraría el error entre ellos', () => {
  expect(turboEnv({}, undefined).NO_COLOR).toBe('1');
  expect(turboEnv({}, true).NO_COLOR).toBeUndefined();
  expect(turboEnv({ FORCE_COLOR: '1' }, undefined).NO_COLOR).toBeUndefined();
});

test('las órdenes de la raíz pasan por el lanzador', () => {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  for (const task of ['typecheck', 'test', 'build']) expect(scripts[task]).toBe(`node tools/harness/turbo.mjs ${task}`);
});

test('una tarea que falla, falla también en el lanzador', () => {
  expect(() => execFileSync(process.execPath, ['tools/harness/turbo.mjs', 'no-existe'], { cwd: ROOT, stdio: 'pipe' })).toThrow();
});
