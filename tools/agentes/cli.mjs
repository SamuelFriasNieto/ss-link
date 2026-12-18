// Arranque del orquestador (ADR 0045):
//   pnpm --filter @ss-link/tools agentes                      ← trabaja hasta que no quedan tickets o llega al tope
//   pnpm --filter @ss-link/tools agentes -- --un-ticket=<n>   ← solo ese issue, sin mirar la ventana horaria
//   pnpm --filter @ss-link/tools agentes -- --simular         ← selección, worktree y pnpm, sin claude ni escrituras en GitHub
//   --config=<ruta> (o SS_LINK_AGENTE_CONFIG): config.json; por defecto C:\ss-agente\config.json
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realGit } from '../harness/git.mjs';
import { realClaude, viaShell } from './claude.mjs';
import { runCodexTicket } from './codex-ticket.mjs';
import { loadConfig } from './config.mjs';
import { createGitHub, realGh } from './github.mjs';
import { runNight, summaryName } from './orquestador.mjs';

const DEFAULT_CONFIG = 'C:\\ss-agente\\config.json';
const MAX_OUTPUT = 64 * 1024 * 1024;

export function parseArgs(argv, env) {
  const options = { only: null, simulate: false, config: env.SS_LINK_AGENTE_CONFIG || DEFAULT_CONFIG };
  for (const arg of argv) {
    if (arg === '--') continue; // pnpm lo pasa tal cual
    const [name, value] = arg.split(/=(.*)/s);
    if (name === '--simular') options.simulate = true;
    else if (name === '--config' && value) options.config = value;
    else if (name === '--un-ticket') {
      if (!/^\d+$/.test(value ?? '')) throw new Error(`--un-ticket necesita un número de issue, no «${value ?? ''}»`);
      options.only = Number(value);
    } else throw new Error(`Argumento desconocido: ${arg}. Usa --un-ticket=<n>, --simular o --config=<ruta>.`);
  }
  return options;
}

export const nodeMajorOk = (version) => Number(/^v?(\d+)/.exec(version)?.[1]) >= 24;

/** Ejecuta una orden de la línea de órdenes (por `cmd.exe` en Windows: pnpm y claude pueden ser .cmd). */
function exec(cmd, args, cwd) {
  const [command, commandArgs] = viaShell(cmd, args);
  const r = spawnSync(command, commandArgs, { cwd, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  return { ok: r.status === 0, output: `${r.stdout ?? ''}\n${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}` };
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2), process.env);
  const cfg = loadConfig(options.config, process.env);
  mkdirSync(cfg.rutas.logs, { recursive: true });
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const log = (line) => {
    const stamped = `[${new Date().toLocaleTimeString('es-ES')}] ${line}`;
    console.log(stamped);
    appendFileSync(join(cfg.rutas.logs, `${day}-orquestador.log`), `${stamped}\n`);
  };
  const repo = cfg.rutas.repo;

  const deps = {
    gh: createGitHub(realGh(repo), { dryRun: options.simulate, log }),
    git: realGit(repo),
    pnpm: (args, cwd) => exec('pnpm', args, cwd),
    claude: realClaude,
    codex: runCodexTicket,
    checkEnv: () => {
      const problems = [];
      const gh = exec('gh', ['auth', 'status'], repo);
      if (!gh.ok) problems.push(`gh no tiene sesión (gh auth status): ${gh.output.trim().split('\n')[0]}`);
      if (!exec(cfg.proveedor, ['--version'], repo).ok) problems.push('no se puede ejecutar ' + cfg.proveedor);
      if (cfg.proveedor === 'codex' && !exec('codex', ['login', 'status'], repo).ok) problems.push('falta la sesión de Codex');
      if (!exec('git', ['ls-remote', '--exit-code', '--heads', 'origin', 'agentes'], repo).ok) problems.push('no existe la rama agentes en origin (fase 0 del LEEME)');
      if (!nodeMajorOk(process.version)) problems.push(`hace falta Node 24 o posterior, y es ${process.version}`);
      return problems;
    },
    clock: { now: () => new Date(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) },
    pid: process.pid,
    isAlive,
    log,
  };
  const night = await runNight(cfg, deps, options);
  log(`Resumen en ${join(cfg.rutas.logs, summaryName(night.started))}. Final: ${night.end}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
