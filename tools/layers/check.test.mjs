import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { checkRepo, kindOf } from './check.mjs';

const roots = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

/** Monta un mini-repositorio temporal. `files`: ruta → contenido (objeto = JSON). */
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'sslink-layers-'));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return root;
}

const pkg = (name, deps = {}) => ({ name, version: '0.0.0', dependencies: deps });
const base = {
  'packages/core/package.json': pkg('@ss-link/core'),
  'packages/core/src/index.ts': 'export const x = 1;\n',
  'packages/families/pokemon/package.json': pkg('@ss-link/family-pokemon', { '@ss-link/core': 'workspace:*' }),
  'packages/families/pokemon/src/index.ts': "import { x } from '@ss-link/core';\nexport const y = x;\n",
  'packages/engines/hgss/package.json': pkg('@ss-link/engine-hgss', { '@ss-link/core': 'workspace:*', '@ss-link/family-pokemon': 'workspace:*' }),
  'packages/engines/hgss/src/index.ts': "import { y } from '@ss-link/family-pokemon';\nexport const z = y;\n",
};
const rules = (violations) => violations.map((v) => v.rule);

describe('kindOf', () => {
  test('reconoce cada capa por su ruta', () => {
    expect(kindOf('packages/core')).toBe('core');
    expect(kindOf('packages/systems/nds')).toBe('system');
    expect(kindOf('packages/families/pokemon')).toBe('family');
    expect(kindOf('packages/features/status-panel')).toBe('feature');
    expect(kindOf('packages/adapters/storage-fs')).toBe('adapter');
    expect(kindOf('apps/desktop')).toBe('app');
    expect(kindOf('tools')).toBeNull();
  });

  test('acepta rutas de Windows', () => {
    expect(kindOf('packages\\engines\\pokemon-hgss')).toBe('engine');
  });
});

describe('checkRepo', () => {
  test('un repositorio que cumple las reglas no tiene violaciones', () => {
    expect(checkRepo(repo(base))).toEqual([]);
  });

  test('una funcionalidad no puede depender de un motor', () => {
    const root = repo({
      ...base,
      'packages/features/panel/package.json': pkg('@ss-link/feature-panel', { '@ss-link/engine-hgss': 'workspace:*' }),
      'packages/features/panel/src/logic/index.ts': 'export {};\n',
    });
    expect(rules(checkRepo(root))).toEqual(['dependency']);
  });

  test('una funcionalidad no puede depender de otra funcionalidad', () => {
    const root = repo({
      ...base,
      'packages/features/a/package.json': pkg('@ss-link/feature-a', { '@ss-link/feature-b': 'workspace:*' }),
      'packages/features/a/src/logic/index.ts': 'export {};\n',
      'packages/features/b/package.json': pkg('@ss-link/feature-b'),
      'packages/features/b/src/logic/index.ts': 'export {};\n',
    });
    expect(rules(checkRepo(root))).toEqual(['dependency']);
  });

  test('el núcleo no puede usar Node', () => {
    const root = repo({ ...base, 'packages/core/src/index.ts': "import { readFileSync } from 'node:fs';\nexport const x = readFileSync;\n" });
    expect(rules(checkRepo(root))).toEqual(['platform']);
  });

  test('una familia no puede usar koffi', () => {
    const root = repo({ ...base, 'packages/families/pokemon/src/ffi.ts': "import koffi from 'koffi';\nexport const k = koffi;\n" });
    expect(rules(checkRepo(root))).toEqual(['platform']);
  });

  test('la entrada desktop de una funcionalidad sí puede usar Electron', () => {
    const root = repo({
      ...base,
      'packages/features/discord/package.json': pkg('@ss-link/feature-discord', { '@ss-link/core': 'workspace:*' }),
      'packages/features/discord/src/desktop/index.ts': "import { app } from 'electron';\nexport const a = app;\n",
    });
    expect(checkRepo(root)).toEqual([]);
  });

  test('la lógica de una funcionalidad no puede usar React', () => {
    const root = repo({
      ...base,
      'packages/features/panel/package.json': pkg('@ss-link/feature-panel', { '@ss-link/core': 'workspace:*' }),
      'packages/features/panel/src/logic/index.ts': "import { useState } from 'react';\nexport const s = useState;\n",
    });
    expect(rules(checkRepo(root))).toEqual(['dom']);
  });

  test('la interfaz de una funcionalidad sí puede usar React', () => {
    const root = repo({
      ...base,
      'packages/features/panel/package.json': pkg('@ss-link/feature-panel', { '@ss-link/core': 'workspace:*' }),
      'packages/features/panel/src/ui/Panel.tsx': "import { useState } from 'react';\nexport const s = useState;\n",
    });
    expect(checkRepo(root)).toEqual([]);
  });

  test('una importación relativa no puede salir del paquete', () => {
    const root = repo({ ...base, 'packages/engines/hgss/src/index.ts': "import { x } from '../../../core/src/index';\nexport const z = x;\n" });
    expect(rules(checkRepo(root))).toEqual(['escape']);
  });

  test('no se puede importar un paquete del repositorio sin declararlo', () => {
    const root = repo({ ...base, 'packages/families/pokemon/src/index.ts': "import { z } from '@ss-link/engine-hgss';\nexport const y = z;\n" });
    expect(rules(checkRepo(root))).toEqual(['undeclared']);
  });

  test('los tests pueden usar Node aunque el paquete no', () => {
    const root = repo({ ...base, 'packages/core/src/index.test.ts': "import { readFileSync } from 'node:fs';\nexport const r = readFileSync;\n" });
    expect(checkRepo(root)).toEqual([]);
  });

  test('detecta import dinámico, require y export from', () => {
    const root = repo({
      ...base,
      'packages/core/src/a.ts': "export const a = () => import('node:fs');\n",
      'packages/core/src/b.ts': "const b = require('electron');\nexport { b };\n",
      'packages/core/src/c.ts': "export { join } from 'node:path';\n",
    });
    expect(rules(checkRepo(root))).toEqual(['platform', 'platform', 'platform']);
  });
});
