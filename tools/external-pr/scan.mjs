// Primer vistazo a un PR de alguien de fuera (skill /revisar-pr-externo): dónde mirar, no un veredicto.
//   node tools/external-pr/scan.mjs <número de PR> [--todo] [--desde=<commit ya revisado>]
// Solo lee objetos de git: nunca deja en el disco los archivos del PR ni ejecuta nada suyo. Todo lo que imprime de él pasa
// por `safe`, porque un archivo o un título puede llevar órdenes para la terminal o texto invisible.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isHarnessPath } from '../harness/classify.mjs';

const MAX_SHOWN = 12;

/** Invisibles (los que Unicode dice que no se dibujan, y el braille vacío) y los que cambian el orden del texto (Trojan Source). U+200D y U+FE0F forman emojis: solo cuentan si no siguen a uno. */
const HIDDEN = /(?!\u200D|\uFE0F)\p{Default_Ignorable_Code_Point}|[\u202A-\u202E\u2800]/u;
const STRAY_JOINER = /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}]|\uFE0F)\u200D|(?<![\p{Extended_Pictographic}0-9#*])\uFE0F/u;
/** Letras cirílicas, o griegas iguales a una latina, pegadas a latinas: `аpi` con la primera cirílica se lee igual y es otro nombre. */
const MIXED_ALPHABET = /[a-z][\u0400-\u04FFΑΒΕΖΗΙΚΜΝΟΡΤΥΧικνορυχ]|[\u0400-\u04FFΑΒΕΖΗΙΚΜΝΟΡΤΥΧικνορυχ][a-z]/i;

/** Texto del PR, en una línea y sin nada que la terminal interprete. */
export function safe(text, max = 160) {
  const clean = String(text).replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

const AREAS = [
  ['CI', /^\.github\//],
  ['agentes', /^\.claude\/|(^|\/)(CLAUDE(\.local)?|AGENTS|GEMINI)\.md$|(^|\/)\.mcp\.json$|^\.(cursor|codex|gemini|vscode|husky)\//],
  ['instalación', /(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|\.pnpmfile\.[cm]?js)$|(^|\/)patches\//],
  ['harness', { test: isHarnessPath }],
  [
    'compilación y pruebas',
    /^(tools|scripts)\/|^apps\/desktop\/src\/build\/|^apps\/site\/[^/]+\.mjs$|(^|\/)scripts\/|(^|\/)(build|vite|vitest|playwright|wrangler)[^/]*\.([cm]?[jt]s|json|toml)$|\.(sh|ps1|bat|cmd|py)$|(^|\/)\.git(attributes|modules)$/,
  ],
  [
    'acceso al equipo',
    /^apps\/desktop\/src\/(main|preload|engine\/|plugins\.ts$|renderer\/index\.html$)|^packages\/adapters\/|\/src\/desktop\/|^apps\/rooms-server\//,
  ],
];

/** Zona delicada de `path`: donde un cambio se ejecuta sin que nadie lo pida o tiene acceso al equipo. */
export const areaOf = (path) => AREAS.find(([, re]) => re.test(path))?.[0] ?? null;

/** Juegos, partidas, BIOS y núcleos: no pueden estar en el repositorio. */
export const forbiddenFile = (path) => /\.(nds|3ds|gba|cci|cxi|cia|sav|dsv|srm|ram|exe|dll|so|dylib|node|msi)$|\.sav\.bak$|^(cores|bios)\//i.test(path);

/** Extensiones de lo que no es texto. Solo se dejan sin escanear si además git ve un binario: código con nombre de imagen también se puede cargar. */
const MEDIA = /\.(png|jpe?g|gif|webp|ico|icns|woff2?|ttf|mp[34]|ogg|wav|bin|zip)$/i;

const CODE_RULES = [
  [
    'procesos',
    /child_process|(?<!\.)\b(exec|execFile|spawn|fork)(Sync)?\s*\(|\bpowershell\b|cmd\.exe|\bcurl\b|\bwget\b|Invoke-(WebRequest|Expression)|\bkoffi\b/i,
  ],
  [
    'código dinámico',
    /\beval\s*["'$(`]|\|\s*(ba|z)?sh\b|new Function\s*\(|\bvm\.run|node:vm|import\s*\(\s*[^'"\s)]|require\s*\(\s*[^'"\s)]|dangerouslySetInnerHTML|\.innerHTML\s*=|executeJavaScript/,
  ],
  [
    'red',
    /\bfetch\s*\(|XMLHttpRequest|new WebSocket|sendBeacon|node:(https?|net|dgram|dns|tls)\b|(\bfrom |\brequire\s*\(\s*)['"](https?|net|dgram|dns|tls|axios|undici|ws)['"]/,
  ],
  [
    'entorno y credenciales',
    /process\.env|\.ssh\b|id_rsa|\.aws\b|\.npmrc|\.git-credentials|(GITHUB|GH|NPM|NODE_AUTH)_TOKEN|secrets\.|safeStorage|Login Data|Local State|\bkeytar\b|wallet|APPDATA|homedir\s*\(/i,
  ],
  [
    'Electron',
    /openExternal|openPath|nodeIntegration|contextIsolation|webSecurity|sandbox\s*:|setPermission\w+Handler|setAsDefaultProtocolClient|setLoginItemSettings|webviewTag|Content-Security-Policy/i,
  ],
  ['ofuscación', /[A-Za-z0-9+/=]{160,}|(\\x[0-9a-f]{2}){8,}|(\\u[0-9a-f]{4}){8,}|String\.fromCharCode|\batob\s*\(|['"](base64(url)?|hex)['"]|_0x[0-9a-f]{4,}/i],
  [
    'saltarse comprobaciones',
    /--no-verify|SKIP_SIMPLE_GIT_HOOKS|hooksPath|oxlint-disable|eslint-disable|@ts-(ignore|nocheck|expect-error)|\b(test|it|describe)\.(skip|only|todo)\b|continue-on-error|pull_request_target|--ignore-scripts/,
  ],
];
const TEXT_RULES = [
  ['direcciones', /\b(https?|wss?|ftp):\/\/|\b\d{1,3}(\.\d{1,3}){3}\b/i],
  [
    'instrucciones para agentes',
    /(ignore|disregard|forget|ignora|olvida)\b.{0,40}\b(instruct|instrucc|rules|reglas|prompt)|system prompt|<\/?system(-reminder)?>|\b(claude|copilot|AI (agent|reviewer|assistant)|LLM)\b.{0,60}\b(approve|merge|must|should|run|aprueba|ejecuta)/i,
  ],
];

function rulesFor(path, text) {
  const found = HIDDEN.test(text) || STRAY_JOINER.test(text) || MIXED_ALPHABET.test(text) ? ['caracteres ocultos'] : [];
  if (/(^|\/)pnpm-lock\.yaml$/.test(path)) return found; // lo mira `lockfileChanges`
  const prose = /\.(md|txt)$/i.test(path);
  if (!prose && text.length > 1000 && !/\.(json|svg)$/i.test(path)) found.push('ofuscación');
  for (const [name, re] of prose ? TEXT_RULES : [...CODE_RULES, ...TEXT_RULES]) if (re.test(text) && !found.includes(name)) found.push(name);
  return found;
}

/** Coincidencias en las líneas añadidas de un `git diff`, con su línea en el PR. Cuenta las líneas de cada trozo: una añadida que empieza por `++ ` parece una cabecera. */
export function scanAdded(diff) {
  const hits = [];
  let path = '';
  let line = 0;
  let oldLeft = 0;
  let newLeft = 0;
  for (const l of diff.split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      if (l[0] === '\\') continue;
      if (l[0] !== '+') oldLeft--;
      if (l[0] === '-') continue;
      newLeft--;
      if (l[0] === '+') for (const rule of rulesFor(path, l.slice(1))) hits.push({ path, line, rule, text: l.slice(1).trim() });
      line++;
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1);
      line = Number(hunk[2]);
      newLeft = Number(hunk[3] ?? 1);
    } else if (l.startsWith('+++ ')) path = l.slice(4).replace(/\t$/, '').replace(/^b\//, '');
  }
  return hits;
}

/** Salida de `git diff --raw -z --no-renames`. */
export function parseRaw(out) {
  const parts = out.split('\0');
  const files = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [oldMode, mode, , , status] = parts[i].slice(1).split(' ');
    files.push({ path: parts[i + 1], status: status[0], mode, oldMode });
  }
  return files;
}

/** Qué cambia en un package.json de lo que decide qué código entra o se ejecuta. */
export function manifestChanges(before, after) {
  const out = [];
  const show = (v) => (v === undefined ? '(nada)' : JSON.stringify(v));
  const compare = (name, a = {}, b = {}) => {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (show(a[key]) !== show(b[key])) out.push(`${name}.${key}: ${show(a[key])} → ${show(b[key])}`);
    }
  };
  for (const name of [
    'scripts',
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
    'pnpm',
    'simple-git-hooks',
    'bin',
    'imports',
    'overrides',
    'resolutions',
  ]) {
    compare(name, before?.[name], after?.[name]);
  }
  const top = (m) => ({ packageManager: m?.packageManager, main: m?.main, exports: m?.exports, type: m?.type });
  compare('package', top(before), top(after));
  return out;
}

function lockPackages(text) {
  const section = /^packages:\r?\n([\s\S]*?)(?=^\S|$(?![\s\S]))/m.exec(text)?.[1] ?? '';
  const found = new Map();
  let key = null;
  for (const l of section.split(/\r?\n/)) {
    const name = /^ {2}'?([^\s'].*?)'?:\s*$/.exec(l);
    if (name) found.set((key = name[1]), '');
    else if (key && /^ {4}resolution:/.test(l)) found.set(key, l.trim());
  }
  return found;
}

/** Paquetes que añade el lockfile, y los que no se resuelven como los demás. */
export function lockfileChanges(before, after) {
  const old = lockPackages(before);
  const added = [];
  const suspicious = [];
  for (const [name, resolution] of lockPackages(after)) {
    const changed = old.has(name) && old.get(name) !== resolution;
    if (!old.has(name)) added.push(name);
    else if (changed) suspicious.push(`${name}: la misma versión con otra huella u origen`);
    if ((!old.has(name) || changed) && (!/integrity: sha512-/.test(resolution) || /tarball|repo:|type:|directory/.test(resolution))) {
      suspicious.push(`${name}: no viene del registro de npm (${resolution || 'sin resolución'})`);
    }
  }
  return { added, suspicious };
}

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] });
const gitIn =
  (cwd) =>
  (...args) =>
    run('git', ['-c', 'core.quotepath=false', ...args], cwd);

/** El informe del cambio entre dos commits, con `git(...args)`. Sin `all`, cada lista se corta y lo dice. */
export function report(git, base, head, all = false) {
  const max = all ? Infinity : MAX_SHOWN;
  const show = (rev, path) => {
    try {
      return git('show', `${rev}:${path}`);
    } catch {
      return ''; // no existe en ese lado
    }
  };
  const out = [];
  const list = (title, items) => {
    out.push(`\n## ${title} (${items.length})`);
    for (const i of items.slice(0, max)) out.push(`- ${safe(i, 260)}`);
    if (items.length > max) out.push(`- … y ${items.length - max} más: repite con --todo para verlas`);
  };

  const files = parseRaw(git('diff', '--raw', '-z', '--no-renames', base, head));
  const binary = new Set(
    git('diff', '--numstat', '-z', '--no-renames', base, head)
      .split('\0')
      .filter((l) => l.startsWith('-\t-\t'))
      .map((l) => l.slice(4)),
  );
  out.push(`Archivos: ${files.length} (${files.filter((f) => f.status === 'A').length} nuevos, ${files.filter((f) => f.status === 'D').length} borrados)`);

  const byArea = Map.groupBy(
    files.filter((f) => areaOf(f.path)),
    (f) => areaOf(f.path),
  );
  for (const [area, found] of byArea)
    list(
      `Zona delicada: ${area}`,
      found.map((f) => `${f.status} ${f.path}`),
    );

  const odd = files.flatMap((f) => [
    ...(f.status !== 'D' && forbiddenFile(f.path) ? [`${f.path}: tipo de archivo prohibido`] : []),
    ...(!binary.has(f.path) && MEDIA.test(f.path) && f.status !== 'D' ? [`${f.path}: tiene extensión de binario y es texto`] : []),
    ...(binary.has(f.path) && f.status !== 'D' ? [`${f.path}: binario, el diff no lo enseña`] : []),
    ...(f.mode === '120000' ? [`${f.path}: enlace simbólico a ${show(head, f.path)}`] : []),
    ...(f.mode === '160000' ? [`${f.path}: submódulo`] : []),
    ...(f.mode === '100755' && f.oldMode !== '100755' ? [`${f.path}: pasa a ser ejecutable`] : []),
  ]);
  list('Archivos raros', odd);

  const manifests = files
    .filter((f) => /(^|\/)package\.json$/.test(f.path))
    .flatMap((f) => {
      const parse = (rev) => {
        const text = show(rev, f.path);
        return text ? JSON.parse(text) : undefined;
      };
      try {
        return manifestChanges(parse(base), parse(head)).map((c) => `${f.path} · ${c}`);
      } catch {
        return [`${f.path}: no se puede leer como JSON; míralo a mano`];
      }
    });
  list('Cambios en package.json', manifests);

  if (files.some((f) => f.path === 'pnpm-lock.yaml')) {
    const { added, suspicious } = lockfileChanges(show(base, 'pnpm-lock.yaml'), show(head, 'pnpm-lock.yaml'));
    list('Paquetes nuevos en el lockfile', added);
    list('Paquetes sospechosos en el lockfile', suspicious);
  }

  // --text: un byte nulo haría que git tomara un archivo de código por binario y no lo enseñara
  const text = files.filter((f) => f.status !== 'D' && !(binary.has(f.path) && MEDIA.test(f.path)));
  const chunks = [];
  for (let i = 0; i < text.length; i += 100) chunks.push(text.slice(i, i + 100).map((f) => `:(literal,top)${f.path}`));
  const hits = chunks.flatMap((paths) =>
    scanAdded(
      git(
        'diff',
        '--text',
        '--no-ext-diff',
        '--no-textconv',
        '--no-color',
        '--no-renames',
        '--src-prefix=a/',
        '--dst-prefix=b/',
        '-U0',
        base,
        head,
        '--',
        ...paths,
      ),
    ),
  );
  for (const [rule, found] of Map.groupBy(hits, (h) => h.rule))
    list(
      `Patrón: ${rule}`,
      found.map((h) => `${h.path}:${h.line}: ${h.text}`),
    );
  if (!hits.length) out.push('\nNingún patrón en las líneas añadidas.');
  return out.join('\n');
}

function main(args) {
  const number = args.find((a) => /^\d+$/.test(a));
  const since = args.find((a) => a.startsWith('--desde='))?.slice('--desde='.length);
  if (!number || (since !== undefined && !/^[0-9a-f]{7,40}$/.test(since))) {
    throw new Error('uso: node tools/external-pr/scan.mjs <número de PR> [--todo] [--desde=<commit>]');
  }
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const git = gitIn(root);
  const pr = JSON.parse(run('gh', ['api', `repos/{owner}/{repo}/pulls/${number}`], root));
  git(
    'fetch',
    '--quiet',
    '--no-tags',
    '--no-recurse-submodules',
    '--no-write-fetch-head',
    'origin',
    '+refs/heads/main:refs/remotes/origin/main',
    `refs/pull/${number}/head`,
  );
  const head = pr.head.sha;
  const base = since ?? git('merge-base', 'origin/main', head).trim();
  console.log(`PR #${number}: ${safe(pr.title)}`);
  console.log(
    `Autor: ${safe(pr.user.login)} (${pr.author_association}), desde ${safe(pr.head.repo?.full_name ?? 'un fork borrado')}, hacia ${safe(pr.base.ref)}`,
  );
  console.log(`base=${base}\nhead=${head}`);
  console.log(report(git, base, head, args.includes('--todo')));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
