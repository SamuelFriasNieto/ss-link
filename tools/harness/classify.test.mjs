import { describe, expect, test } from 'vitest';
import { classifyChange, isHarnessPath } from './classify.mjs';

const change = (path, added, removed = 0, status = 'M') => ({ path, added, removed, status });
const level = (changes) => classifyChange(changes).level;

describe('classifyChange: qué revisión necesita un cambio (ADR 0034)', () => {
  test('un README pequeño no necesita revisión', () => {
    expect(level([change('README.md', 3)])).toBe('none');
  });

  test('menos de 20 líneas de código no necesitan revisión', () => {
    expect(level([change('packages/x/src/a.ts', 15)])).toBe('none');
  });

  test('50 líneas de código en una funcionalidad piden la revisión ligera', () => {
    const r = classifyChange([change('packages/features/status-panel/src/logic/index.ts', 40, 10)]);
    expect(r.level).toBe('light');
    expect(r.reason).toMatch(/50 líneas/);
  });

  test('2 líneas en el núcleo piden la revisión completa (contrato)', () => {
    const r = classifyChange([change('packages/core/src/ports.ts', 1, 1)]);
    expect(r.level).toBe('full');
    expect(r.reason).toMatch(/contrato/);
  });

  test('los tests no cuentan como líneas de código', () => {
    expect(level([change('packages/x/src/a.ts', 15), change('packages/x/src/a.test.ts', 90, 0, 'A')])).toBe('none');
  });

  test('un paquete nuevo pide la revisión completa', () => {
    expect(level([change('packages/features/nueva/package.json', 10, 0, 'A')])).toBe('full');
  });

  test('las capacidades y el formato de red de una familia son contrato', () => {
    expect(level([change('packages/families/pokemon/src/capabilities.ts', 1)])).toBe('full');
    expect(level([change('packages/families/pokemon/src/wire/index.ts', 1)])).toBe('full');
  });

  test('todo formato de red es contrato, esté donde esté', () => {
    for (const path of [
      'packages/adapters/network-websocket/src/protocol.ts',
      'apps/rooms-server/src/room.ts',
      'packages/features/friend-panel/src/logic/duo/wire.ts',
      'packages/features/friend-panel/src/logic/state.ts',
      'packages/features/friends-on-map/src/logic/index.ts',
      'apps/desktop/src/renderer/room-chat.ts',
    ]) {
      expect(level([change(path, 1)]), path).toBe('full');
    }
  });

  test('el adaptador que escribe la partida guardada pide la revisión completa', () => {
    expect(level([change('packages/adapters/storage-fs/src/index.ts', 2)])).toBe('full');
  });

  test('las reglas de capas son harness', () => {
    expect(level([change('tools/layers/rules.mjs', 1)])).toBe('full');
  });

  test('el propio harness siempre pide la revisión completa, aunque sea una línea, un test o un .md', () => {
    for (const path of [
      'tools/harness/classify.mjs',
      'tools/harness/gate.test.mjs',
      'tools/layers/check.mjs',
      'tools/release/next.mjs',
      'tools/agentes/orquestador.mjs',
      'tools/agentes/prompt.md',
      '.claude/settings.json',
      '.claude/agents/revisor.md',
      '.claude/skills/adr/SKILL.md',
      '.github/workflows/ci.yml',
      'package.json',
      'CLAUDE.md',
      'eslint.config.mjs',
      'tsconfig.base.json',
    ]) {
      const r = classifyChange([change(path, 1)]);
      expect(r.level, path).toBe('full');
      expect(r.reason).toMatch(/harness/);
    }
  });

  test('el CLAUDE.md de un paquete o una versión de dependencia en un paquete siguen siendo minúsculos', () => {
    expect(level([change('packages/core/CLAUDE.md', 3)])).toBe('none');
    expect(level([change('apps/desktop/package.json', 1, 1)])).toBe('none');
  });

  test('se suman las líneas de todos los archivos', () => {
    expect(level([change('packages/x/src/a.ts', 10), change('packages/x/src/b.ts', 10)])).toBe('light');
  });

  test('un cambio solo de interfaz de menos de 80 líneas no necesita revisión', () => {
    const ui = [
      change('packages/features/x/src/ui/Panel.tsx', 40, 10),
      change('apps/desktop/src/renderer/Toolbar.tsx', 10),
      change('apps/desktop/src/renderer/style.css', 15),
    ];
    const r = classifyChange(ui);
    expect(r.level).toBe('none');
    expect(r.reason).toMatch(/interfaz/);
  });

  test('un cambio de interfaz de 80 líneas o más pide la revisión ligera', () => {
    expect(level([change('packages/features/x/src/ui/Panel.tsx', 80)])).toBe('light');
  });

  test('la lógica de la ventana no es interfaz: no se ve al probar la app', () => {
    expect(level([change('apps/desktop/src/renderer/sound-queue.ts', 30)])).toBe('light');
  });

  test('interfaz y lógica juntas cuentan como código corriente', () => {
    expect(level([change('packages/features/x/src/ui/Panel.tsx', 10), change('packages/features/x/src/logic/index.ts', 15)])).toBe('light');
  });

  test('docs, lockfile y fixtures no cuentan', () => {
    expect(level([change('docs/adr/0013-x.md', 200), change('pnpm-lock.yaml', 500), change('packages/families/pokemon/fixtures/party.ts', 40)])).toBe('none');
  });

  test('sin cambios no hay revisión', () => {
    expect(level([])).toBe('none');
  });
});

describe('isHarnessPath: lo que un PR de agente no puede unir solo (ADR 0045)', () => {
  test('reconoce las rutas del harness, también con barras de Windows', () => {
    expect(isHarnessPath('tools/agentes/orquestador.mjs')).toBe(true);
    expect(isHarnessPath('.claude\\settings.json')).toBe(true);
    expect(isHarnessPath('CLAUDE.md')).toBe(true);
    expect(isHarnessPath('packages/features/x/CLAUDE.md')).toBe(false);
    expect(isHarnessPath('packages/core/src/ports.ts')).toBe(false);
  });
});
