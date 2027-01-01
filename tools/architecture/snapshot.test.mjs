import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { readGraph } from './graph.mjs';
import { differences, SNAPSHOT, snapshot } from './snapshot.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const pkg = (name, kind, more) => ({
  name,
  dir: name,
  kind,
  description: 'd',
  files: 3,
  lines: 90,
  testFiles: 1,
  gives: [],
  reads: [],
  implements: [],
  ...more,
});
const GRAPH = {
  layers: [
    { kind: 'core', may: [], level: 0 },
    { kind: 'feature', may: ['core', 'family'], level: 2 },
  ],
  packages: [
    pkg('core', 'core'),
    pkg('disk', 'adapter', { implements: ['core.storage'] }),
    pkg('app', 'app', { gives: ['core.storage'] }),
    pkg('team', 'feature', { reads: ['core.storage', 'party'] }),
  ],
  dependencies: [
    { from: 'team', to: 'core', files: 2, testFiles: 0 },
    { from: 'team', to: 'disk', files: 0, testFiles: 1 },
  ],
  keys: [
    { id: 'core.storage', constant: 'STORAGE', package: 'core', description: 'd', type: 'port' },
    { id: 'party', constant: 'PARTY', package: 'core', description: null, type: 'capability' },
  ],
  plugins: [{ id: 'team', kind: 'feature', name: 'Equipo', package: 'team', requires: ['party'], requiresPorts: [] }],
  contracts: [{ package: 'team', file: 'team/src/wire.ts', summary: 's', adrs: [], types: ['Hi'] }],
  warnings: [],
};
const facts = (graph) =>
  snapshot(graph)
    .split('\n')
    .filter((l) => l && !l.startsWith('#'));

describe('snapshot', () => {
  test('dice, un dato por línea, las capas, los paquetes, lo que importan, lo que dan y piden, y los formatos de red', () => {
    expect(facts(GRAPH)).toEqual([
      'capa core: no importa nada',
      'capa feature: puede importar core, family',
      'paquete app: app',
      'paquete core: core',
      'paquete disk: adapter',
      'paquete team: feature',
      'team importa core',
      'capacidad party: core',
      'puerto core.storage: core',
      'app da core.storage',
      'disk pone en práctica core.storage',
      'team necesita party',
      'team usa si está core.storage',
      'formato de red team/src/wire.ts',
    ]);
  });

  test('no cambia con lo que no es arquitectura: líneas, archivos, textos y tests', () => {
    const same = {
      ...GRAPH,
      packages: GRAPH.packages.map((p) => ({ ...p, description: 'otra', files: 9, lines: 900, testFiles: 4 })).reverse(),
      dependencies: GRAPH.dependencies.map((d) => ({ ...d, files: d.files * 5, testFiles: 7 })),
      keys: GRAPH.keys.map((k) => ({ ...k, description: 'otra' })).reverse(),
    };
    expect(snapshot(same)).toBe(snapshot(GRAPH));
  });
});

describe('differences', () => {
  test('dice qué líneas entran y cuáles salen, sin contar los comentarios ni el fin de línea de Windows', () => {
    expect(differences('# a\r\nuno\r\ndos\r\n', '# b\ndos\ntres\n')).toEqual({ added: ['tres'], removed: ['uno'] });
    expect(differences('# a\nuno\n', 'uno\n')).toEqual({ added: [], removed: [] });
  });
});

test('la foto de este repositorio está al día', async () => {
  const now = snapshot(await readGraph(ROOT));
  expect(
    differences(readFileSync(SNAPSHOT, 'utf8'), now),
    'Este cambio toca la arquitectura. Lanza `pnpm architecture`, mira en la página que es lo que querías y mete en el commit tools/architecture/snapshot.txt (cómo, en tools/architecture/CLAUDE.md).',
  ).toEqual({ added: [], removed: [] });
});
