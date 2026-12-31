// La arquitectura, sacada del código cada vez que se pide: los paquetes y quién usa a quién, qué capacidades y puertos da y
// pide cada uno, sus plugins y los formatos de red. Aquí no se escribe nada a mano: si algo cambia de sitio, el mapa cambia
// con ello. Lo que el código no cuenta (medidas, deuda) está en `notes.json`.
//
// Lo que un plugin declara (`requires`, `requiresPorts`…) se lee del propio plugin, cargándolo. Lo que hace al activarse
// (`capabilities.provide`, `ports.get`…) se busca en el texto, como hace `tools/layers`; si ahí aparece algo que no se
// entiende, va a `warnings`, y un test exige que en este repositorio no haya ninguno.
import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { listPackages, packageName, slash, sourceFiles, specifiers, TEST } from '../layers/check.mjs';
import { ALLOWED_DEPS, allows, LAYOUT } from '../layers/rules.mjs';

/** Las capas cuyos paquetes son plugins (`plugin.ts`, en el núcleo). */
const PLUGIN_KINDS = ['system', 'family', 'engine', 'feature'];
/** Las ayudas de prueba de un paquete (`src/testing.ts`, `src/testing/`…): no son parte de la app. */
const HELPERS = /(^|\/)testing([./]|$)/;

const unique = (list) => [...new Set(list)].sort();
const byText = (of) => (a, b) => (of(a) < of(b) ? -1 : of(a) > of(b) ? 1 : 0);

/** Las capas, de sus reglas: qué puede usar cada una, y su piso, lo lejos que queda del núcleo. */
export function layers() {
  const level = (kind) => 1 + Math.max(-1, ...ALLOWED_DEPS[kind].map(level));
  return LAYOUT.map(({ kind }) => ({ kind, may: ALLOWED_DEPS[kind], level: level(kind) }));
}

/** El código de un paquete. `test`: también las ayudas de prueba. */
function readSources(root, dir) {
  const base = resolve(root, dir);
  return sourceFiles(join(base, 'src')).map((path) => {
    const rel = slash(relative(base, path));
    return { file: `${dir}/${rel}`, rel, code: readFileSync(path, 'utf8'), test: TEST.test(rel) || HELPERS.test(rel) };
  });
}

// ---- Comentarios

/** El texto de un comentario, seguido y sin sus marcas. */
const plain = (comment) =>
  comment
    .replace(/^\s*(?:\/\*\*|\/\/|\*(?!\/))|\*\/\s*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
const firstSentence = (text) => text.replace(/\s*\(ADR[^)]*\)|^ADR \d{4}\.\s*/g, '').match(/^.*?\.(?=\s|$)/)?.[0] ?? text;
const DOC = String.raw`(\/\*\*(?:(?!\*\/)[\s\S])*\*\/)\s*`;

/** Lo que dice de un tipo el comentario que lleva encima. */
const docOf = (code, type) => (/^\w+$/.test(type) ? code.match(new RegExp(String.raw`${DOC}export (?:interface|type) ${type}\b`))?.[1] : undefined);

/** El primer párrafo del comentario con el que empieza un archivo. */
const headerOf = (code) => code.match(/^(?:\/\/ ?\S.*\r?\n)+/)?.[0];

// ---- Capacidades y puertos

const KEYS = new RegExp(String.raw`(?:${DOC})?export const (\w+)\s*=\s*defineKey<([^(]+)>\(\s*['"]([^'"]+)['"]\s*\)`, 'g');
/** `capabilities.get(X)`, `ports.set(X, …)`, `capabilities.provide<T>(X, unavailable(…` */
const CALLS = /\b(capabilities|ports)\s*\??\.\s*(get|set|provide)\s*(?:<[^()]*>)?\(\s*(\w+)\s*[,)]\s*(unavailable\()?/g;

function findKeys(packages) {
  return packages.flatMap((p) =>
    p.sources
      .filter((s) => !s.test)
      .flatMap(({ code }) =>
        [...code.matchAll(KEYS)].map(([, doc, constant, type, id]) => {
          const comment = docOf(code, type.trim()) ?? doc;
          return { id, constant, package: p.name, valueType: type.trim(), description: comment ? firstSentence(plain(comment)) : null };
        }),
      ),
  );
}

/** Lo que el código de un paquete hace con los registros de capacidades y de puertos. */
function registryUse(p, keys, warnings) {
  const use = { gives: [], reads: [], ports: [] };
  for (const { file, code } of p.sources.filter((s) => !s.test)) {
    const alias = new Map([...code.matchAll(/\b(\w+)\s+as\s+(\w+)\b/g)].map(([, name, as]) => [as, name]));
    for (const [, registry, verb, name, reason] of code.matchAll(CALLS)) {
      // Dar solo el motivo de que no esté no es darla (ADR 0009).
      if (verb === 'provide' && reason) continue;
      const key = keys.find((k) => k.constant === name) ?? keys.find((k) => k.constant === alias.get(name));
      if (!key) {
        // El núcleo es quien lleva los registros: recorre las claves sin saber cuáles son.
        if (p.kind !== 'core') warnings.push(`${file}: no se sabe qué clave es '${name}'`);
        continue;
      }
      use[verb === 'get' ? 'reads' : 'gives'].push(key.id);
      if (registry === 'ports') use.ports.push(key.id);
    }
  }
  return use;
}

/** Los puertos que pone en práctica un adaptador o una app: una clase que los implementa o una función que los devuelve. */
function implemented(p, keys, packages) {
  if (!['adapter', 'app'].includes(p.kind)) return [];
  const code = p.sources
    .filter((s) => !s.test)
    .map((s) => s.code)
    .join('\n');
  const all = packages.flatMap((x) => x.sources.filter((s) => !s.test).map((s) => s.code)).join('\n');
  /** El tipo de la clave y los que lo amplían: `RomFile` vale para `ROM`, que es un `RomReader`. */
  const typesOf = (type) => [type, ...[...all.matchAll(new RegExp(String.raw`\binterface (\w+) extends [^{]*\b${type}\b`, 'g'))].map((m) => m[1])].join('|');
  return keys
    .filter(({ valueType }) => new RegExp(String.raw`\bimplements\b[^{]*\b(${typesOf(valueType)})\b|\)\s*:\s*(${typesOf(valueType)})\s*\{`).test(code))
    .map((k) => k.id);
}

// ---- Plugins

/** Los plugins que exporta un paquete. Solo se cargan sus entradas sin plataforma ni React: ahí es donde viven. */
export async function loadPlugins(root, { dir, kind }, load = (path) => import(/* @vite-ignore */ pathToFileURL(path).href)) {
  if (!PLUGIN_KINDS.includes(kind)) return [];
  const { exports = {} } = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'));
  const entries = Object.values(exports).map((e) => e.replace(/^\.\//, ''));
  const plugins = new Set();
  for (const entry of entries) {
    const { platform, dom } = allows(kind, entry);
    if (platform || dom || HELPERS.test(entry)) continue;
    for (const value of Object.values(await load(join(root, dir, entry)))) {
      if (value?.kind === kind && typeof value.id === 'string') plugins.add(value);
    }
  }
  return [...plugins];
}

const describePlugin = (plugin, p) => ({
  id: plugin.id,
  kind: plugin.kind,
  name: plugin.name,
  package: p.name,
  requires: (plugin.requires ?? []).map((k) => k.id),
  requiresPorts: (plugin.requiresPorts ?? []).map((k) => k.id),
  ...(plugin.games && { games: plugin.games.map((g) => g.name) }),
  ...(plugin.extensions && { extensions: plugin.extensions }),
});

// ---- Dependencias y formatos de red

function dependenciesOf(p) {
  const found = new Map(p.deps.map((to) => [to, { from: p.name, to, files: 0, testFiles: 0 }]));
  for (const { code, test } of p.sources) {
    for (const to of unique(
      specifiers(code)
        .filter((s) => s.startsWith('@ss-link/'))
        .map(packageName),
    )) {
      if (to === p.name) continue;
      if (!found.has(to)) found.set(to, { from: p.name, to, files: 0, testFiles: 0 });
      found.get(to)[test ? 'testFiles' : 'files']++;
    }
  }
  return [...found.values()];
}

const WIRE = /(^|\/)wire(\.ts|\/[^/]+\.ts)$/;
/** Así se valida lo que llega de otro jugador, también fuera de un `wire.ts`: lo mismo que mira `tools/harness/repo.test.mjs`. */
const VALIDATES = /function parse[A-Za-z]+\((x: unknown|text: string)/;

function contractsOf(p) {
  return p.sources
    .filter((s) => !s.test && (WIRE.test(s.rel) || VALIDATES.test(s.code)))
    .map(({ file, code }) => {
      const header = headerOf(code);
      return {
        package: p.name,
        file,
        summary: header ? plain(header) : null,
        adrs: unique([...(header ?? '').matchAll(/ADR ((?:\d{4}(?:, | y | e )?)+)/g)].flatMap((m) => m[1].match(/\d{4}/g))),
        types: [...code.matchAll(/^export (?:interface|type) (\w+)/gm)].map((m) => m[1]),
      };
    });
}

/** El grafo entero del repositorio en `root`. `pluginsOf`: de dónde salen los plugins de un paquete. */
export async function readGraph(root, pluginsOf = (p) => loadPlugins(root, p)) {
  const warnings = [];
  const packages = listPackages(root)
    .map((p) => ({
      ...p,
      sources: readSources(root, p.dir),
      description: JSON.parse(readFileSync(join(root, p.dir, 'package.json'), 'utf8')).description ?? '',
    }))
    .sort(byText((p) => p.name));

  const plugins = [];
  for (const p of packages) {
    const found = (await pluginsOf(p)).map((plugin) => describePlugin(plugin, p));
    if (!found.length && PLUGIN_KINDS.includes(p.kind)) warnings.push(`${p.dir}: no se ha encontrado su plugin`);
    plugins.push(...found);
  }

  const keys = findKeys(packages).sort(byText((k) => k.id));
  const uses = new Map(packages.map((p) => [p.name, registryUse(p, keys, warnings)]));
  const ports = new Set([...[...uses.values()].flatMap((u) => u.ports), ...plugins.flatMap((p) => p.requiresPorts)]);
  for (const plugin of plugins) {
    for (const id of [...plugin.requires, ...plugin.requiresPorts])
      if (!keys.some((k) => k.id === id)) warnings.push(`${plugin.id}: pide '${id}', que no se sabe dónde se define`);
  }

  return {
    layers: layers(),
    packages: packages.map((p) => {
      const code = p.sources.filter((s) => !s.test);
      const { gives, reads } = uses.get(p.name);
      return {
        name: p.name,
        dir: p.dir,
        kind: p.kind,
        description: p.description,
        files: code.length,
        lines: code.reduce((n, s) => n + s.code.split('\n').length - (s.code.endsWith('\n') ? 1 : 0), 0),
        testFiles: p.sources.length - code.length,
        gives: unique(gives),
        reads: unique(reads),
        implements: implemented(p, keys, packages),
      };
    }),
    dependencies: packages.flatMap(dependenciesOf).sort(byText((d) => `${d.from} ${d.to}`)),
    keys: keys.map(({ id, constant, package: of, description }) => ({ id, constant, package: of, description, type: ports.has(id) ? 'port' : 'capability' })),
    plugins: plugins.sort(byText((p) => `${p.kind} ${p.id}`)),
    contracts: packages.flatMap(contractsOf).sort(byText((c) => c.file)),
    warnings,
  };
}
