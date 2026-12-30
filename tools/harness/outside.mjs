// Qué lee cada paquete fuera de su carpeta, y si `turbo.json` lo sabe (ADR 0004). La caché solo ve los archivos del paquete
// y los de los paquetes de los que depende: lo demás, o se declara, o un cambio ahí daría por buenos unos tests sin correrlos.
// Lee el código como texto, así que entiende rutas literales, `join`/`resolve` y `new URL`; no una ruta que llega de otro
// archivo.
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realGit } from './git.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CODE = /\.[cm]?[jt]sx?$/;

const LITERAL = String.raw`'[^'\n]*'|"[^"\n]*"|\`[^\`]*\``;
const JOINED = new RegExp(
  String.raw`\b(?:join|resolve)\(\s*(__dirname|import\.meta\.dirname|\w+)((?:\s*,\s*(?:${LITERAL}|[^,()'"\`]+(?:\([^()]*\))?))+)\s*,?\s*\)`,
  'g',
);
const URLS = new RegExp(String.raw`new URL\(\s*(${LITERAL})\s*,\s*import\.meta\.url\s*\)`, 'g');
const IMPORTS = new RegExp(String.raw`(?:\bfrom|\bimport|\bimport\(|\brequire\(|\brequire\.resolve\()\s*(${LITERAL})`, 'g');
const RELATIVE = /(['"`])(\.\.\/[^'"`\n]*)\1/g;
const NAMED = /\b(?:const|let)\s+(\w+)(?:\s*:\s*\w+)?\s*=\s*(?:dirname\(\s*)?(?:fileURLToPath\(\s*)?$/;

/** El texto de un literal hasta donde se sabe: una plantilla se corta en la carpeta de su primer `${…}`. */
function known(literal) {
  const text = literal.slice(1, -1);
  const at = literal[0] === '`' ? text.indexOf('${') : -1;
  return at < 0 ? { text, whole: true } : { text: text.slice(0, text.lastIndexOf('/', at) + 1), whole: false };
}

/**
 * Las rutas de fuera del paquete que nombra un archivo, desde la raíz. `imported`: es un import. `loose`: un texto suelto con
 * pinta de ruta, que puede no serlo; vale desde el archivo o desde el paquete, que es donde corren los tests.
 */
export function outsideRefs(source, file, dir) {
  const here = posix.dirname(file);
  const named = new Map([
    ['__dirname', here],
    ['import.meta.dirname', here],
  ]);
  const found = new Map();
  const add = (path, { imported = false, loose = false } = {}) => {
    const clean = posix.normalize(path).replace(/(.)\/$/, '$1');
    if (clean === dir || clean.startsWith(`${dir}/`) || clean.startsWith('..') || clean.includes('node_modules')) return;
    const before = found.get(clean);
    found.set(clean, { path: clean, imported: imported || !!before?.imported, loose: loose && (before?.loose ?? true) });
  };
  let text = source.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '');

  /** Guarda la ruta con su nombre si es una constante, y la quita del texto para no contarla dos veces. */
  const bases = [];
  const take = (pattern, resolve) => {
    text = text.replace(pattern, (match, ...rest) => {
      const [offset, all] = rest.slice(-2);
      const path = resolve(...rest);
      if (path === null) return match;
      const name = NAMED.exec(all.slice(Math.max(0, offset - 200), offset))?.[1];
      if (!name) add(path);
      else if (named.get(name) !== path) {
        named.set(name, path);
        bases.push(name);
      }
      return ' '.repeat(match.length);
    });
  };
  take(URLS, (literal) => posix.join(here, known(literal).text));
  // En orden, y otra vez mientras aparezcan nombres nuevos: una ruta puede partir de otra que está más abajo.
  for (let before = -1; before !== named.size;) {
    before = named.size;
    take(JOINED, (base, args) => {
      if (!named.has(base)) return null;
      let path = named.get(base);
      for (const [arg] of args.matchAll(new RegExp(String.raw`${LITERAL}|[^,\s][^,]*`, 'g'))) {
        if (!/^['"`]/.test(arg)) break;
        const part = known(arg);
        path = posix.join(path, part.text);
        if (!part.whole) break;
      }
      return path;
    });
  }
  // Una carpeta con nombre cuenta si se usa para algo más que para formar otras rutas.
  for (const name of new Set(bases)) if ((text.match(new RegExp(String.raw`\b${name}\b`, 'g')) ?? []).length > 1) add(named.get(name));

  text = text.replace(IMPORTS, (match, literal) => {
    const { text: path } = known(literal);
    if (path.startsWith('.')) add(posix.join(here, path), { imported: true });
    return ' ';
  });
  for (const [, quote, path] of text.matchAll(RELATIVE))
    for (const from of [here, dir]) add(posix.join(from, known(quote + path + quote).text), { loose: true });
  return [...found.values()];
}

export const outsidePaths = (source, file, dir) => outsideRefs(source, file, dir).map(({ path }) => path);

/** Los paquetes del repositorio y todo lo que leen fuera de su carpeta. */
function realRepository() {
  const git = realGit(ROOT);
  // también lo que aún no tiene commit, y sin lo borrado
  const files = git(['ls-files', '--cached', '--others', '--exclude-standard']).split(/\r?\n/).filter(Boolean);
  const read = (file) => {
    try {
      return readFileSync(join(ROOT, file), 'utf8');
    } catch {
      return null;
    }
  };
  const packages = files
    .filter((f) => f.endsWith('/package.json') && read(f) !== null)
    .map((f) => {
      const { name, dependencies, devDependencies } = JSON.parse(read(f));
      return { name, dir: posix.dirname(f), deps: Object.keys({ ...dependencies, ...devDependencies }) };
    });
  const reads = [];
  const sources = [];
  for (const file of new Set(files.filter((f) => CODE.test(f)))) {
    const owner = packages.find(({ dir }) => file.startsWith(`${dir}/`));
    const source = owner && read(file);
    if (source) sources.push({ package: owner.name, file, source });
    if (source)
      for (const ref of outsideRefs(source, file, owner.dir))
        if (!ref.loose || existsSync(join(ROOT, ref.path))) reads.push({ package: owner.name, file, ...ref });
  }
  return { packages, reads, sources, turbo: JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8')) };
}

/** Lo que una tarea lee sin que la caché lo sepa: `<paquete>#<tarea>: <archivo> lee <ruta>`. */
export function undeclaredReads({ packages, reads, turbo } = realRepository()) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  const followed = (names, seen = new Set()) => {
    for (const name of names) {
      if (!byName.has(name) || seen.has(name)) continue;
      seen.add(name);
      followed(byName.get(name).deps, seen);
    }
    return seen;
  };
  const missing = [];
  for (const task of ['typecheck', 'test'])
    for (const { package: name, file, path, imported } of reads) {
      if (task === 'typecheck' && !(imported && /\.[cm]?tsx?$/.test(file))) continue;
      const { cache, dependsOn = [], inputs = [] } = turbo.tasks[`${name}#${task}`] ?? turbo.tasks[task];
      if (cache === false) continue;
      const seen = followed([
        ...byName.get(name).deps,
        ...dependsOn
          .map((d) => d.split('#'))
          .filter((d) => d[1])
          .map((d) => d[0]),
      ]);
      const declared = [
        ...[...seen].map((other) => byName.get(other).dir),
        ...inputs.filter((i) => i.startsWith('$TURBO_ROOT$/')).map((i) => i.slice('$TURBO_ROOT$/'.length).replace(/\/\*\*$/, '')),
        ...(turbo.globalDependencies ?? []),
      ];
      // una carpeta de paquetes (`packages/engines`) vale si se siguen todos los que tiene
      const inside = packages.filter(({ dir }) => dir.startsWith(`${path}/`));
      if (inside.length && path !== '.' && inside.every((p) => seen.has(p.name))) continue;
      if (!declared.some((d) => path === d || path.startsWith(`${d}/`))) missing.push(`${name}#${task}: ${file} lee ${path}`);
    }
  return missing;
}

/**
 * Las variables `SSLINK_*` que lee un paquete y que su tarea `test` no declara. Turborepo las quita, también si la tarea no se
 * guarda, y el test que depende de una se saltaría en silencio. `tools` no cuenta: son órdenes que se lanzan sin Turborepo.
 */
export function undeclaredVariables({ sources, turbo } = realRepository()) {
  const missing = [];
  for (const { package: name, file, source } of sources) {
    if (name === '@ss-link/tools') continue;
    const { env = [] } = turbo.tasks[`${name}#test`] ?? turbo.tasks.test;
    for (const [, variable] of source.matchAll(/process\.env(?:\.|\[['"])(SSLINK_\w+)/g))
      if (!env.includes(variable)) missing.push(`${name}#test: ${file} lee ${variable}`);
  }
  return missing;
}
