import { writeFileSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { screenshot } from './capturas.mjs';
import { runCodexTicket } from './codex-ticket.mjs';

const base = 'a'.repeat(40);
const tree = 'b'.repeat(40);
const path = '.claude/reviews/agent_issue-7/' + tree + '.md';
const request = 'Lanza el subagente ' + String.fromCharCode(96) + 'revisor' + String.fromCharCode(96) +
  ' (sin contexto previo) con exactamente estos valores:\n  base=' + base + ' tree=' + tree + ' round=1 report=' + path;
const report = ['---', 'tree: ' + tree, 'base: ' + base, 'round: 1', 'blocking: false', 'level: completo', '---',
  '# Revisión ronda 1', '## Críticos', 'Ninguno', '## Importantes', 'Ninguno.', '## Menores', 'Ninguno', '## ¿Hacía falta ADR?', 'No', '## Resumen', 'Revisado'].join('\n');
const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function scenario({ file = 'src/x.ts', review = report, answer = 'LISTO\n## Qué cambia y por qué\nTrabajo\n## Cómo se ha probado\nTests' } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'ticket-'));
  dirs.push(cwd);
  const calls = [];
  const prs = [];
  let pushes = 0;
  const git = args => {
    calls.push(args);
    if (args.includes('--git-path')) {
      const file = join(cwd, 'hook');
      writeFileSync(file, 'node tools/harness/gate.mjs ' + (args.at(-1).endsWith('push') ? 'push' : 'git-hook'));
      return file;
    }
    if (args[0] === 'branch') return 'agent/issue-7';
    if (args[0] === 'diff') return file;
    if (args[0] === 'rev-parse') return tree;
    if (args[0] === 'push' && ++pushes === 1) throw Object.assign(new Error('pre-push'), { stderr: request });
    return '';
  };
  const launch = async opts => {
    calls.push(opts);
    const value = opts.review ? review : Array.isArray(answer) ? answer.shift() : answer;
    return typeof value === 'string' ? { ok: true, text: value, result: { turns: 1 } } : value;
  };
  const gh = { context: () => 'TAREA', createPr: p => prs.push(p) };
  const run = resume => runCodexTicket({ resume, cwd, gh, issue: { number: 7, title: 'Título' }, env: {}, timeoutMs: 30000 }, { git, launch });
  return { run, calls, prs, cwd };
}

test('revisa en otra sesión con los valores del gancho y publica solo en agentes', async () => {
  const s = scenario();
  expect((await s.run()).ok).toBe(true);
  const reviewer = s.calls.find(c => c.review);
  expect(reviewer.prompt).toContain(request.split('\n')[1].trim());
  expect(reviewer.prompt).not.toContain('TAREA');
  expect(readFileSync(join(s.cwd, path), 'utf8')).toContain(report);
  expect(s.prs[0]).toMatchObject({ base: 'agentes', head: 'agent/issue-7', body: expect.stringContaining('Revisado') });
  expect(s.calls.filter(c => c[0] === 'push')).toHaveLength(2);
  expect(s.prs[0].body).toContain('Ronda 1 (no bloqueante)');
});

test.each([{ file: 'tools/agentes/cli.mjs' }, { file: 'copia.sav' }, { answer: 'No pude' },
  { review: report.replace(/## Críticos[\s\S]+## Menores/, '## Menores') },
  { review: report.replace('Ninguno.', '- x.ts:1 falla') },
  { review: 'aprobado' }, { review: report.replace(tree, base) }])('no publica con %j', async opts => {
  const s = scenario(opts);
  expect((await s.run()).ok).toBe(false);
  expect(s.prs).toEqual([]);
  expect(s.calls.filter(c => c[0] === 'push').length).toBeLessThan(2);
});

test('las capturas deben ser PNG y solo se publica la hoja acordada', () => {
  const { cwd } = scenario();
  expect(screenshot(cwd)).toBeNull();
  writeFileSync(join(cwd, 'pr.png'), 'partida');
  expect(() => screenshot(cwd)).toThrow(/PNG/);
});

test('rechaza un ticket real sin los ganchos instalados antes de lanzar Codex', async () => {
  const { cwd } = scenario();
  const result = await runCodexTicket({ cwd, env: {} });
  expect(result).toMatchObject({ ok: false, tail: expect.stringMatching(/gancho/) });
});

test('al reanudar, el desarrollador recibe el informe anterior y lo incluye en el PR', async () => {
  const s = scenario();
  const previous = report.replace('blocking: false', 'blocking: true').replace('Ninguno.', 'Corregir x.ts');
  expect((await s.run(previous)).ok).toBe(true);
  expect(s.calls.find(call => call.prompt).prompt).toContain(previous);
  expect(s.prs[0].body).toContain('Ronda 1 (bloqueante)');
});

test('si una técnica falla se prueba otra en el mismo worktree sin perder el contexto de la revisión', async () => {
  const s = scenario({ answer: ['REINTENTO_TECNICO\nUna entrega supera el tope', 'LISTO\n## Qué cambia y por qué\nTope\n## Cómo se ha probado\nTests'] });
  const result = await s.run('Revisar el límite');
  expect(result.ok).toBe(true);
  const dev = s.calls.filter(c => c.prompt && !c.review);
  expect(dev).toHaveLength(2);
  expect(dev[1].cwd).toBe(dev[0].cwd);
  expect(dev[1].prompt).toContain('Una entrega supera el tope');
  expect(dev[1].prompt).toContain('Revisar el límite');
  expect(dev[1].prompt).toContain('decisiones funcionales');
  expect(dev[1].timeoutMs).toBeLessThanOrEqual(dev[0].timeoutMs);
  expect(result.result.turns).toBe(3);
});

test('la recuperación técnica se limita a una vez', async () => {
  const s = scenario({ answer: 'REINTENTO_TECNICO\nFaltan datos' });
  expect(await s.run()).toMatchObject({ ok: false, blocked: true, result: { turns: 2 } });
  expect(s.calls.filter(c => c.prompt)).toHaveLength(2);
  expect(s.prs).toEqual([]);
});

test.each(['decisión funcional pendiente', 'riesgo para la partida', 'requiere tocar el harness'])('respeta el bloqueo por %s', async why => {
  const s = scenario({ answer: 'BLOQUEADO\n' + why });
  expect(await s.run()).toMatchObject({ ok: false, blocked: true, tail: expect.stringContaining(why), result: { turns: 1 } });
  expect(s.calls.filter(c => c.prompt)).toHaveLength(1);
  expect(s.prs).toEqual([]);
});

test.each([
  [{ ok: false, timedOut: true }, 1],
  [{ ok: false, usageLimit: { resetAt: null }, result: { turns: 1 } }, 2],
])('conserva los turnos si se interrumpe la recuperación por %j', async (failure, turns) => {
  const s = scenario({ answer: ['REINTENTO_TECNICO\nQueda una alternativa', failure] });
  const result = await s.run();
  expect(result).toMatchObject({ ...failure, result: { turns } });
  expect(s.prs).toEqual([]);
});
