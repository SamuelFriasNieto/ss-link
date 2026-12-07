// Puerta del harness (ADR 0012).
//   node tools/harness/gate.mjs pre-tool   ← gancho PreToolUse de Claude Code (JSON por stdin)
//   node tools/harness/gate.mjs stop       ← gancho Stop de Claude Code (solo avisa)
//   node tools/harness/gate.mjs git-hook   ← pre-commit de git (solo comprobaciones)
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyChange } from './classify.mjs';
import { EMPTY_TREE, diffNumstat, indexTree, realGit, resolveBase } from './git.mjs';
import { consecutiveBlockingRounds, latestReport, reportFor } from './reviews.mjs';

const MAX_ROUNDS = 2;
const ROOT_PACKAGE = 'ss-link';
const TAIL_LINES = 40;

/** ¿El comando de shell incluye un `git … commit`? Ignora lo que va entre comillas. */
export function isGitCommit(command = '') {
  const unquoted = command.replace(/"[^"]*"|'[^']*'/g, '');
  return unquoted.split(/&&|\|\||;|\|/).some((segment) => {
    const tokens = segment.trim().split(/\s+/);
    return tokens[0] === 'git' && tokens.includes('commit');
  });
}

const tail = (text) => text.trim().split(/\r?\n/).slice(-TAIL_LINES).join('\n');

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
  const tree = indexTree(deps.git);
  const own = reportFor(deps.reviewsDir, tree);
  if (own && !own.blocking) return { exit: 0, message: '' };
  if (own) {
    return {
      exit: 2,
      message: `El revisor encontró hallazgos críticos o importantes en este estado (${own.path}). Arréglalos, cada uno con un test que primero falle, y vuelve a hacer commit.`,
    };
  }
  const last = latestReport(deps.reviewsDir);
  const from = last?.tree ?? base;
  const verdict = classifyChange(diffNumstat(deps.git, from, tree));
  if (!verdict.needsReview) return { exit: 0, message: '' };
  if (consecutiveBlockingRounds(deps.reviewsDir) >= MAX_ROUNDS) {
    return {
      exit: 2,
      message: `Hace falta revisión (${verdict.reason}), pero ya van ${MAX_ROUNDS} rondas con hallazgos. Para y explícale la situación al colaborador humano; no sigas arreglando por tu cuenta.`,
    };
  }
  const round = last?.blocking ? last.round + 1 : 1;
  return {
    exit: 2,
    message: [
      `Hace falta revisión antes de este commit: ${verdict.reason}.`,
      'Lanza el subagente `revisor` (sin contexto previo) con exactamente estos valores:',
      `  base=${from} tree=${tree} round=${round}`,
      'Cuando haya escrito su informe en .claude/reviews/, arregla los hallazgos críticos e importantes si los hay y vuelve a hacer commit.',
    ].join('\n'),
  };
}

/**
 * @param {'pre-tool'|'stop'|'git-hook'} mode
 * @param {{ command?: string }} input
 * @param {{ git: (args: string[]) => string, run: (cmd: string) => { ok: boolean, output: string }, reviewsDir: string }} deps
 * @returns {{ exit: 0 | 2, message: string }}
 */
export function runGate(mode, input, deps) {
  try {
    if (mode === 'pre-tool' && !isGitCommit(input.command)) return { exit: 0, message: '' };

    if (mode === 'stop') {
      if (!deps.git(['status', '--porcelain']).trim()) return { exit: 0, message: '' };
      const c = checks(deps, resolveBase(deps.git), ['lint', 'typecheck']);
      return { exit: 0, message: c.ok ? '' : `Hay cambios sin commitear que no pasan las comprobaciones (${c.name}):\n${c.output}` };
    }

    const base = resolveBase(deps.git);
    const c = checks(deps, base, ['lint', 'typecheck', 'test', 'build']);
    if (!c.ok) return { exit: 2, message: `Commit bloqueado: falla ${c.name}. Arréglalo y vuelve a intentarlo.\n${c.output}` };
    if (mode === 'git-hook') return { exit: 0, message: '' };
    return review(deps, base);
  } catch (err) {
    return { exit: 0, message: `Aviso: la puerta ha fallado y no ha comprobado nada (${err instanceof Error ? err.message : err}).` };
  }
}

function realRun(cwd) {
  return (cmd) => {
    try {
      return { ok: true, output: execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
    } catch (err) {
      return { ok: false, output: `${err.stdout ?? ''}\n${err.stderr ?? ''}` };
    }
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2];
  // El commit que hace Claude Code ya pasó por el gancho PreToolUse: no repetir las comprobaciones.
  if (mode === 'git-hook' && process.env.CLAUDECODE === '1') process.exit(0);
  const input = mode === 'git-hook' ? {} : JSON.parse(readFileSync(0, 'utf8') || '{}');
  const root = process.env.CLAUDE_PROJECT_DIR || realGit(process.cwd())(['rev-parse', '--show-toplevel']).trim();
  const deps = { git: realGit(root), run: realRun(root), reviewsDir: join(root, '.claude', 'reviews') };
  const { exit, message } = runGate(mode, { command: input.tool_input?.command }, deps);
  if (exit === 2) {
    process.stderr.write(`${message}\n`);
    process.exit(2);
  }
  if (message && mode !== 'git-hook') process.stdout.write(JSON.stringify({ systemMessage: message }));
  else if (message) process.stderr.write(`${message}\n`);
  process.exit(0);
}
