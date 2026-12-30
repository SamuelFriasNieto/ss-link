// Puerta del harness (ADR 0034).
//   node tools/harness/gate.mjs git-hook   ← pre-commit de git: formatea lo que va en el commit y comprueba lo rápido, formato,
//                                            lint y tipos
//   node tools/harness/gate.mjs push       ← pre-push de git: comprueba formato, lint, tipos, tests y build y, con Claude Code
//                                            (CLAUDECODE=1), exige la revisión de lo que se publica
// Vive en los ganchos de git porque son el único punto que ve el índice real y lo que de verdad se publica (también
// con `git add -A && git commit`, `commit -a` o órdenes lanzadas desde PowerShell).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyChange, maxLevel } from './classify.mjs';
import { AT_ONCE, formatFiles, isFormatted } from './format.mjs';
import { diffNumstat, realGit, resolveBase } from './git.mjs';
import { consecutiveBlockingRounds, latestReport, reportFor } from './reviews.mjs';

const MAX_ROUNDS = 2;
const TAIL_LINES = 40;
const MAX_OUTPUT = 64 * 1024 * 1024;

/** Carpeta de informes de una rama (los informes no se mezclan entre ramas). */
export function branchFolder(branch) {
  return branch.replace(/[^A-Za-z0-9._-]/g, '_');
}

const tail = (text) => text.trim().split(/\r?\n/).slice(-TAIL_LINES).join('\n');
const lines = (text) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
const list = (files) => files.map((f) => `  ${f}`).join('\n');

/** Lo que las comprobaciones pueden leer: código y configuración. Volcados, capturas o notas sueltas no las cambian. */
const CHECKED = /\.(m?[jt]sx?|c[jt]s|json|ya?ml|css|html)$/i;

/**
 * Archivos del disco que no van en el commit y que las comprobaciones verían: versionados modificados sin añadir, y
 * nuevos sin añadir (no ignorados) de código o configuración. Un repositorio anidado (worktree) sale con `/` y no cuenta.
 * Con `committed` se compara con el último commit, no con el índice: al publicar, lo añadido tampoco va.
 */
function strayFiles(git, { committed = false } = {}) {
  const untracked = lines(git(['ls-files', '--others', '--exclude-standard'])).filter((f) => !f.endsWith('/') && CHECKED.test(f));
  return [...lines(git(['diff', '--name-only', ...(committed ? ['HEAD'] : [])])), ...untracked];
}

/**
 * Ejecuta las comprobaciones en orden y se para en la primera que falla. Son las del repositorio entero: la caché de Turborepo se
 * salta lo que ya pasó con los mismos archivos (ADR 0004). Un filtro de paquetes afectados puede no encontrar ninguno y dar por
 * bueno lo que no ha mirado, como hacía el de pnpm en los worktrees de dentro del repositorio.
 */
function checks(deps, names) {
  for (const name of names) {
    deps.say(`Comprobando ${name}…`);
    const r = deps.run(`pnpm ${name}`);
    if (!r.ok) return { ok: false, name, output: tail(r.output) };
  }
  return { ok: true };
}

const QUICK = ['format:check', 'lint', 'typecheck'];

// sin enlaces simbólicos, oxfmt formatearía el archivo al que apuntan
function stagedFiles(git) {
  const raw = lines(git(['diff', '--cached', '--raw', '--no-renames', '--diff-filter=ACM']));
  return raw.map((l) => /^:\d+ 100\d+ [^\t]*\t(.+)$/.exec(l)?.[1]).filter(Boolean);
}

// los archivos con cambios sin añadir no se tocan, git add metería también esos cambios
function formatStaged(deps, stray) {
  try {
    const staged = stagedFiles(deps.git);
    const half = staged.filter((f) => stray.includes(f) && !deps.isFormatted(f, deps.git(['show', `:${f}`])));
    if (half.length) return `van a medias y lo añadido no está bien formateado. Usa \`pnpm format\` y vuelve a añadirlos:\n${list(half)}`;
    const whole = staged.filter((f) => !stray.includes(f));
    if (!whole.length) return null;
    const r = deps.format(whole);
    // también si oxfmt falla, los demás ya están formateados en el disco
    const changed = lines(deps.git(['diff', '--name-only'])).filter((f) => whole.includes(f));
    for (let i = 0; i < changed.length; i += AT_ONCE) deps.git(['--literal-pathspecs', 'add', '--', ...changed.slice(i, i + AT_ONCE)]);
    if (changed.length) deps.say(`Formateado y añadido al commit:\n${list(changed)}`);
    return r.ok ? null : `no se puede formatear. Arréglalo y vuelve a intentarlo.\n${tail(r.output)}`;
  } catch (err) {
    // el catch de la puerta dejaría pasar el commit sin comprobar nada
    return `ha fallado al formatear. Vuelve a añadir los archivos (git add) y repite el commit.\n${err.message}`;
  }
}

// Formato, lint y tipos otra vez: un `rebase` no pasa por el pre-commit, y con la caché tardan un segundo.
const ALL = [...QUICK, 'test', 'build'];

const fix = (name) => (name === 'format:check' ? 'Usa `pnpm format`, añade lo que corresponda' : 'Arréglalo');

const unchecked = (files) => `Aviso: estos cambios del disco no van en el commit, pero las comprobaciones los han usado:\n${list(files)}`;

/** Las comprobaciones de lo que se publica. Corren sobre el disco, así que solo valen si el disco es lo que se publica. */
function checkPushed(deps, agent, branches) {
  const onDisk = deps.git(['rev-parse', 'HEAD^{tree}']).trim();
  const elsewhere = branches.filter((b) => b.tree !== onDisk).map((b) => b.name);
  if (elsewhere.length && agent) {
    return {
      exit: 2,
      message: `Push bloqueado: lo que publicas en estas ramas no es lo que hay en el disco, y no se puede comprobar:\n${list(elsewhere)}\nPublica cada una desde el worktree que la tiene.`,
    };
  }
  const warnings = elsewhere.length
    ? [`Aviso: estas ramas se publican sin comprobar, porque no son lo que hay en el disco. Lo hará la CI:\n${list(elsewhere)}`]
    : [];
  if (elsewhere.length < branches.length) {
    const stray = strayFiles(deps.git, { committed: true });
    if (stray.length && agent) {
      return {
        exit: 2,
        message: `Push bloqueado: hay cambios en disco que no están en el commit y las comprobaciones los verían:\n${list(stray)}\nHaz commit si van en esta rama; si no, apártalos (git stash push -u -- <archivo>, o muévelos fuera del repositorio) y vuelve a hacer el push.`,
      };
    }
    if (stray.length) warnings.push(unchecked(stray));
    const c = checks(deps, ALL);
    if (!c.ok) return { exit: 2, message: `Push bloqueado: falla ${c.name}. ${fix(c.name)}, haz commit y vuelve a hacer el push.\n${c.output}` };
  }
  return { exit: 0, message: warnings.join('\n') };
}

const AGENT = { light: 'revisor-ligero', full: 'revisor' };

/**
 * Hasta qué árbol está la rama bien revisada según `report`. Un informe ligero sobre algo que pedía el completo no
 * cuenta: se vuelve a su base (que puede ser otro informe igual de insuficiente) para que eso se siga midiendo.
 */
function reviewedUpTo(deps, dir, report) {
  let from = report.tree;
  const seen = new Set();
  for (let r = report; r && r.level === 'light' && !seen.has(r.tree); r = reportFor(dir, from)) {
    seen.add(r.tree);
    if (classifyChange(diffNumstat(deps.git, r.base, r.tree)).level !== 'full') break;
    from = r.base;
  }
  return from;
}

/**
 * ¿Puede publicarse `tree` en la rama `branch`? Revisión de lo acumulado desde la última revisión (ADR 0034). `known`: la
 * rechazan los informes que ya hay, pasen o no las comprobaciones.
 */
function review(deps, branch, base, tree) {
  const folder = branchFolder(branch);
  const dir = join(deps.reviewsRoot, folder);
  const reportPath = `.claude/reviews/${folder}/${tree}.md`;

  const own = reportFor(dir, tree);
  if (own?.blocking) {
    return {
      exit: 2,
      known: true,
      message: `El revisor encontró hallazgos críticos o importantes en este estado (${reportPath}). Arréglalos, cada uno con un test que primero falle, haz commit y vuelve a hacer el push.`,
    };
  }

  const last = own ?? latestReport(dir);
  const from = last ? reviewedUpTo(deps, dir, last) : base;
  const change = classifyChange(diffNumstat(deps.git, from, tree));
  // Los arreglos de una revisión con hallazgos se revisan siempre, con el ligero salvo que toquen algo que pida el completo.
  const fixes = last?.blocking;
  const level = fixes ? maxLevel('light', change.level) : change.level;
  if (level === 'none') return { exit: 0, message: '' };
  const reason = fixes ? `son arreglos de una revisión con hallazgos (${change.reason})` : change.reason;

  if (fixes && consecutiveBlockingRounds(dir) >= MAX_ROUNDS) {
    return {
      exit: 2,
      known: true,
      message: [
        `Hace falta revisión (${reason}), pero ya van ${MAX_ROUNDS} rondas con hallazgos en la rama ${branch}. Para y explícale la situación al colaborador humano; no sigas arreglando por tu cuenta.`,
        `Decide el humano. Para aceptar los hallazgos pendientes (y que el siguiente cambio siga el criterio normal), edita el último informe de .claude/reviews/${folder}/: pon "blocking: false" y añade una nota "Decisión humana: <qué se acepta y por qué>". Para revisar la rama entera desde cero, borra esa carpeta.`,
      ].join('\n'),
    };
  }
  const round = fixes ? last.round + 1 : 1;
  return {
    exit: 2,
    message: [
      `Push bloqueado: hace falta revisión antes de publicar la rama (${reason}).`,
      `Lanza el subagente \`${AGENT[level]}\` (sin contexto previo) con exactamente estos valores:`,
      `  base=${from} tree=${tree} round=${round} report=${reportPath}`,
      'Cuando haya escrito su informe, arregla los hallazgos críticos e importantes si los hay (con commit) y vuelve a hacer el push.',
    ].join('\n'),
  };
}

// con git commit <archivo> git usa un índice temporal llamado next-index
export const isPartial = (env) => basename(env.GIT_INDEX_FILE ?? '').startsWith('next-index');

/** Lo que git pasa por la entrada al pre-push: una línea `<ref local> <sha local> <ref remota> <sha remoto>` por referencia. */
export function parsePushes(stdin) {
  return lines(stdin).map((l) => {
    const [, sha, ref] = l.split(/\s+/); // la ref remota: con `git push origin HEAD:rama`, la local es solo `HEAD`
    return { ref, sha };
  });
}

/**
 * @param {'commit'|'push'} mode
 * @param {{ agent?: boolean, partial?: boolean, pushes?: { ref: string, sha: string }[] }} input  agent: lo hace Claude Code;
 *   partial: commit de solo unos archivos (`git commit <archivo>`); pushes: ref remota y commit que se publican
 * @param {{ git: (args: string[]) => string, run: (cmd: string) => { ok: boolean, output: string }, format: (files: string[]) => { ok: boolean, output: string }, isFormatted: (file: string, text: string) => boolean, reviewsRoot: string, say: (text: string) => void }} deps
 * @returns {{ exit: 0 | 2, message: string }}
 */
export function runGate(mode, input, deps) {
  try {
    if (mode === 'push') {
      // Solo ramas; borrar una rama (sha a ceros) o publicar una etiqueta no publica código nuevo.
      const branches = (input.pushes ?? [])
        .filter(({ ref, sha }) => ref?.startsWith('refs/heads/') && sha && !/^0+$/.test(sha))
        .map(({ ref, sha }) => ({ name: ref.slice('refs/heads/'.length), sha, tree: deps.git(['rev-parse', `${sha}^{tree}`]).trim() }));
      if (!branches.length) return { exit: 0, message: '' };
      // una persona publica sin revisión
      const reviews = input.agent ? branches.map(({ name, sha, tree }) => review(deps, name, resolveBase(deps.git, sha), tree)) : [];
      const refuse = ({ exit, message }) => ({ exit, message });
      const known = reviews.find((r) => r.known);
      if (known) return refuse(known);
      const checked = checkPushed(deps, input.agent, branches);
      if (checked.exit !== 0) return checked;
      const pending = reviews.find((r) => r.exit !== 0);
      return pending ? refuse(pending) : checked;
    }

    // Las comprobaciones se ejecutan sobre los archivos del disco, pero el commit guarda el índice: si no coinciden,
    // podría pasar un commit roto (arreglo sin `git add`) o bloquearse uno correcto.
    const stray = strayFiles(deps.git);
    if (stray.length && input.agent) {
      return {
        exit: 2,
        message: `Commit bloqueado: hay cambios en disco que no van en este commit y las comprobaciones los verían:\n${list(stray)}\nAñádelos (git add) si van en este commit; si no, apártalos (git stash push -u -- <archivo>, o muévelos fuera del repositorio) y vuelve a hacer commit.`,
      };
    }
    const warning = stray.length ? unchecked(stray) : '';

    // en un commit parcial el índice de verdad se quedaría sin lo formateado
    const why = input.partial ? null : formatStaged(deps, stray);
    if (why) return { exit: 2, message: `Commit bloqueado: ${why}` };

    const c = checks(deps, QUICK);
    if (!c.ok) return { exit: 2, message: `Commit bloqueado: falla ${c.name}. ${fix(c.name)} y vuelve a intentarlo.\n${c.output}` };
    return { exit: 0, message: warning };
  } catch (err) {
    return { exit: 0, message: `Aviso: la puerta ha fallado y no ha comprobado nada (${err instanceof Error ? err.message : err}).` };
  }
}

/**
 * Lanza una comprobación. Sin las variables `GIT_*` que git pasa a los ganchos: en un worktree apuntan al repositorio
 * real (`GIT_DIR`, `GIT_INDEX_FILE`), y los tests que crean repositorios temporales escribirían en él.
 */
export function realRun(cwd) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  return (cmd) => {
    try {
      return { ok: true, output: execSync(cmd, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: MAX_OUTPUT }) };
    } catch (err) {
      return { ok: false, output: `${err.stdout ?? ''}\n${err.stderr ?? ''}` };
    }
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2] === 'push' ? 'push' : 'commit';
  const root = realGit(process.cwd())(['rev-parse', '--show-toplevel']).trim();
  const deps = {
    git: realGit(root),
    run: realRun(root),
    format: (files) => formatFiles(root, files),
    isFormatted: (file, text) => isFormatted(root, file, text),
    reviewsRoot: join(root, '.claude', 'reviews'),
    say: (text) => process.stderr.write(`${text}\n`),
  };
  let pushes;
  const input = {
    agent: process.env.CLAUDECODE === '1',
    partial: isPartial(process.env),
    // se lee dentro de la puerta: si falla, avisa como cualquier otro fallo suyo. Una sola vez: la entrada no se puede releer
    get pushes() {
      pushes ??= parsePushes(readFileSync(0, 'utf8'));
      return pushes;
    },
  };
  const { exit, message } = runGate(mode, input, deps);
  if (message) process.stderr.write(`${message}\n`);
  process.exit(exit === 2 ? 1 : 0);
}
