import { expect, test } from 'vitest';
import { codexArgs, parseCodex, launchCodex } from './codex.mjs';

const done = JSON.stringify({ type: 'turn.completed' });
const message = JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'OK' } });

test('sesión aislada con el modelo de Codex y la tarea por stdin', () => {
  const args = codexArgs({ model: 'gpt-test' });
  expect(args).toContain('--ignore-user-config');
  expect(args).toContain('workspace-write');
  expect(args).toContain('gpt-test');
  expect(args.at(-1)).toBe('-');
  expect(codexArgs({ review: true })).toContain('read-only');
});

test('solo acepta la respuesta final de un turno completo y código cero', () => {
  const lines = message + '\n' + done;
  expect(parseCodex(lines, 0)).toMatchObject({ ok: true, text: 'OK' });
  expect(parseCodex(lines, 1).ok).toBe(false);
  expect(parseCodex(message, 0).ok).toBe(false);
  expect(parseCodex(done, 0).ok).toBe(false);
  expect(parseCodex(lines + '\n{"type":"turn.failed","error":{"message":"usage_limit_reached"}}', 1).usageLimit).toEqual({ resetAt: null });
});

test('ejecutable real con doble local, sin credenciales ni red', async () => {
  const out = await launchCodex({ cwd: process.cwd(), prompt: 'hola', timeoutMs: 5000,
    command: [process.execPath, ['-e', 'process.stdin.resume(); console.log(' + JSON.stringify(message + '\n' + done) + ')']] });
  expect(out).toMatchObject({ ok: true, text: 'OK', exitCode: 0 });
});
