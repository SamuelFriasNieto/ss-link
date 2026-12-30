// Comprueba las reglas de capas sobre los package.json y los import de cada paquete.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { ALLOWED_DEPS, DOM_MODULES, LAYOUT, PLATFORM_MODULES, allows, testingOnly, testingSource } from './rules.mjs';

export const slash = (p) => p.replaceAll('\\', '/');
const SOURCE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
export const TEST = /(\.test\.[a-z]+$|(^|\/)(test|fixtures)\/)/;
const SPECIFIERS = [
  /(?:^|[\s;])(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]/g,
  /(?:^|[\s;])import\s*['"]([^'"]+)['"]/g,
  /import\(\s*['"]([^'"]+)['"]\s*\)/g,
  /require\(\s*['"]([^'"]+)['"]\s*\)/g,
];

/** Capa de un paquete según su carpeta, o null si no es un paquete de capa. */
export function kindOf(pkgDir) {
  const rel = slash(pkgDir).replace(/\/$/, '');
  return LAYOUT.find((l) => l.pattern.test(rel))?.kind ?? null;
}

export function listPackages(root) {
  const dirs = ['packages/core'];
  for (const group of ['packages/systems', 'packages/families', 'packages/engines', 'packages/features', 'packages/adapters', 'apps']) {
    const abs = join(root, group);
    if (existsSync(abs)) for (const d of readdirSync(abs)) dirs.push(`${group}/${d}`);
  }
  return dirs
    .filter((d) => existsSync(join(root, d, 'package.json')))
    .map((dir) => {
      const json = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'));
      const deps = { ...json.dependencies, ...json.devDependencies, ...json.peerDependencies };
      return { dir, kind: kindOf(dir), name: json.name, deps: Object.keys(deps).filter((d) => d.startsWith('@ss-link/')) };
    });
}

export function sourceFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(full);
    return SOURCE.test(name) ? [full] : [];
  });
}

export function specifiers(code) {
  const found = [];
  for (const re of SPECIFIERS) for (const m of code.matchAll(re)) found.push({ spec: m[1], index: m.index });
  return found.sort((a, b) => a.index - b.index).map((f) => f.spec);
}

const isPlatform = (s) =>
  s.startsWith('node:') || builtinModules.includes(s.split('/')[0]) || PLATFORM_MODULES.some((m) => s === m || s.startsWith(`${m}/`));
const isDom = (s) => DOM_MODULES.some((m) => s === m || s.startsWith(`${m}/`));
export const packageName = (s) => s.split('/').slice(0, 2).join('/');
/** `@ss-link/x/ui` (o algo dentro): la interfaz de un paquete, que es React. */
const isUiEntry = (s) => s.split('/')[2] === 'ui';
const DOM_MESSAGE = (spec) => `'${spec}' es de interfaz: solo apps y src/ui/ de una funcionalidad o de una familia`;

/** Todas las violaciones de las reglas de capas del repositorio en `root`. */
export function checkRepo(root) {
  const packages = listPackages(root);
  const kindByName = new Map(packages.map((p) => [p.name, p.kind]));
  const violations = [];

  for (const p of packages) {
    for (const dep of p.deps) {
      const depKind = kindByName.get(dep);
      if (depKind && !ALLOWED_DEPS[p.kind].includes(depKind)) {
        violations.push({ file: `${p.dir}/package.json`, rule: 'dependency', message: `${p.name} (${p.kind}) no puede depender de ${dep} (${depKind})` });
      }
    }

    const pkgRoot = resolve(root, p.dir);
    for (const file of sourceFiles(join(pkgRoot, 'src'))) {
      const rel = slash(relative(pkgRoot, file));
      const where = `${p.dir}/${rel}`;
      const isTest = TEST.test(rel);
      const may = allows(p.kind, rel);
      for (const spec of specifiers(readFileSync(file, 'utf8'))) {
        if (spec.startsWith('.')) {
          const target = slash(relative(pkgRoot, resolve(file, '..', spec)));
          if (!isTest && !testingSource(p.kind, rel) && testingSource(p.kind, target)) {
            violations.push({ file: where, rule: 'testing', message: 'El código de la app no puede cargar las ayudas de prueba' });
          }
          if (target.startsWith('..')) violations.push({ file: where, rule: 'escape', message: `'${spec}' sale del paquete ${p.name}` });
        } else if (spec.startsWith('@ss-link/')) {
          const name = packageName(spec);
          if (!isTest && testingOnly(kindByName.get(name), spec)) {
            violations.push({ file: where, rule: 'testing', message: `Solo tools/ y los tests pueden importar ${spec}` });
          }
          if (name !== p.name && !p.deps.includes(name)) {
            violations.push({ file: where, rule: 'undeclared', message: `importa ${name} sin declararlo en package.json` });
          }
          // La interfaz de otro paquete (`@ss-link/x/ui`) es React: cuenta como DOM (ADR 0052).
          if (!isTest && isUiEntry(spec) && !may.dom) {
            violations.push({ file: where, rule: 'dom', message: DOM_MESSAGE(spec) });
          }
        } else if (!isTest && isPlatform(spec) && !may.platform) {
          violations.push({ file: where, rule: 'platform', message: `'${spec}' es de plataforma: solo adaptadores, apps y src/desktop/ de una funcionalidad` });
        } else if (!isTest && isDom(spec) && !may.dom) {
          violations.push({ file: where, rule: 'dom', message: DOM_MESSAGE(spec) });
        }
      }
    }
  }
  return violations;
}
