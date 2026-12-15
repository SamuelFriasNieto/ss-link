// Puerta del harness (ADR 0012, cambiada por el ADR 0034).
//   node tools/harness/gate.mjs git-hook   ← pre-commit de git: comprueba lint, tipos, tests y build de lo afectado
//   node tools/harness/gate.mjs push       ← pre-push de git: con Claude Code (CLAUDECODE=1) exige la revisión de lo
//                                            que se publica; con una persona, no hace nada. Con un agente autónomo
//                                            (SS_LINK_AGENTE=1, ADR 0045) solo deja publicar en ramas agent/*
// Vive en los ganchos de git porque son el único punto que ve el índice real y lo que de verdad se publica (también
// con `git add -A && git commit`, `commit -a` o órdenes lanzadas desde PowerShell).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyChange, maxLevel } from './classify.mjs';
import { EMPTY_TREE, diffNumstat, realGit, resolveBase } from './git.mjs';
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

/** ¿Puede publicarse `tree` en la rama `branch`? Revisión de lo acumulado desde la última revisión (ADR 0034). */
function review(deps, branch, base, tree) {
  const folder = branchFolder(branch);
  const dir = join(deps.reviewsRoot, folder);
  const reportPath = `.claude/reviews/${folder}/${tree}.md`;

  const own = reportFor(dir, tree);
  if (own?.blocking) {
    return {
      exit: 2,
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

const AGENT_REFS = 'refs/heads/agent/';

/**
 * Un agente autónomo (ADR 0045) solo publica en ramas `agent/*`: ni main, ni agentes, ni etiquetas, ni borrar otra
 * rama. Falla cerrada: si no se puede leer lo que se publica, bloquea.
 */
function autonomousRefs(input) {
  let pushes;
  try {
    pushes = input.pushes ?? [];
  } catch (err) {
    return { exit: 2, message: `Push bloqueado: no se puede leer lo que se publica (${err instanceof Error ? err.message : err}) y un agente autónomo solo puede publicar en ramas agent/*.` };
  }
  const refused = pushes.map((p) => p.ref).filter((ref) => !ref?.startsWith(AGENT_REFS));
  if (!refused.length) return null;
  return {
    exit: 2,
    message: `Push bloqueado: como agente autónomo (SS_LINK_AGENTE=1) solo puedes publicar en ramas agent/*, y esto no lo es: ${refused.join(', ')}. Publica tu rama con git push -u origin <tu rama agent/issue-N>; unir a agentes lo hace el orquestador (ADR 0045).`,
  };
}

/** Lo que git pasa por la entrada al pre-push: una línea `<ref local> <sha local> <ref remota> <sha remoto>` por referencia. */
export function parsePushes(stdin) {
  return lines(stdin).map((l) => {
    const [, sha, ref] = l.split(/\s+/); // la ref remota: con `git push origin HEAD:rama`, la local es solo `HEAD`
    return { ref, sha };
  });
}

/**
 * @param {'commit'|'push'} mode
 * @param {{ agent?: boolean, autonomous?: boolean, pushes?: { ref: string, sha: string }[] }} input  agent: lo hace Claude Code;
 *   autonomous: un agente autónomo del orquestador (SS_LINK_AGENTE=1); pushes: ref remota y commit que se publican
 * @param {{ git: (args: string[]) => string, run: (cmd: string) => { ok: boolean, output: string }, reviewsRoot: string }} deps
 * @returns {{ exit: 0 | 2, message: string }}
 */
export function runGate(mode, input, deps) {
  if (mode === 'push' && input.autonomous) {
    const refused = autonomousRefs(input);
    if (refused) return refused;
  }
  const baseOptions = { agentes: Boolean(input.autonomous) };
  try {
    if (mode === 'push') {
      // una persona publica sin revisión; un agente autónomo, aunque no llegue CLAUDECODE, nunca
      if (!input.agent && !input.autonomous) return { exit: 0, message: '' };
      for (const { ref, sha } of input.pushes ?? []) {
        // Solo ramas; borrar una rama (sha a ceros) o publicar una etiqueta no publica código nuevo.
        if (!ref?.startsWith('refs/heads/') || !sha || /^0+$/.test(sha)) continue;
        const tree = deps.git(['rev-parse', `${sha}^{tree}`]).trim();
        const r = review(deps, ref.slice('refs/heads/'.length), resolveBase(deps.git, sha, baseOptions), tree);
        if (r.exit !== 0) return r;
      }
      return { exit: 0, message: '' };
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

    const c = checks(deps, resolveBase(deps.git, 'HEAD', baseOptions), ['lint', 'typecheck', 'test', 'build']);
    if (!c.ok) return { exit: 2, message: `Commit bloqueado: falla ${c.name}. Arréglalo y vuelve a intentarlo.\n${c.output}` };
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
  const deps = { git: realGit(root), run: realRun(root), reviewsRoot: join(root, '.claude', 'reviews') };
  let pushes;
  const input = {
    agent: process.env.CLAUDECODE === '1',
    autonomous: process.env.SS_LINK_AGENTE === '1',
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
