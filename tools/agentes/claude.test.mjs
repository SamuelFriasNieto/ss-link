import { describe, expect, test } from 'vitest';
import { agentEnv, claudeArgs, parseRun } from './claude.mjs';

const LIMIT = 'usage limit|hit your limit|limit reached|limit will reset';
const NOW = new Date(2026, 11, 16, 2, 15);
const lines = (...events) => events.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n');
const assistant = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }, { type: 'tool_use', name: 'Bash' }] } });
const result = (over = {}) => ({ type: 'result', subtype: 'success', is_error: false, num_turns: 42, duration_ms: 600_000, result: 'Hecho: PR #30', ...over });

describe('parseRun: qué dice el log stream-json de claude -p', () => {
  test('un final correcto, con turnos y duración', () => {
    const r = parseRun(lines({ type: 'system', subtype: 'init' }, assistant('Empiezo'), result()), LIMIT, NOW);
    expect(r.result).toEqual({ subtype: 'success', isError: false, turns: 42, durationMs: 600_000, text: 'Hecho: PR #30' });
    expect(r.ok).toBe(true);
    expect(r.usageLimit).toBeNull();
  });

  test('sin mensaje result (proceso cortado) o con un final de error, no es correcto', () => {
    expect(parseRun(lines(assistant('a medias')), LIMIT, NOW).ok).toBe(false);
    expect(parseRun(lines(result({ subtype: 'error_max_turns', is_error: true })), LIMIT, NOW).ok).toBe(false);
    expect(parseRun('', LIMIT, NOW).result).toBeNull();
  });

  test('el final legible: los textos del agente y el resultado, sin las llamadas a herramientas, y las líneas que no son JSON', () => {
    const r = parseRun(lines('aviso de stderr', assistant('Paso 1\nPaso 2'), result()), LIMIT, NOW);
    expect(r.tail).toBe('aviso de stderr\nPaso 1\nPaso 2\nHecho: PR #30');
    const many = lines(...Array.from({ length: 100 }, (_, i) => assistant(`línea ${i}`)));
    expect(parseRun(many, LIMIT, NOW, 5).tail.split('\n')).toEqual(['línea 95', 'línea 96', 'línea 97', 'línea 98', 'línea 99']);
  });

  test('límite de uso con la hora de reinicio en segundos (formato «…|<epoch>»)', () => {
    const epoch = Math.floor(new Date(2026, 11, 16, 4, 0).getTime() / 1000);
    const r = parseRun(lines(result({ is_error: true, result: `Claude AI usage limit reached|${epoch}` })), LIMIT, NOW);
    expect(r.usageLimit).toEqual({ resetAt: new Date(2026, 11, 16, 4, 0) });
    expect(r.ok).toBe(false);
  });

  test('límite de uso con «resets 3am» o «resets at 3:30pm»: la siguiente vez que llegue esa hora', () => {
    const am = parseRun(lines(assistant("You've hit your limit · resets 3am (Europe/Madrid)")), LIMIT, NOW);
    expect(am.usageLimit).toEqual({ resetAt: new Date(2026, 11, 16, 3, 0) });
    const pm = parseRun(lines(result({ is_error: true, result: 'Usage limit reached. Your limit will reset at 3:30pm' })), LIMIT, NOW);
    expect(pm.usageLimit).toEqual({ resetAt: new Date(2026, 11, 16, 15, 30) });
    const tomorrow = parseRun(lines(assistant('hit your limit · resets 1am')), LIMIT, NOW);
    expect(tomorrow.usageLimit).toEqual({ resetAt: new Date(2026, 11, 17, 1, 0) });
  });

  test('límite de uso sin hora', () => {
    expect(parseRun(lines(result({ is_error: true, result: 'Usage limit reached' })), LIMIT, NOW).usageLimit).toEqual({ resetAt: null });
  });

  test('hablar de límites en medio del trabajo no cuenta: solo al final', () => {
    const r = parseRun(lines(assistant('Reviso el usage limit del servidor'), assistant('Sigo'), result()), LIMIT, NOW);
    expect(r.usageLimit).toBeNull();
  });
});

describe('agentEnv: el agente nunca queda enlazado a una sesión de Claude Code que le pase sus permisos a una persona', () => {
  const parent = {
    PATH: 'C:\\bin',
    TEMP: 'C:\\tmp',
    CLAUDECODE: '1',
    CLAUDE_PID: '2700',
    CLAUDE_EFFORT: 'high',
    AI_AGENT: 'claude-code',
    CLAUDE_CODE_CHILD_SESSION: '1',
    CLAUDE_CODE_SESSION_ATTENDED: '1',
    CLAUDE_CODE_SESSION_ID: 'abc',
    CLAUDE_CODE_MESSAGING_SOCKET: '\\\\.\\pipe\\x',
    CLAUDE_CODE_MESSAGING_TOKEN: 'secreto',
    CLAUDE_CODE_CHILD_NOTES_DIR: 'C:\\notas',
    CLAUDE_CODE_ENTRYPOINT: 'cli',
    CLAUDE_CODE_EXECPATH: 'C:\\claude.exe',
    CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS: '0',
  };

  test('quita lo que enlaza con la sesión que lo lanzó y añade lo del orquestador', () => {
    expect(agentEnv(parent, { SS_LINK_AGENTE: '1' })).toEqual({ PATH: 'C:\\bin', TEMP: 'C:\\tmp', ENABLE_CLAUDEAI_MCP_SERVERS: 'false', SS_LINK_AGENTE: '1' });
  });

  test('sin sesión de Claude Code (lanzado desde una terminal), solo añade', () => {
    expect(agentEnv({ PATH: 'p' }, { SS_LINK_RECURSOS: 'r' })).toEqual({ PATH: 'p', ENABLE_CLAUDEAI_MCP_SERVERS: 'false', SS_LINK_RECURSOS: 'r' });
  });

  test('sin los conectores de claude.ai (Gmail, Drive…), también si la cuenta los tuviera activados por entorno', () => {
    expect(agentEnv({ ENABLE_CLAUDEAI_MCP_SERVERS: 'true' }, {}).ENABLE_CLAUDEAI_MCP_SERVERS).toBe('false');
  });
});

describe('claudeArgs: el agente de noche, sin la configuración personal de la cuenta en la que corre', () => {
  const args = claudeArgs({ model: 'sonnet', maxTurns: 150 });

  test('sin preguntar permisos, con salida stream-json y los límites del orquestador', () => {
    expect(args).toEqual(expect.arrayContaining(['-p', '--permission-mode', 'bypassPermissions', '--output-format', 'stream-json', '--verbose']));
    expect(args.join(' ')).toContain('--model sonnet');
    expect(args.join(' ')).toContain('--max-turns 150');
  });

  test('solo la configuración del repositorio (ni plugins, ni hooks, ni permisos del usuario) y ningún servidor MCP (ni Gmail ni Drive)', () => {
    expect(args.join(' ')).toContain('--setting-sources project,local');
    expect(args).toContain('--strict-mcp-config');
    expect(args).not.toContain('--mcp-config');
  });
});
