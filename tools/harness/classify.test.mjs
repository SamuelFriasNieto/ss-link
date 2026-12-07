import { describe, expect, test } from 'vitest';
import { classifyChange } from './classify.mjs';

const change = (path, added, removed = 0, status = 'M') => ({ path, added, removed, status });

describe('classifyChange', () => {
  test('un README pequeño no necesita revisión', () => {
    expect(classifyChange([change('README.md', 3)]).needsReview).toBe(false);
  });

  test('50 líneas de código en una funcionalidad necesitan revisión', () => {
    expect(classifyChange([change('packages/features/status-panel/src/logic/index.ts', 40, 10)]).needsReview).toBe(true);
  });

  test('2 líneas en el núcleo necesitan revisión (contrato)', () => {
    const r = classifyChange([change('packages/core/src/ports.ts', 1, 1)]);
    expect(r.needsReview).toBe(true);
    expect(r.reason).toMatch(/contrato/);
  });

  test('los tests no cuentan como líneas de código', () => {
    expect(classifyChange([change('packages/x/src/a.ts', 15), change('packages/x/src/a.test.ts', 90, 0, 'A')]).needsReview).toBe(false);
  });

  test('un paquete nuevo necesita revisión', () => {
    expect(classifyChange([change('packages/features/nueva/package.json', 10, 0, 'A')]).needsReview).toBe(true);
  });

  test('las capacidades y el formato de red de una familia son contrato', () => {
    expect(classifyChange([change('packages/families/pokemon/src/capabilities.ts', 1)]).needsReview).toBe(true);
    expect(classifyChange([change('packages/families/pokemon/src/wire/index.ts', 1)]).needsReview).toBe(true);
  });

  test('las reglas de capas son contrato', () => {
    expect(classifyChange([change('tools/layers/rules.mjs', 1)]).needsReview).toBe(true);
  });

  test('se suman las líneas de todos los archivos', () => {
    expect(classifyChange([change('packages/x/src/a.ts', 10), change('packages/x/src/b.ts', 10)]).needsReview).toBe(true);
  });

  test('docs, lockfile y fixtures no cuentan', () => {
    const r = classifyChange([change('docs/adr/0013-x.md', 200), change('pnpm-lock.yaml', 500), change('tools/layers/fixtures/a/src/x.ts', 40)]);
    expect(r.needsReview).toBe(false);
  });

  test('sin cambios no hay revisión', () => {
    expect(classifyChange([]).needsReview).toBe(false);
  });
});
