// Lanzar `claude -p` en un worktree y leer su log stream-json (ADR 0045).
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';

const TAIL = 60;

const parseLine = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

/** Hora de reinicio del límite de uso, si el mensaje la da: `…|<epoch>` o «resets 3am», «reset at 3:30pm». */
function resetTime(text, now) {
  const epoch = /\|(\d{9,})/.exec(text);
  if (epoch) return new Date(Number(epoch[1]) * 1000);
  const m = /\bresets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(text);
  if (!m) return null;
  let hour = Number(m[1]) % 12;
  if (!m[3]) hour = Number(m[1]);
  else if (m[3].toLowerCase() === 'pm') hour += 12;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, Number(m[2] ?? 0));
  if (at <= now) at.setDate(at.getDate() + 1);
  return at;
}

/**
 * Lo que dice el log de una ejecución: el mensaje `result` final, si se ha llegado al límite de uso de la suscripción
 * (solo cuenta al final: un error en el `result` o, si no lo hay, las últimas líneas) y el final legible para un comentario.
 * @param {string} text  el log (una línea JSON por evento; las que no lo son, como avisos de stderr, se conservan)
 * @param {string} limitPattern  expresión regular del límite de uso
 */
export function parseRun(text, limitPattern, now, tailLines = TAIL) {
  const readable = [];
  let result = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const e = parseLine(line);
    if (!e) {
      readable.push(line);
    } else if (e.type === 'assistant') {
      for (const c of e.message?.content ?? []) if (c.type === 'text' && c.text) readable.push(...c.text.split(/\r?\n/));
    } else if (e.type === 'result') {
      result = { subtype: e.subtype, isError: Boolean(e.is_error), turns: e.num_turns ?? 0, durationMs: e.duration_ms ?? 0, text: e.result ?? '' };
      if (result.text) readable.push(...result.text.split(/\r?\n/));
    }
  }
  const tail = readable.slice(-tailLines).join('\n');
  const ending = result ? (result.isError ? result.text : '') : readable.slice(-3).join('\n');
  const limited = ending && new RegExp(limitPattern, 'i').test(ending);
  return {
    result,
    ok: Boolean(result && result.subtype === 'success' && !result.isError),
    usageLimit: limited ? { resetAt: resetTime(ending, now) } : null,
    tail,
  };
}

/**
 * Orden y argumentos para lanzar `cmd`. En Windows, por `cmd.exe`: `claude` y `pnpm` pueden ser .cmd (npm, corepack),
 * que no se lanzan sin intérprete. Solo para argumentos sin espacios ni caracteres especiales.
 */
export function viaShell(cmd, args) {
  return process.platform === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', cmd, ...args]] : [cmd, args];
}

/**
 * Variables con las que una sesión de Claude Code se enlaza con los `claude` que lanza: con ellas, el agente le pasa sus
 * peticiones de permiso a la persona de esa sesión (un diálogo que bloquea la orden si nadie contesta en 2 minutos), en
 * lugar de decidir por su modo de permisos. Las demás variables `CLAUDE_CODE_*` (configuración) se conservan.
 */
const SESSION_LINK = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|AI_AGENT|CLAUDE_CODE_(CHILD_.*|SESSION_.*|MESSAGING_.*|ENTRYPOINT|EXECPATH|STARTER_.*))$/i;

/**
 * Entorno del agente: el del orquestador sin enlace a ninguna sesión, más `extra`. De noche, nadie va a contestar. Sin los
 * conectores de claude.ai (Gmail, Drive…), además de `--strict-mcp-config`, por si una versión de Claude Code los cargara.
 */
export function agentEnv(parent, extra) {
  const own = Object.fromEntries(Object.entries(parent).filter(([name]) => !SESSION_LINK.test(name)));
  return { ...own, ENABLE_CLAUDEAI_MCP_SERVERS: 'false', ...extra };
}

/** Cierra un proceso y todo su árbol (también las ventanas de Electron que haya abierto). */
export function killTree(pid) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      /* ya no existe */
    }
  }
}

/**
 * Argumentos de `claude`. El agente corre en la cuenta de Windows de Samuel (ADR 0045): solo carga la configuración del
 * repositorio (`--setting-sources project,local`: ni sus plugins, ni sus hooks, ni sus permisos) y ningún servidor MCP
 * (`--strict-mcp-config`: ni los conectores de claude.ai como Gmail o Drive, que un prompt ajeno podría usar).
 */
export function claudeArgs({ model, maxTurns }) {
  return [
    '-p',
    '--model', model,
    '--max-turns', String(maxTurns),
    '--output-format', 'stream-json',
    '--verbose',
    '--permission-mode', 'bypassPermissions',
    '--setting-sources', 'project,local',
    '--strict-mcp-config',
  ];
}

/**
 * Ejecuta `claude -p` con `prompt` por la entrada estándar. Su salida va a `logPath` y se devuelve.
 * @returns {Promise<{ timedOut: boolean, exitCode: number | null, log: string }>}
 */
export function realClaude({ cwd, prompt, env, logPath, timeoutMs, model, maxTurns }) {
  const args = claudeArgs({ model, maxTurns });
  return new Promise((resolve) => {
    const [command, commandArgs] = viaShell('claude', args);
    const child = spawn(command, commandArgs, { cwd, env: agentEnv(process.env, env), detached: process.platform !== 'win32' });
    const out = createWriteStream(logPath, { flags: 'a' });
    let log = '';
    const take = (chunk) => {
      out.write(chunk);
      log += chunk.toString('utf8');
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);
    child.on('error', (err) => take(Buffer.from(`\nNo se pudo lanzar claude: ${err.message}\n`)));
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      out.end(() => resolve({ timedOut, exitCode, log }));
    });
    // si claude sale antes de leer el prompt (p. ej., sin sesión), el EPIPE no debe tumbar el orquestador
    child.stdin.on('error', (err) => take(Buffer.from(`\nNo se pudo pasar el prompt a claude: ${err.message}\n`)));
    child.stdin.end(prompt);
  });
}
