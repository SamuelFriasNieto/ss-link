import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { formatFiles } from '../harness/format.mjs';
import { checkRepo } from '../layers/check.mjs';
import { scaffoldFeature } from './feature.mjs';
import { languageOf, versionFromRom } from './version.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const roots = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

/** Copia mínima del repositorio real: el núcleo y los archivos de la app que el andamiaje modifica. */
function miniRepo() {
  const root = mkdtempSync(join(tmpdir(), 'sslink-scaffold-'));
  roots.push(root);
  for (const f of ['packages/core/package.json', 'apps/desktop/package.json', 'apps/desktop/src/plugins.ts', 'apps/desktop/src/renderer/features.ts']) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    cpSync(join(REPO, f), join(root, f));
  }
  writeFileSync(join(root, 'packages/core/src.ts'), '');
  return root;
}

describe('scaffoldFeature', () => {
  test('crea el paquete con logic, ui, mensajes, test y CLAUDE.md, y lo registra en la app', () => {
    const root = miniRepo();
    const created = scaffoldFeature(root, 'contador', { desktop: false });
    for (const f of [
      'package.json',
      'tsconfig.json',
      'CLAUDE.md',
      'src/messages.ts',
      'src/logic/index.ts',
      'src/logic/index.test.ts',
      'src/ui/Contador.tsx',
      'src/texts/index.ts',
      'src/texts/es.ts',
      'src/texts/en.ts',
      'src/texts/pt-BR.ts',
      'src/texts/fr.ts',
    ]) {
      expect(created).toContain(`packages/features/contador/${f}`);
      expect(existsSync(join(root, 'packages/features/contador', f))).toBe(true);
    }
    expect(existsSync(join(root, 'packages/features/contador/src/desktop'))).toBe(false);
    expect(readFileSync(join(root, 'packages/features/contador/src/texts/index.ts'), 'utf8')).toContain("= { es, en, 'pt-BR': ptBR, fr };"); // si falta un idioma, no compila
    expect(JSON.parse(readFileSync(join(root, 'packages/features/contador/package.json'), 'utf8')).name).toBe('@ss-link/feature-contador');
    expect(readFileSync(join(root, 'apps/desktop/src/plugins.ts'), 'utf8')).toMatch(
      /import \{ contadorLogic \} from '@ss-link\/feature-contador\/logic';[\s\S]*features: \[[^\]]*contadorLogic/,
    );
    expect(readFileSync(join(root, 'apps/desktop/src/renderer/features.ts'), 'utf8')).toMatch(
      /import \{ Contador \} from '@ss-link\/feature-contador\/ui';[\s\S]*contador: Contador as FeatureUi/,
    );
    expect(JSON.parse(readFileSync(join(root, 'apps/desktop/package.json'), 'utf8')).dependencies['@ss-link/feature-contador']).toBe('workspace:*');
  });

  test('no deja un hueco si la lista de plugins va en varias líneas y acaba en coma', () => {
    const root = miniRepo();
    const path = join(root, 'apps/desktop/src/plugins.ts');
    writeFileSync(path, readFileSync(path, 'utf8').replace(/features: \[[^\]]*\]/, 'features: [\n    unoLogic,\n    dosLogic,\n  ]'));
    scaffoldFeature(root, 'contador', { desktop: false });
    const list = readFileSync(path, 'utf8').match(/features: \[([^\]]*)\]/)?.[1] ?? '';
    expect(list.split(',').map((name) => name.trim())).toEqual(['unoLogic', 'dosLogic', 'contadorLogic']);
  });

  test.each([
    ['vacía en una línea', '{};', ['contador']],
    ['vacía en dos líneas', '{\n};', ['contador']],
    ['con otra dentro', "{\n  'otra': Otra as FeatureUi,\n};", ['otra', 'contador']],
  ])('registra la interfaz en `features` y no en otra lista: %s', (_name, before, ids) => {
    const root = miniRepo();
    const path = join(root, 'apps/desktop/src/renderer/features.ts');
    const declaration = /(export const features: Record<string, FeatureUi> = )(\{[^}]*\};)/;
    writeFileSync(
      path,
      readFileSync(path, 'utf8').replace(declaration, (_m, start) => start + before),
    );
    scaffoldFeature(root, 'contador', { desktop: false });
    const text = readFileSync(path, 'utf8');
    const entries = text.match(declaration)?.[2] ?? '';
    expect(Array.from(entries.matchAll(/(\w+): \w+ as FeatureUi,/g), (m) => m[1])).toEqual(ids);
    expect(text.match(/contador: Contador/g)).toHaveLength(1);
  });

  // La app solo pinta las interfaces que tienen sitio en la columna (apps/desktop/src/renderer/features.ts).
  test('pone la interfaz nueva en la columna, justo antes de la sala', () => {
    const root = miniRepo();
    scaffoldFeature(root, 'contador', { desktop: false });
    const features = readFileSync(join(root, 'apps/desktop/src/renderer/features.ts'), 'utf8');
    const column = features.match(/export const COLUMN: readonly string\[\] = \[([^\]]*)\]/)?.[1] ?? '';
    expect(column).toMatch(/'contador', 'room'$/);
  });

  test('caben muchas: la columna y las listas siguen valiendo cuando ya no caben en una línea', () => {
    const root = miniRepo();
    const ids = ['uno', 'dos', 'tres'].map((n) => `panel-de-prueba-con-un-nombre-largo-para-llenar-la-linea-${n}`);
    for (const id of ids) scaffoldFeature(root, id, { desktop: false });
    const features = readFileSync(join(root, 'apps/desktop/src/renderer/features.ts'), 'utf8');
    const column = features.match(/export const COLUMN: readonly string\[\] = \[([^\]]*)\]/)?.[1] ?? '';
    expect(column).toContain('\n');
    expect(Array.from(column.matchAll(/'([^']+)'/g), (m) => m[1])).toEqual(['here', ...ids, 'room']);
    const own = features.match(/export const features: Record<string, FeatureUi> = \{([^}]*)\}/)?.[1] ?? '';
    expect(Array.from(own.matchAll(/'([^']+)':/g), (m) => m[1])).toEqual(ids);
  });

  test('lo que escribe ya está formateado: format:check no se queja', () => {
    const root = miniRepo();
    const created = scaffoldFeature(root, 'estado-discord', { desktop: true });
    const written = [...created, 'apps/desktop/src/plugins.ts', 'apps/desktop/src/renderer/features.ts'];
    const before = written.map((f) => readFileSync(join(root, f), 'utf8'));
    expect(formatFiles(root, written).ok).toBe(true);
    expect(written.map((f) => readFileSync(join(root, f), 'utf8'))).toEqual(before);
  });

  test('si no encuentra dónde poner la interfaz en la columna, lo dice en vez de dejarla sin sitio', () => {
    const root = miniRepo();
    const path = join(root, 'apps/desktop/src/renderer/features.ts');
    writeFileSync(path, readFileSync(path, 'utf8').replace(/export const COLUMN[^\n]*\n/, ''));
    expect(() => scaffoldFeature(root, 'contador', { desktop: false })).toThrow(/COLUMN/);
  });

  test('lo que genera cumple las reglas de capas', () => {
    const root = miniRepo();
    scaffoldFeature(root, 'estado-discord', { desktop: true });
    const desktop = readFileSync(join(root, 'packages/features/estado-discord/src/desktop/index.ts'), 'utf8');
    // ADR 0007: el puerto propio se define en src/logic y su adaptador se registra en el proceso del motor
    expect(desktop).toMatch(/src\/logic/);
    expect(desktop).toMatch(/apps\/desktop\/src\/engine\/host\.ts/);
    expect(checkRepo(root)).toEqual([]);
  });

  test('rechaza ids inválidos o que ya existen', () => {
    const root = miniRepo();
    expect(() => scaffoldFeature(root, 'Con Espacios', { desktop: false })).toThrow(/id/);
    scaffoldFeature(root, 'contador', { desktop: false });
    expect(() => scaffoldFeature(root, 'contador', { desktop: false })).toThrow(/existe/);
  });
});

describe('versionFromRom', () => {
  function rom(code) {
    const r = new Uint8Array(0x200);
    r.set(
      [...'POKEMON SS'].map((c) => c.charCodeAt(0)),
      0,
    );
    r.set(
      [...code].map((c) => c.charCodeAt(0)),
      0x0c,
    );
    return r;
  }

  test('saca la huella, el código y el idioma de la ROM, con las direcciones por rellenar', async () => {
    const v = await versionFromRom(rom('IPGS'), 'Pokémon Edición Plata SoulSilver (España)');
    expect(v).toMatchObject({
      id: 'pokemon-edicion-plata-soulsilver-espana',
      gameCode: 'IPGS',
      language: 'es',
      saveBlockPointer: '',
      saveBlock: { party: '', location: '' },
    });
    expect(v.sha1).toMatch(/^[0-9a-f]{40}$/);
  });

  test('idioma por la letra de región', () => {
    expect(['IPGS', 'IPGE', 'IPGF', 'IPGD', 'IPGI', 'IPGK', 'IPGJ', 'IPGP', 'IPGX'].map(languageOf)).toEqual([
      'es',
      'en',
      'fr',
      'de',
      'it',
      'ko',
      'ja',
      'en',
      'desconocido',
    ]);
  });

  test('una ROM sin cabecera válida da un error claro', async () => {
    await expect(versionFromRom(new Uint8Array(16), 'x')).rejects.toThrow(/cabecera/);
  });
});
