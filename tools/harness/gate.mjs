// Puerta del harness (ADR 0012).
//   node tools/harness/gate.mjs git-hook   ← pre-commit de git: con Claude Code (CLAUDECODE=1) comprueba y exige
//                                            revisión; con una persona, solo comprueba
//   node tools/harness/gate.mjs stop       ← gancho Stop de Claude Code (solo avisa)
// La puerta vive en el pre-commit de git porque es el único punto que ve el índice real (también con
// `git add -A && git commit`, `commit -a` o commits lanzados desde PowerShell).
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyChange } from './classify.mjs';
import { EMPTY_TREE, diffNumstat, indexTree, realGit, resolveBase } from './git.mjs';
import { consecutiveBlockingRounds, latestReport, reportFor } from './reviews.mjs';

const MAX_ROUNDS = 2;
const ROOT_PACKAGE = 'ss-link';
const TAIL_LINES = 40;
const MAX_OUTPUT = 64 * 1024 * 1024;

/** Carpeta de informes de una rama (los informes no se mezclan entre ramas). */
export function branchFolder(branch) {
  return branch.replace(/[^A-Za-z0-9._-]/g, '_');
}

const tail = (text) => text.trim().split(/\r?\n/).slice(-TAIL_LINES).join('\n');
const lines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const list = (files) => files.map((f) => `  ${f}`).join('\n');

/** Lo que las comprobaciones pueden leer: código y configuración. Volcados, capturas o notas sueltas no las cambian. */
const CHECKED = /\.(m?[jt]sx?|c[jt]s|json|ya?ml|css|html)$/i;

/**
 * Archivos del disco que no van en el commit y que las comprobaciones verían: versionados modificados sin añadir, y
 * nuevos sin añadir (no ignorados) de código o configuración. Un repositorio anidado (worktree) sale con `/` y no cuenta.
 */
function strayFiles(git) {
  const untracked = lines(git(['ls-files', '--others', '--exclude-standard'])).filter((f) => !f.endsWith('/') && CHECKED.test(f));
  return [...lines(git(['diff', '--name-only'])), ...untracked];
}

/** Ejecuta las comprobaciones en orden y se para en la primera que falla. */
function checks(deps, base, which) {
  // El paquete raíz queda fuera: sus scripts son recursivos y lo ejecutarían todo dos veces.
  const scope = base === EMPTY_TREE ? '-r' : `-r --filter "...[${base}]" --filter "!${ROOT_PACKAGE}"`;
  const commands = {
    lint: 'pnpm lint',
    typecheck: `pnpm ${scope} --if-present run typecheck`,
    test: `pnpm ${scope} --if-present run test`,
    build: `pnpm ${scope} --if-present run build`,
  };
  for (const name of which) {
    const r = deps.run(commands[name]);
    if (!r.ok) return { ok: false, name, output: tail(r.output) };
  }
  return { ok: true };
}

function review(deps, base) {
  const branch = deps.git(['rev-parse', '--abbrev-ref', 'HEAD']).trim() || 'HEAD';
  const folder = branchFolder(branch);
  const dir = join(deps.reviewsRoot, folder);
  const tree = indexTree(deps.git);
  const reportPath = `.claude/reviews/${folder}/${tree}.md`;

  const own = reportFor(dir, tree);
  if (own && !own.blocking) return { exit: 0, message: '' };
  if (own) {
    return {
      exit: 2,
      message: `El revisor encontró hallazgos críticos o importantes en este estado (${reportPath}). Arréglalos, cada uno con un test que primero falle, y vuelve a hacer commit.`,
    };
  }

  const last = latestReport(dir);
  const from = last?.tree ?? base;
  const verdict = last?.blocking
    ? { needsReview: true, reason: 'son arreglos de una revisión con hallazgos' }
    : classifyChange(diffNumstat(deps.git, from, tree));
  if (!verdict.needsReview) return { exit: 0, message: '' };
  if (consecutiveBlockingRounds(dir) >= MAX_ROUNDS) {
    return {
      exit: 2,
      message: [
        `Hace falta revisión (${verdict.reason}), pero ya van ${MAX_ROUNDS} rondas con hallazgos en la rama ${branch}. Para y explícale la situación al colaborador humano; no sigas arreglando por tu cuenta.`,
        `Decide el humano. Para aceptar los hallazgos pendientes (y que el siguiente cambio siga el criterio normal), edita el último informe de .claude/reviews/${folder}/: pon "blocking: false" y añade una nota "Decisión humana: <qué se acepta y por qué>". Para revisar la rama entera desde cero, borra esa carpeta.`,
      ].join('\n'),
    };
  }
  const round = last?.blocking ? last.round + 1 : 1;
  return {
    exit: 2,
    message: [
      `Hace falta revisión antes de este commit: ${verdict.reason}.`,
      'Lanza el subagente `revisor` (sin contexto previo) con exactamente estos valores:',
      `  base=${from} tree=${tree} round=${round} report=${reportPath}`,
      'Cuando haya escrito su informe, arregla los hallazgos críticos e importantes si los hay y vuelve a hacer el mismo commit.',
    ].join('\n'),
  };
}

/**
 * @param {'commit'|'stop'} mode
 * @param {{ agent?: boolean }} input  agent: el commit lo hace Claude Code
 * @param {{ git: (args: string[]) => string, run: (cmd: string) => { ok: boolean, output: string }, reviewsRoot: string }} deps
 * @returns {{ exit: 0 | 2, message: string }}
 */
export function runGate(mode, input, deps) {
  try {
    if (mode === 'stop') {
      if (!deps.git(['status', '--porcelain']).trim()) return { exit: 0, message: '' };
      const c = checks(deps, resolveBase(deps.git), ['lint', 'typecheck']);
      return { exit: 0, message: c.ok ? '' : `Hay cambios sin commitear que no pasan las comprobaciones (${c.name}):\n${c.output}` };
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
    const warning = stray.length ? `Aviso: estos cambios del disco no van en el commit, pero las comprobaciones los han usado:\n${list(stray)}` : '';

    const base = resolveBase(deps.git);
    const c = checks(deps, base, ['lint', 'typecheck', 'test', 'build']);
    if (!c.ok) return { exit: 2, message: `Commit bloqueado: falla ${c.name}. Arréglalo y vuelve a intentarlo.\n${c.output}` };
    if (!input.agent) return { exit: 0, message: warning };
    return review(deps, base);
  } catch (err) {
    return { exit: 0, message: `Aviso: la puerta ha fallado y no ha comprobado nada (${err instanceof Error ? err.message : err}).` };
  }
}

function realRun(cwd) {
  return (cmd) => {
    try {
      return { ok: true, output: execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: MAX_OUTPUT }) };
    } catch (err) {
      return { ok: false, output: `${err.stdout ?? ''}\n${err.stderr ?? ''}` };
    }
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2] === 'stop' ? 'stop' : 'commit';
  const root = process.env.CLAUDE_PROJECT_DIR || realGit(process.cwd())(['rev-parse', '--show-toplevel']).trim();
  const deps = { git: realGit(root), run: realRun(root), reviewsRoot: join(root, '.claude', 'reviews') };
  const { exit, message } = runGate(mode, { agent: process.env.CLAUDECODE === '1' }, deps);
  if (mode === 'stop') {
    if (message) process.stdout.write(JSON.stringify({ systemMessage: message }));
    process.exit(0);
  }
  if (message) process.stderr.write(`${message}\n`);
  process.exit(exit === 2 ? 1 : 0);
}
