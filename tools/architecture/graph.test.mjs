import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { listPackages } from '../layers/check.mjs';
import { layers, loadPlugins, readGraph } from './graph.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const roots = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

/** Monta un mini-repositorio temporal. `files`: ruta → contenido (objeto = JSON). */
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'sslink-architecture-'));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return root;
}

const pkg = (name, deps = [], description = '') => ({ name, description, dependencies: Object.fromEntries(deps.map((d) => [d, 'workspace:*'])) });
const PORTS = `/** Lo que hace falta de un emulador. Y más detalle. */
export interface Emulator {
  run(): void;
}
export const EMULATOR = defineKey<Emulator>('core.emulator');
`;
const CAPABILITIES = `/**
 * El equipo del jugador (ADR 0009), leído de la
 * memoria. Se lee en cada fotograma.
 */
export interface PartyReader {}
export const PARTY = defineKey<PartyReader>('pokemon.party');
/** ADR 0030. La historia, si el motor sabe. */
export const STORY = defineKey<{ run: string }>('pokemon.story');
export const REPEL = defineKey<Repel>('pokemon.repel');
`;
const base = {
  'packages/core/package.json': pkg('@ss-link/core', [], 'El núcleo.'),
  'packages/core/src/ports.ts': PORTS,
  'packages/core/src/session.ts': 'const reason = requires.map((k) => ctx.capabilities.get(k));\n',
  'packages/families/pokemon/package.json': pkg('@ss-link/family-pokemon', ['@ss-link/core']),
  'packages/families/pokemon/src/capabilities.ts': `import { defineKey } from '@ss-link/core';\n${CAPABILITIES}`,
  'packages/engines/gen4/package.json': pkg('@ss-link/engine-gen4', ['@ss-link/core', '@ss-link/family-pokemon']),
  'packages/engines/gen4/src/index.ts': "import { EMULATOR, unavailable } from '@ss-link/core';\nimport { PARTY, REPEL } from '@ss-link/family-pokemon';\n",
};
/** Con plugins de mentira: cargar los de verdad es cosa de `loadPlugins`, que se prueba con este repositorio. */
const some = async (p) => (['core', 'adapter', 'app'].includes(p.kind) ? [] : [{ kind: p.kind, id: p.name, name: p.name }]);
const read = (files, plugins = some) => readGraph(repo(files), plugins);
const engine = (code) => ({ ...base, 'packages/engines/gen4/src/index.ts': code });
const named = (graph, name) => graph.packages.find((p) => p.name === name);

describe('capas', () => {
  test('salen de las reglas, y el piso es lo lejos que está del núcleo', () => {
    const levels = Object.fromEntries(layers().map((l) => [l.kind, l.level]));
    expect(levels).toEqual({ core: 0, system: 1, family: 1, adapter: 1, engine: 2, feature: 2, app: 3 });
    expect(layers().find((l) => l.kind === 'feature').may).toEqual(['core', 'family']);
  });
});

describe('paquetes y dependencias', () => {
  test('cada paquete, con su capa, su descripción y sus líneas sin contar los tests', async () => {
    const graph = await read({ ...base, 'packages/core/src/ports.test.ts': 'a\nb\nc\n' });
    expect(graph.packages.map((p) => [p.name, p.kind])).toEqual([
      ['@ss-link/core', 'core'],
      ['@ss-link/engine-gen4', 'engine'],
      ['@ss-link/family-pokemon', 'family'],
    ]);
    expect(named(graph, '@ss-link/core')).toMatchObject({ dir: 'packages/core', description: 'El núcleo.', files: 2, lines: 6, testFiles: 1 });
  });

  test('una dependencia cuenta los archivos que la importan, y aparte los de test', async () => {
    const graph = await read({
      ...base,
      'packages/engines/gen4/src/other.ts': "import { a } from '@ss-link/core';\nimport { b } from '@ss-link/core';\n",
      'packages/engines/gen4/src/other.test.ts': "import { a } from '@ss-link/core';\n",
    });
    expect(graph.dependencies).toContainEqual({ from: '@ss-link/engine-gen4', to: '@ss-link/core', files: 2, testFiles: 1 });
  });

  test('una dependencia declarada que nadie importa sale con cero archivos', async () => {
    const graph = await read(engine("import { PARTY } from '@ss-link/family-pokemon';\n"));
    expect(graph.dependencies).toContainEqual({ from: '@ss-link/engine-gen4', to: '@ss-link/core', files: 0, testFiles: 0 });
  });

  test('lo que un paquete importa de sí mismo no es una dependencia', async () => {
    const graph = await read({ ...base, 'packages/core/src/a.ts': "import { x } from '@ss-link/core';\n" });
    expect(graph.dependencies.filter((d) => d.from === '@ss-link/core')).toEqual([]);
  });
});

describe('capacidades y puertos', () => {
  test('cada clave, con lo que dice su comentario o el de su tipo, sin la cita del ADR', async () => {
    const { keys } = await read(base);
    expect(keys.map((k) => [k.id, k.constant, k.package, k.description])).toEqual([
      ['core.emulator', 'EMULATOR', '@ss-link/core', 'Lo que hace falta de un emulador.'],
      ['pokemon.party', 'PARTY', '@ss-link/family-pokemon', 'El equipo del jugador, leído de la memoria.'],
      ['pokemon.repel', 'REPEL', '@ss-link/family-pokemon', null],
      ['pokemon.story', 'STORY', '@ss-link/family-pokemon', 'La historia, si el motor sabe.'],
    ]);
  });

  test('es un puerto lo que se pide o se conecta como puerto', async () => {
    const { keys } = await read(engine("const emu = ctx.ports.get(EMULATOR);\nctx.capabilities.provide(PARTY, reader(), 'engine');\n"));
    expect(Object.fromEntries(keys.map((k) => [k.constant, k.type]))).toEqual({
      EMULATOR: 'port',
      PARTY: 'capability',
      REPEL: 'capability',
      STORY: 'capability',
    });
  });

  test('qué da y qué lee cada paquete', async () => {
    const graph = await read(
      engine(`const emu = ctx.ports.get(EMULATOR);
const other = this.session.ctx.capabilities.get(PARTY);
provided.push(ctx.capabilities.provide(PARTY, reader(), 'engine'));
ctx.capabilities.provide<Story>(
  STORY,
  story ?? unavailable(t.notYet),
  'engine',
);
`),
    );
    expect(named(graph, '@ss-link/engine-gen4')).toMatchObject({ gives: ['pokemon.party', 'pokemon.story'], reads: ['core.emulator', 'pokemon.party'] });
  });

  test('dar solo el motivo de que no esté no es darla, tampoco a varias a la vez', async () => {
    const graph = await read(
      engine(`ctx.capabilities.provide(REPEL, unavailable(t.notYet), 'engine');
for (const key of [PARTY, STORY] as Key<unknown>[]) ctx.capabilities.provide(key, unavailable(t.notYet), 'engine');
`),
    );
    expect(named(graph, '@ss-link/engine-gen4').gives).toEqual([]);
    expect(graph.warnings).toEqual([]);
  });

  test('una clave importada con otro nombre es la misma', async () => {
    const graph = await read(engine("import { PARTY as TEAM } from '@ss-link/family-pokemon';\nctx.capabilities.get(TEAM);\n"));
    expect(named(graph, '@ss-link/engine-gen4').reads).toEqual(['pokemon.party']);
  });

  test('lo que hacen los tests y las ayudas de prueba no cuenta', async () => {
    const graph = await read({
      ...base,
      'packages/engines/gen4/src/a.test.ts': 'ctx.capabilities.get(PARTY);\n',
      'packages/engines/gen4/src/testing/commands.ts': 'ctx.capabilities.get(STORY);\n',
    });
    expect(named(graph, '@ss-link/engine-gen4').reads).toEqual([]);
  });

  test('una clave que no se sabe cuál es se avisa, en vez de perderse', async () => {
    const graph = await read(engine("ctx.capabilities.provide(key, reader(), 'engine');\nctx.capabilities.get(LOST);\n"));
    expect(graph.warnings).toEqual([
      "packages/engines/gen4/src/index.ts: no se sabe qué clave es 'key'",
      "packages/engines/gen4/src/index.ts: no se sabe qué clave es 'LOST'",
    ]);
  });

  test('qué puertos pone en práctica cada adaptador', async () => {
    const graph = await read({
      ...base,
      'packages/adapters/libretro/package.json': pkg('@ss-link/adapter-libretro', ['@ss-link/core']),
      'packages/adapters/libretro/src/a.ts': "import type { Emulator } from '@ss-link/core';\nexport class Libretro implements Emulator, Other {\n}\n",
      'packages/adapters/proxy/package.json': pkg('@ss-link/adapter-proxy', ['@ss-link/core']),
      'packages/adapters/proxy/src/a.ts': "import type { Emulator } from '@ss-link/core';\nexport function proxy(port: Port): Emulator {\n}\n",
      'packages/adapters/user/package.json': pkg('@ss-link/adapter-user', ['@ss-link/core']),
      'packages/adapters/user/src/a.ts': "import type { Emulator } from '@ss-link/core';\nexport function use(emulator: Emulator): void {\n}\n",
    });
    expect(graph.packages.filter((p) => p.kind === 'adapter').map((p) => p.implements)).toEqual([['core.emulator'], ['core.emulator'], []]);
  });

  test('una app también puede poner en práctica un puerto, aunque sea con un tipo que lo amplía', async () => {
    const graph = await read({
      ...base,
      'packages/core/src/more.ts': 'export interface SavingEmulator extends Emulator {\n  save(): void;\n}\n',
      'apps/other/package.json': pkg('@ss-link/other', ['@ss-link/core']),
      'apps/other/src/a.ts': "import type { SavingEmulator } from '@ss-link/core';\nexport function own(): SavingEmulator {\n}\n",
    });
    expect(named(graph, '@ss-link/other').implements).toEqual(['core.emulator']);
  });
});

describe('contratos de red', () => {
  const contracts = async (files) => (await read({ ...base, ...files })).contracts;

  test('todo `wire.ts`, y lo que valida mensajes de otros jugadores aunque se llame de otra forma', async () => {
    const found = await contracts({
      'packages/engines/gen4/src/duo/wire.ts':
        '// Los paquetes del combate (ADR 0038): los del\n// juego.\n\n// Otra cosa.\nexport interface Packet {}\nexport type Kind = 1;\n',
      'packages/families/pokemon/src/wire/index.ts': 'export function parseWire(x: unknown): Wire | null {}\n',
      'packages/families/pokemon/src/chat.ts': '/** El chat. */\nexport function parseChat(text: string) {}\n',
      'packages/families/pokemon/src/numbers.ts': 'export function parseNumber(x: string) {}\n',
      'packages/families/pokemon/src/wire/wire.test.ts': '',
    });
    expect(found).toEqual([
      {
        package: '@ss-link/engine-gen4',
        file: 'packages/engines/gen4/src/duo/wire.ts',
        summary: 'Los paquetes del combate (ADR 0038): los del juego.',
        adrs: ['0038'],
        types: ['Packet', 'Kind'],
      },
      { package: '@ss-link/family-pokemon', file: 'packages/families/pokemon/src/chat.ts', summary: null, adrs: [], types: [] },
      { package: '@ss-link/family-pokemon', file: 'packages/families/pokemon/src/wire/index.ts', summary: null, adrs: [], types: [] },
    ]);
  });
});

describe('plugins', () => {
  const feature = { kind: 'feature', id: 'panel', name: 'Panel', requires: [{ id: 'pokemon.party' }], requiresPorts: [{ id: 'core.emulator' }], activate() {} };
  const files = {
    ...base,
    'packages/features/panel/package.json': pkg('@ss-link/feature-panel', ['@ss-link/core']),
    'packages/features/panel/src/logic/index.ts': 'export {};\n',
  };

  test('lo que declara cada uno', async () => {
    const graph = await read(files, async (p) => (p.kind === 'feature' ? [feature] : []));
    expect(graph.plugins).toEqual([
      { id: 'panel', kind: 'feature', name: 'Panel', package: '@ss-link/feature-panel', requires: ['pokemon.party'], requiresPorts: ['core.emulator'] },
    ]);
    expect(graph.keys.find((k) => k.id === 'core.emulator').type).toBe('port');
  });

  test('los juegos de un motor y las extensiones de una consola', async () => {
    const gen4 = { kind: 'engine', id: 'gen4', name: '4.ª', games: [{ id: 'hg', name: 'HeartGold' }], systemId: 'nds', familyId: 'pokemon' };
    const graph = await read(base, async (p) => (p.kind === 'engine' ? [gen4] : []));
    expect(graph.plugins).toHaveLength(1);
    expect(graph.plugins[0]).toMatchObject({ games: ['HeartGold'], requires: [], requiresPorts: [] });
  });

  test('un paquete de plugin sin ninguno se avisa', async () => {
    const graph = await read(files, async () => []);
    expect(graph.warnings).toContain('packages/features/panel: no se ha encontrado su plugin');
  });
});

describe('en este repositorio', () => {
  const real = readGraph(ROOT);

  test('se entiende todo: ningún plugin ni clave se queda sin leer', async () => {
    expect((await real).warnings).toEqual([]);
  });

  test('están todos los paquetes, y cada capa de plugins tiene los suyos', async () => {
    const graph = await real;
    expect(graph.packages.map((p) => p.dir).sort()).toEqual(
      listPackages(ROOT)
        .map((p) => p.dir)
        .sort(),
    );
    for (const p of graph.packages.filter((p) => ['system', 'family', 'engine', 'feature'].includes(p.kind))) {
      expect(
        graph.plugins.filter((x) => x.package === p.name),
        p.name,
      ).not.toEqual([]);
    }
  });

  test('lo que un plugin declara que necesita, su código lo lee', async () => {
    const graph = await real;
    for (const plugin of graph.plugins) {
      const { reads } = graph.packages.find((p) => p.name === plugin.package);
      expect(reads, plugin.id).toEqual(expect.arrayContaining([...plugin.requires, ...plugin.requiresPorts]));
    }
  });

  test('las entradas de prueba y de interfaz de un paquete no se cargan', async () => {
    const family = listPackages(ROOT).find((p) => p.kind === 'family');
    const loaded = [];
    await loadPlugins(ROOT, family, async (path) => (loaded.push(path), {}));
    expect(loaded).toEqual([join(ROOT, family.dir, 'src/index.ts')]);
  });
});
