// Una sesión efímera por tarea o revisión. Solo stdout contiene eventos de Codex.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { agentEnv, killTree, viaShell } from './claude.mjs';

export function codexArgs({ model, review } = {}) {
  return ['exec', '--json', '--ignore-user-config', '--ephemeral', '--no-subagents',
    '--disable', 'apps', '--disable', 'plugins', '--disable', 'hooks',
    ...(process.platform === 'win32' ? ['-c', 'windows.sandbox=unelevated'] : []),
    '-c', 'approval_policy=never', '--sandbox', review ? 'read-only' : 'workspace-write',
    ...(model ? ['--model', model] : []), '-'];
}

export function parseCodex(log, exitCode) {
  let text = '';
  let error = '';
  let last;
  let turns = 0;
  let resetAt = null;
  for (const line of log.trim().split(/\r?\n/)) {
    if (!line) continue;
    try {
      last = JSON.parse(line);
    } catch {
      return { ok: false, tail: 'Salida JSON de Codex inválida' };
    }
    if (last.type === 'turn.started') text = '';
    if (last.type === 'item.completed' && last.item?.type === 'agent_message' && last.item.phase !== 'commentary') text = last.item.text;
    if (last.type === 'turn.completed') turns++;
    if (last.type === 'turn.failed' || last.type === 'error') {
      error = last.error?.message ?? last.message ?? 'Error de Codex';
      const epoch = last.error?.resets_at;
      if (Number.isSafeInteger(epoch) && epoch > 0) resetAt = new Date(epoch * 1000);
    }
  }
  const ok = exitCode === 0 && last?.type === 'turn.completed' && Boolean(text?.trim());
  const limited = !ok && /usage[ _]limit|hit your limit|quota exceeded|insufficient_quota/i.test(error);
  return { ok, text, result: { turns }, usageLimit: limited ? { resetAt } : null,
    tail: ok ? '' : limited ? 'Cuota de Codex agotada' : 'Codex no completó la sesión. Consulta el log local.' };
}

export function launchCodex(options) {
  const { cwd, env, prompt, logPath, timeoutMs, command = viaShell('codex', codexArgs(options)) } = options;
  const clean = agentEnv(process.env, env);
  for (const key of Object.keys(clean)) {
    if (/^(CODEX_(?!HOME$)|GH_|GITHUB_|OPENAI_|ANTHROPIC_)/i.test(key)) delete clean[key];
  }
  return new Promise((resolve, reject) => {
    const child = spawn(command[0], command[1], { cwd, env: clean, windowsHide: true, detached: process.platform !== 'win32' });
    let log = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) killTree(child.pid);
    }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', chunk => { log += chunk; });
    let diagnostics = '';
    child.stderr.setEncoding('utf8').on('data', chunk => { diagnostics += chunk; });
    child.on('error', err => { diagnostics += err.message; });
    child.stdin.on('error', err => { diagnostics += err.message; });
    child.on('close', exitCode => {
      clearTimeout(timer);
      try {
        if (logPath) {
          appendFileSync(logPath, log + '\n');
          if (diagnostics) appendFileSync(logPath + '.stderr', diagnostics);
        }
        const parsed = parseCodex(log, exitCode);
        resolve({ ...parsed, ok: parsed.ok && !timedOut, timedOut, exitCode });
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(prompt);
  });
}
