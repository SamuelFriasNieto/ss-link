import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { loadConfig } from './config.mjs';
import { CI_MARK, renderPrompt, runNight } from './orquestador.mjs';

const OWNER = 'SamuelFriasNieto';
const READY = 'ready-for-agent';
const WORKING = 'agente-trabajando';
const HUMAN = 'needs-human';

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Raíz temporal con recursos válidos y la configuración que pida `over`. */
function setup(over = {}) {
  const raiz = mkdtempSync(join(tmpdir(), 'sslink-noche-'));
  dirs.push(raiz);
  const recursos = join(raiz, 'recursos');
  mkdirSync(join(recursos, 'roms'), { recursive: true });
  writeFileSync(join(recursos, 'roms', 'ss.nds'), 'x');
  writeFileSync(join(recursos, 'recursos.json'), JSON.stringify({ roms: [{ id: 'ss', ruta: 'roms/ss.nds' }], partidas: [] }));
  writeFileSync(join(raiz, 'config.json'), JSON.stringify({ rutas: { raiz }, ...over }));
  return loadConfig(join(raiz, 'config.json'));
}

const issue = (number, over = {}) => ({
  number,
  title: `Ticket ${number}`,
  state: 'OPEN',
  author: OWNER,
  body: '',
  labels: [READY],
  assignees: [],
  labelEvents: [{ action: 'labeled', label: READY, actor: OWNER }],
  blockedBy: [],
  ...over,
});

const clone = (x) => structuredClone(x);
const resultLine = (over = {}) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, num_turns: 30, duration_ms: 1_800_000, result: 'Hecho', ...over });
const textLine = (text) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } });

/**
 * Mundo falso: GitHub, git, pnpm, claude, reloj. `agent(n, opts, w)` hace lo que haría el agente con el issue `n` y
 * devuelve { log, timedOut }. `onSleep(w)` cambia el mundo mientras el orquestador espera.
 */
function world({ issues = [], prs = [], runs = {}, ahead = 0, mergeable = 'MERGEABLE', comments = {}, agent = () => ({ log: resultLine() }), onSleep = () => {}, start = new Date(2026, 11, 16, 1, 0), pnpmFails = null, envErrors = [], alive = () => false } = {}) {
  const w = {
    issues: new Map(issues.map((i) => [i.number, clone(i)])),
    prs: clone(prs),
    runs: { ...runs },
    ahead,
    mergeable,
    comments: new Map(Object.entries(comments).map(([k, v]) => [Number(k), [...v]])),
    syncPr: null,
    nextPr: 100,
    writes: [],
    claudeCalls: [],
    gitCalls: [],
    pnpmCalls: [],
    sleeps: [],
    remoteBranches: new Set(),
    logLines: [],
    t: start.getTime(),
  };
  const write = (...call) => w.writes.push(call);
  const labels = (n) => w.issues.get(n).labels;
  const pr = (n) => w.prs.find((p) => p.number === n);
  w.gh = {
    authStatus: () => '',
    whoami: () => OWNER,
    openIssueNumbers: () => new Set([...w.issues.values()].filter((i) => i.state === 'OPEN').map((i) => i.number)),
    issuesWithLabel: (label) => [...w.issues.values()].filter((i) => i.state === 'OPEN' && i.labels.includes(label)).map(clone),
    issue: (n) => clone(w.issues.get(n)),
    agentPrs: () => w.prs.map((p) => ({ number: p.number, state: p.state, head: p.head, sha: p.sha ?? `sha-${p.number}`, issue: Number(/issue-(\d+)$/.exec(p.head)[1]) })),
    prFiles: (n) => pr(n).files ?? [],
    comments: (n) => w.comments.get(n) ?? [],
    lastRun: (sha) => w.runs[sha] ?? null,
    failedLog: (id) => `run ${id}\nFAIL tools/x.test.mjs\nAssertionError: boom`,
    aheadBy: () => w.ahead,
    openPr: () => w.syncPr,
    mergeable: () => w.mergeable,
    comment: (n, body) => {
      write('comment', n, body);
      w.comments.set(n, [...(w.comments.get(n) ?? []), body]);
    },
    addLabels: (n, ls) => {
      write('addLabels', n, ls);
      for (const l of ls) if (!labels(n).includes(l)) labels(n).push(l);
    },
    removeLabels: (n, ls) => {
      write('removeLabels', n, ls);
      w.issues.get(n).labels = labels(n).filter((l) => !ls.includes(l));
    },
    assign: (n, login) => {
      write('assign', n, login);
      w.issues.get(n).assignees.push(login);
    },
    unassign: (n, login) => {
      write('unassign', n, login);
      w.issues.get(n).assignees = w.issues.get(n).assignees.filter((a) => a !== login);
    },
    close: (n, body) => {
      write('close', n, body);
      w.issues.get(n).state = 'CLOSED';
    },
    mergeAuto: (n, method) => {
      write('mergeAuto', n, method);
      if (w.mergeable === 'CONFLICTING' && w.syncPr?.number === n) throw new Error('Pull request is not mergeable');
      if (pr(n)) pr(n).auto = method;
      if (w.syncPr?.number === n) w.ahead = 0;
    },
    autoMerge: (n) => {
      if (w.autoMergeThrows) throw new Error('API caída');
      return Boolean(pr(n)?.auto);
    },
    disableAuto: (n) => {
      if (w.disableAutoThrows) throw new Error('Pull request is not in the correct state');
      write('disableAuto', n);
      if (pr(n)) pr(n).auto = null;
    },
    createPr: ({ head, base }) => {
      write('createPr', head, base);
      w.syncPr = { number: w.nextPr++, mergeable: 'UNKNOWN' };
      return w.syncPr.number;
    },
  };
  w.deps = {
    gh: w.gh,
    git: (args) => {
      w.gitCalls.push(args);
      if (args[0] === 'worktree' && args[1] === 'add') mkdirSync(args[4], { recursive: true });
      if (args[0] === 'worktree' && args[1] === 'remove') rmSync(args.at(-1), { recursive: true, force: true });
      if (args[0] === 'rev-parse' && args.includes('--verify')) {
        const ref = args.at(-1).replace('refs/remotes/origin/', '');
        if (!w.remoteBranches.has(ref)) throw new Error('no existe');
      }
      return '';
    },
    pnpm: (args, cwd) => {
      w.pnpmCalls.push({ args, cwd });
      return pnpmFails && args[0] === pnpmFails ? { ok: false, output: 'ERR_PNPM_OUTDATED_LOCKFILE' } : { ok: true, output: '' };
    },
    claude: async (opts) => {
      w.claudeCalls.push(opts);
      w.writes.push(['claude', opts.cwd]);
      const n = Number(/issue-(\d+)$/.exec(opts.cwd)[1]);
      const r = agent(n, opts, w) ?? {};
      return { timedOut: false, exitCode: 0, log: '', ...r };
    },
    checkEnv: () => envErrors,
    clock: {
      now: () => new Date(w.t),
      sleep: async (ms) => {
        w.sleeps.push(ms);
        w.t += ms;
        onSleep(w);
      },
    },
    pid: 4242,
    isAlive: alive,
    log: (line) => w.logLines.push(line),
  };
  return w;
}

/** El agente abre su PR contra agentes con `files`. */
const opensPr = (files = ['packages/features/x/src/logic/index.ts']) => (n, _opts, w) => {
  w.prs.push({ number: 30 + n, state: 'OPEN', head: `agent/issue-${n}`, files });
  return { log: resultLine() };
};

const writesOf = (w, kind) => w.writes.filter((c) => c[0] === kind);

describe('trabajar un ticket', () => {
  test('con PR al terminar bien: lo reclama, prepara el worktree, lanza claude, une con --auto --squash y recoge', async () => {
    const cfg = setup();
    const w = world({
      issues: [issue(7)],
      agent: (n, opts, world_) => {
        world_.t += 30 * 60_000;
        return opensPr()(n, opts, world_);
      },
    });
    const night = await runNight(cfg, w.deps);

    expect(writesOf(w, 'assign')).toEqual([['assign', 7, OWNER]]);
    expect(writesOf(w, 'addLabels')[0]).toEqual(['addLabels', 7, [WORKING]]);
    expect(w.gitCalls).toContainEqual(['worktree', 'add', '-B', 'agent/issue-7', join(cfg.rutas.trabajo, 'issue-7'), 'origin/agentes']);
    expect(w.pnpmCalls.map((c) => c.args)).toEqual([['install', '--frozen-lockfile'], ['fetch-core']]);

    const [call] = w.claudeCalls;
    expect(call.cwd).toBe(join(cfg.rutas.trabajo, 'issue-7'));
    expect(call.env).toEqual({ SS_LINK_AGENTE: '1', SS_LINK_RECURSOS: cfg.rutas.recursos });
    expect(call.model).toBe('sonnet');
    expect(call.maxTurns).toBe(150);
    expect(call.timeoutMs).toBe(120 * 60_000);
    expect(call.logPath).toBe(join(cfg.rutas.logs, '2026-12-16-issue-7.jsonl'));
    expect(call.prompt).toContain('#7 «Ticket 7»');
    expect(call.prompt).toContain('agent/issue-7');
    expect(call.prompt).not.toMatch(/\{\{/);

    expect(writesOf(w, 'mergeAuto')).toEqual([['mergeAuto', 37, 'squash']]);
    expect(w.issues.get(7).labels).not.toContain(WORKING);
    expect(w.issues.get(7).labels).not.toContain(HUMAN);
    expect(w.gitCalls).toContainEqual(['worktree', 'remove', '--force', join(cfg.rutas.trabajo, 'issue-7')]);
    expect(existsSync(join(cfg.rutas.trabajo, 'issue-7'))).toBe(false);
    expect(night.end).toMatch(/no quedan tickets/);
    expect(night.entries[0]).toMatchObject({ issue: 7, outcome: expect.stringMatching(/PR #37/), turns: 30, minutes: 30 });
  });

  test('una rama que ya existe en el remoto se retoma desde ella', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(7)], agent: opensPr() });
    w.remoteBranches.add('agent/issue-7');
    await runNight(cfg, w.deps);
    expect(w.gitCalls).toContainEqual(['worktree', 'add', '-B', 'agent/issue-7', join(cfg.rutas.trabajo, 'issue-7'), 'origin/agent/issue-7']);
  });

  test('si el agente pone needs-human, su PR no se une aunque exista', async () => {
    const cfg = setup();
    const w = world({
      issues: [issue(7)],
      agent: (n, opts, world_) => {
        opensPr()(n, opts, world_);
        world_.issues.get(n).labels.push(HUMAN);
        return { log: resultLine() };
      },
    });
    await runNight(cfg, w.deps);
    expect(writesOf(w, 'mergeAuto')).toEqual([]);
    expect(w.issues.get(7).labels).toEqual([READY, HUMAN]);
  });

  test('si se agota el tiempo, no se une el PR que haya: needs-human con el final del log', async () => {
    const cfg = setup();
    const w = world({
      issues: [issue(7)],
      agent: (n, opts, world_) => {
        opensPr()(n, opts, world_);
        return { timedOut: true, log: textLine('Sigo con el test de la pareja') };
      },
    });
    const night = await runNight(cfg, w.deps);
    expect(writesOf(w, 'mergeAuto')).toEqual([]);
    expect(w.issues.get(7).labels).toContain(HUMAN);
    expect(w.issues.get(7).labels).not.toContain(WORKING);
    const [comment] = w.comments.get(7);
    expect(comment).toMatch(/tiempo/);
    expect(comment).toContain('Sigo con el test de la pareja');
    expect(night.entries[0].outcome).toMatch(/needs-human/);
  });

  test('si claude termina con error, aunque haya PR, no se une', async () => {
    const cfg = setup();
    const w = world({
      issues: [issue(7)],
      agent: (n, opts, world_) => {
        opensPr()(n, opts, world_);
        return { log: resultLine({ subtype: 'error_max_turns', is_error: true, result: '' }) };
      },
    });
    await runNight(cfg, w.deps);
    expect(writesOf(w, 'mergeAuto')).toEqual([]);
    expect(w.comments.get(7)[0]).toMatch(/error_max_turns/);
  });

  test('un PR que toca el harness no se une solo: lo une Samuel', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(7)], agent: opensPr(['packages/features/x/src/a.ts', 'tools/harness/gate.mjs']) });
    await runNight(cfg, w.deps);
    expect(writesOf(w, 'mergeAuto')).toEqual([]);
    expect(w.issues.get(7).labels).toContain(HUMAN);
    expect(w.comments.get(7)[0]).toMatch(/harness[\s\S]*tools\/harness\/gate\.mjs/);
  });

  test('un PR con tantos archivos que la lista puede estar incompleta no se une solo', async () => {
    const cfg = setup();
    const many = Array.from({ length: 3000 }, (_, i) => `packages/features/x/src/f${i}.ts`);
    const w = world({ issues: [issue(7)], agent: opensPr(many) });
    await runNight(cfg, w.deps);
    expect(writesOf(w, 'mergeAuto')).toEqual([]);
    expect(w.issues.get(7).labels).toContain(HUMAN);
  });

  test('sin PR ni needs-human: comentario con el final del log y needs-human', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(7)], agent: () => ({ log: [textLine('No encuentro la dirección'), resultLine({ result: 'Lo dejo aquí' })].join('\n') }) });
    await runNight(cfg, w.deps);
    expect(w.issues.get(7).labels).toContain(HUMAN);
    expect(w.comments.get(7)[0]).toMatch(/sin PR/);
    expect(w.comments.get(7)[0]).toContain('No encuentro la dirección');
  });

  test('si pnpm falla en el worktree, needs-human sin lanzar a claude', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(7)], pnpmFails: 'install' });
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toEqual([]);
    expect(w.issues.get(7).labels).toContain(HUMAN);
    expect(w.comments.get(7)[0]).toMatch(/ERR_PNPM_OUTDATED_LOCKFILE/);
    expect(existsSync(join(cfg.rutas.trabajo, 'issue-7'))).toBe(false);
  });

  test('los informes de revisión de la rama se guardan fuera del worktree y vuelven en la siguiente vez', async () => {
    const cfg = setup();
    const w = world({
      issues: [issue(7)],
      agent: (n, opts) => {
        const dir = join(opts.cwd, '.claude', 'reviews', 'agent_issue-7');
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'arbol.md'), 'informe');
        return { log: resultLine() };
      },
    });
    await runNight(cfg, w.deps);
    expect(readFileSync(join(cfg.rutas.revisiones, 'agent_issue-7', 'arbol.md'), 'utf8')).toBe('informe');

    // otra noche: el ticket vuelve (needs-human quitado a mano) y el worktree nuevo trae el informe
    const seen = [];
    const w2 = world({ issues: [issue(7)], agent: (n, opts) => seen.push(existsSync(join(opts.cwd, '.claude', 'reviews', 'agent_issue-7', 'arbol.md'))) });
    await runNight(cfg, w2.deps);
    expect(seen).toEqual([true]);
  });
});

describe('la noche', () => {
  test('trabaja los candidatos en orden y para en el tope de tickets', async () => {
    const cfg = setup({ ticketsPorVez: 2 });
    const w = world({ issues: [issue(9), issue(3), issue(5)], agent: opensPr() });
    const night = await runNight(cfg, w.deps);
    expect(w.claudeCalls.map((c) => c.cwd.slice(-7))).toEqual(['issue-3', 'issue-5']);
    expect(night.end).toMatch(/tope/);
  });

  test('un issue que no creó Samuel no se trabaja', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(3, { author: 'alguien' })] });
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toEqual([]);
    expect(w.writes).toEqual([]);
  });

  test('sin ventana (por defecto) trabaja a cualquier hora, y el ticket tiene su tiempo entero', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(3)], start: new Date(2026, 11, 16, 12, 0), agent: opensPr() });
    const night = await runNight(cfg, w.deps);
    expect(w.claudeCalls).toHaveLength(1);
    expect(w.claudeCalls[0].timeoutMs).toBe(120 * 60_000);
    expect(night.end).toMatch(/no quedan tickets/);
  });

  test('con ventana, fuera de ella no hace nada', async () => {
    const cfg = setup({ ventana: { desde: '01:00', hasta: '07:30' } });
    const w = world({ issues: [issue(3)], start: new Date(2026, 11, 16, 12, 0) });
    const night = await runNight(cfg, w.deps);
    expect(night.end).toMatch(/ventana/);
    expect(w.claudeCalls).toEqual([]);
    expect(w.writes).toEqual([]);
  });

  test('con la ventana acabándose no empieza otro ticket, y el tiempo del ticket no pasa del final', async () => {
    const cfg = setup({ ventana: { desde: '01:00', hasta: '07:30' } });
    const w = world({
      issues: [issue(3), issue(4)],
      start: new Date(2026, 11, 16, 6, 0),
      agent: (n, opts, world_) => {
        world_.t += 70 * 60_000; // 07:10: quedan 20 minutos
        return opensPr()(n, opts, world_);
      },
    });
    const night = await runNight(cfg, w.deps);
    expect(w.claudeCalls).toHaveLength(1);
    expect(w.claudeCalls[0].timeoutMs).toBe(90 * 60_000);
    expect(night.end).toMatch(/ventana/);
  });

  test('una ventana que cruza la medianoche', async () => {
    const cfg = setup({ ventana: { desde: '23:00', hasta: '07:00' } });
    const w = world({ issues: [issue(3)], start: new Date(2026, 11, 15, 23, 30), agent: opensPr() });
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toHaveLength(1);
  });

  test('con el cerrojo de otro proceso vivo, sale sin tocar nada', async () => {
    const cfg = setup();
    mkdirSync(cfg.rutas.raiz, { recursive: true });
    writeFileSync(cfg.rutas.cerrojo, '999');
    const w = world({ issues: [issue(3)], alive: (pid) => pid === 999 });
    const night = await runNight(cfg, w.deps);
    expect(night.end).toMatch(/cerrojo.*999/);
    expect(w.writes).toEqual([]);
    expect(readFileSync(cfg.rutas.cerrojo, 'utf8')).toBe('999');
  });

  test('un cerrojo de un proceso muerto se ignora, y al terminar se quita el propio', async () => {
    const cfg = setup();
    writeFileSync(cfg.rutas.cerrojo, '999');
    const w = world({ issues: [issue(3)], agent: opensPr() });
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toHaveLength(1);
    expect(existsSync(cfg.rutas.cerrojo)).toBe(false);
  });

  test('si el entorno falla, sale sin tocar GitHub', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(3)], envErrors: ['gh: no hay sesión'] });
    const night = await runNight(cfg, w.deps);
    expect(night.end).toMatch(/gh: no hay sesión/);
    expect(w.writes).toEqual([]);
    expect(w.claudeCalls).toEqual([]);
  });

  test('si falta una ROM de recursos.json, tampoco empieza', async () => {
    const cfg = setup();
    rmSync(join(cfg.rutas.recursos, 'roms', 'ss.nds'));
    const w = world({ issues: [issue(3)] });
    const night = await runNight(cfg, w.deps);
    expect(night.end).toMatch(/ss\.nds/);
    expect(w.writes).toEqual([]);
  });

  test('deja un resumen de la noche', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(3), issue(4)], agent: (n, o, world_) => (n === 3 ? opensPr()(n, o, world_) : { log: resultLine() }) });
    await runNight(cfg, w.deps);
    const summary = readFileSync(join(cfg.rutas.logs, '2026-12-16-0100-resumen.md'), 'utf8');
    expect(summary).toMatch(/#3.*PR #33/);
    expect(summary).toMatch(/#4.*needs-human/);
    expect(summary).toMatch(/no quedan tickets/);
  });
});

describe('al arrancar', () => {
  test('recupera una noche cortada: needs-human en lo que quedó a medias, sin unir su PR, y borra los worktrees', async () => {
    const cfg = setup();
    mkdirSync(join(cfg.rutas.trabajo, 'issue-5'), { recursive: true });
    const w = world({
      issues: [issue(5, { labels: [READY, WORKING], assignees: [OWNER] })],
      prs: [{ number: 35, state: 'OPEN', head: 'agent/issue-5', auto: 'squash' }],
    });
    await runNight(cfg, w.deps);
    expect(w.issues.get(5).labels).toEqual([READY, HUMAN]);
    expect(w.comments.get(5)[0]).toMatch(/cort/);
    expect(writesOf(w, 'disableAuto')).toEqual([['disableAuto', 35]]);
    expect(w.gitCalls).toContainEqual(['worktree', 'remove', '--force', join(cfg.rutas.trabajo, 'issue-5')]);
    expect(w.gitCalls).toContainEqual(['worktree', 'prune']);
    expect(existsSync(join(cfg.rutas.trabajo, 'issue-5'))).toBe(false);
  });

  test('cierra los issues cuyo PR ya se unió a agentes, con un comentario que lo enlaza', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(5, { labels: [READY], assignees: [OWNER] })], prs: [{ number: 35, state: 'MERGED', head: 'agent/issue-5' }] });
    const night = await runNight(cfg, w.deps);
    expect(w.issues.get(5).state).toBe('CLOSED');
    expect(writesOf(w, 'close')[0][2]).toMatch(/#35[\s\S]*agentes[\s\S]*main/);
    expect(w.issues.get(5).labels).not.toContain(READY);
    expect(night.closed).toEqual([5]);
  });

  test('pone agentes al día con main: abre el PR y lo une con merge commit', async () => {
    const cfg = setup();
    const w = world({ ahead: 3 });
    await runNight(cfg, w.deps);
    expect(writesOf(w, 'createPr')).toEqual([['createPr', 'main', 'agentes']]);
    expect(writesOf(w, 'mergeAuto')).toEqual([['mergeAuto', 100, 'merge']]);
  });

  test('si ya hay un PR de puesta al día, lo reutiliza', async () => {
    const cfg = setup();
    const w = world({ ahead: 3 });
    w.syncPr = { number: 77, mergeable: 'MERGEABLE' };
    await runNight(cfg, w.deps);
    expect(writesOf(w, 'createPr')).toEqual([]);
    expect(writesOf(w, 'mergeAuto')).toEqual([['mergeAuto', 77, 'merge']]);
  });

  test('si la puesta al día tiene conflicto, lo comenta y termina la noche', async () => {
    const cfg = setup();
    const w = world({ ahead: 3, issues: [issue(3)] });
    w.syncPr = { number: 77, mergeable: 'CONFLICTING' };
    const night = await runNight(cfg, w.deps);
    expect(w.comments.get(77)[0]).toMatch(/conflicto/i);
    expect(night.end).toMatch(/conflicto/);
    expect(w.claudeCalls).toEqual([]);
  });
});

describe('esperas', () => {
  test('si lo único que queda espera a un PR que pasa la CI, espera y sigue cuando se une', async () => {
    const cfg = setup({ esperaCiMinutos: 5 });
    const w = world({
      issues: [issue(3), issue(4, { body: 'Blocked by #3' })],
      agent: opensPr(),
      onSleep: (world_) => {
        const pr = world_.prs.find((p) => p.head === 'agent/issue-3');
        if (pr) pr.state = 'MERGED';
      },
    });
    const night = await runNight(cfg, w.deps);
    expect(w.sleeps).toEqual([5 * 60_000]);
    expect(w.claudeCalls.map((c) => c.cwd.slice(-7))).toEqual(['issue-3', 'issue-4']);
    expect(night.closed).toEqual([3]);
  });

  test('sin ventana, la espera a un PR que nunca se une tiene final: termina diciendo por qué', async () => {
    const cfg = setup({ esperaCiMinutos: 5, esperaCiMaxMinutos: 60 });
    const w = world({ issues: [issue(3), issue(4, { body: 'Blocked by #3' })], agent: opensPr() });
    const night = await runNight(cfg, w.deps);
    expect(w.claudeCalls).toHaveLength(1);
    expect(w.sleeps.reduce((a, b) => a + b, 0)).toBe(60 * 60_000);
    expect(night.end).toMatch(/bloqueados.*no se han unido/);
  });

  test('la espera vuelve a contar desde cero cuando algo avanza', async () => {
    const cfg = setup({ esperaCiMinutos: 5, esperaCiMaxMinutos: 10 });
    let sleeps = 0;
    const w = world({
      issues: [issue(3), issue(4, { body: 'Blocked by #3' }), issue(5, { body: 'Blocked by #4' })],
      agent: opensPr(),
      // el PR de #3 se une a la 2.ª espera y el de #4 a la 2.ª espera tras él: nunca se pasan los 10 minutos seguidos
      onSleep: (world_) => {
        sleeps += 1;
        if (sleeps % 2 === 0) for (const p of world_.prs) if (p.state === 'OPEN') p.state = 'MERGED';
      },
    });
    const night = await runNight(cfg, w.deps);
    expect(w.claudeCalls.map((c) => c.cwd.slice(-7))).toEqual(['issue-3', 'issue-4', 'issue-5']);
    expect(night.end).toMatch(/no quedan tickets/);
  });

  test('límite de uso sin hora que se repite: no reintenta sin fin', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(3)], agent: () => ({ log: resultLine({ is_error: true, result: 'Usage limit reached' }) }) });
    const night = await runNight(cfg, w.deps);
    expect(w.sleeps).toEqual([60 * 60_000, 60 * 60_000, 60 * 60_000]);
    expect(w.claudeCalls).toHaveLength(4);
    expect(night.end).toMatch(/límite de uso/);
    expect(w.issues.get(3).labels).toEqual([READY]);
  });

  test('límite de uso con hora: el ticket vuelve a la cola, espera hasta esa hora y lo retoma', async () => {
    const cfg = setup();
    let calls = 0;
    const w = world({
      issues: [issue(3)],
      agent: (n, o, world_) => {
        calls += 1;
        if (calls === 1) return { log: resultLine({ is_error: true, result: "You've hit your limit · resets 3am" }) };
        return opensPr()(n, o, world_);
      },
    });
    const night = await runNight(cfg, w.deps);
    expect(writesOf(w, 'unassign')).toEqual([['unassign', 3, OWNER]]);
    expect(w.sleeps).toEqual([2 * 60 * 60_000 + 60_000]); // de 01:00 a 03:00, y un minuto de margen
    expect(w.claudeCalls).toHaveLength(2);
    expect(night.entries.map((e) => e.outcome)).toEqual([expect.stringMatching(/límite de uso/), expect.stringMatching(/PR #33/)]);
  });

  test('límite de uso con una hora de reinicio ya pasada: espera un minuto, no relanza sin pausa', async () => {
    const cfg = setup();
    const past = Math.floor(new Date(2026, 11, 16, 0, 30).getTime() / 1000);
    let calls = 0;
    const w = world({ issues: [issue(3)], agent: () => (++calls === 1 ? { log: resultLine({ is_error: true, result: `Claude AI usage limit reached|${past}` }) } : { log: resultLine() }) });
    await runNight(cfg, w.deps);
    expect(w.sleeps[0]).toBe(60_000);
  });

  test('límite de uso sin hora: una hora', async () => {
    const cfg = setup();
    let calls = 0;
    const w = world({ issues: [issue(3)], agent: () => (++calls === 1 ? { log: resultLine({ is_error: true, result: 'Usage limit reached' }) } : { log: resultLine() }) });
    await runNight(cfg, w.deps);
    expect(w.sleeps[0]).toBe(60 * 60_000);
  });

  test('sin ventana, el límite de uso espera a su reinicio aunque sea por la mañana', async () => {
    const cfg = setup();
    let calls = 0;
    const w = world({ issues: [issue(3)], agent: (n, o, world_) => (++calls === 1 ? { log: resultLine({ is_error: true, result: 'hit your limit · resets 9am' }) } : opensPr()(n, o, world_)) });
    await runNight(cfg, w.deps);
    expect(w.sleeps).toEqual([8 * 60 * 60_000 + 60_000]);
    expect(w.claudeCalls).toHaveLength(2);
  });

  test('límite de uso que se reinicia después de la ventana: termina la noche con el ticket en la cola', async () => {
    const cfg = setup({ ventana: { desde: '01:00', hasta: '07:30' } });
    const w = world({ issues: [issue(3)], agent: () => ({ log: resultLine({ is_error: true, result: 'hit your limit · resets 9am' }) }) });
    const night = await runNight(cfg, w.deps);
    expect(night.end).toMatch(/límite de uso/);
    expect(w.issues.get(3).labels).toEqual([READY]);
    expect(w.issues.get(3).assignees).toEqual([]);
    expect(w.sleeps).toEqual([]);
  });
});

describe('arreglos de la CI', () => {
  const red = { 'sha-36': { databaseId: 900, status: 'completed', conclusion: 'failure' } };

  test('un PR de agente en rojo: marca el intento y relanza al agente en su rama con el log', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(6, { assignees: [OWNER] })], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6', auto: 'squash' }], runs: red });
    w.remoteBranches.add('agent/issue-6');
    await runNight(cfg, w.deps);
    expect(w.comments.get(36)[0]).toContain(CI_MARK);
    expect(w.claudeCalls).toHaveLength(1);
    expect(w.claudeCalls[0].prompt).toContain('AssertionError: boom');
    expect(w.claudeCalls[0].prompt).toContain('#36');
    expect(w.gitCalls).toContainEqual(['worktree', 'add', '-B', 'agent/issue-6', join(cfg.rutas.trabajo, 'issue-6'), 'origin/agent/issue-6']);
    expect(writesOf(w, 'mergeAuto')).toEqual([['mergeAuto', 36, 'squash']]);
  });

  test('antes de relanzar al agente quita la unión automática: solo la vuelve a poner decide, si terminó bien', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(6, { assignees: [OWNER] })], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6', auto: 'squash' }], runs: red });
    await runNight(cfg, w.deps);
    const order = w.writes.map((c) => c[0]);
    expect(order.indexOf('disableAuto')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('disableAuto')).toBeLessThan(order.indexOf('claude'));
    expect(order.indexOf('mergeAuto')).toBeGreaterThan(order.indexOf('claude'));
  });

  test('si el arreglo no termina bien, el PR se queda sin unión automática', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(6, { assignees: [OWNER] })], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6', auto: 'squash' }], runs: red, agent: () => ({ timedOut: true, log: '' }) });
    await runNight(cfg, w.deps);
    expect(w.prs[0].auto).toBeNull();
    expect(writesOf(w, 'mergeAuto')).toEqual([]);
  });

  test('un PR en rojo de un issue que no es de confianza no se toca: su log sería un prompt ajeno', async () => {
    const cfg = setup();
    for (const over of [{ author: 'alguien' }, { labelEvents: [{ action: 'labeled', label: READY, actor: 'alguien' }] }, { labels: [] }]) {
      const w = world({ issues: [issue(6, { assignees: [OWNER], ...over })], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6' }], runs: red });
      await runNight(cfg, w.deps);
      expect(w.claudeCalls).toEqual([]);
      expect(w.writes).toEqual([]);
    }
  });

  test('si no se puede quitar la unión automática pero ya no la tiene, el arreglo sigue', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(6, { assignees: [OWNER] })], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6', auto: null }], runs: red });
    w.disableAutoThrows = true;
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toHaveLength(1);
  });

  test('si no se puede quitar la unión automática y la sigue teniendo (o no se sabe): needs-human sin lanzar al agente, y la noche sigue', async () => {
    const cfg = setup();
    for (const autoMergeThrows of [false, true]) {
      const w = world({ issues: [issue(6, { assignees: [OWNER] }), issue(8)], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6', auto: 'squash' }], runs: red, agent: opensPr() });
      w.disableAutoThrows = true;
      w.autoMergeThrows = autoMergeThrows;
      const night = await runNight(cfg, w.deps);
      expect(w.claudeCalls.map((c) => c.cwd.slice(-7))).toEqual(['issue-8']);
      expect(w.issues.get(6).labels).toContain(HUMAN);
      expect(w.comments.get(6)[0]).toMatch(/unión automática/);
      expect(existsSync(join(cfg.rutas.logs, '2026-12-16-0100-resumen.md'))).toBe(true);
      expect(night.end).toMatch(/no quedan tickets/);
    }
  });

  test('en rojo otra vez tras un intento: needs-human, sin relanzar y sin unión automática', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(6, { assignees: [OWNER] })], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6', auto: 'squash' }], runs: red, comments: { 36: [`${CI_MARK}\nIntento 1`] } });
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toEqual([]);
    expect(w.issues.get(6).labels).toContain(HUMAN);
    expect(writesOf(w, 'disableAuto')).toEqual([['disableAuto', 36]]);
  });

  test('con la CI pendiente o en verde, no hace nada con ese PR', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(6, { assignees: [OWNER] })], prs: [{ number: 36, state: 'OPEN', head: 'agent/issue-6' }], runs: { 'sha-36': { databaseId: 1, status: 'in_progress' } } });
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toEqual([]);
    expect(w.writes).toEqual([]);
  });
});

describe('opciones', () => {
  test('--simular: selección, worktree y pnpm, sin claude ni escrituras en GitHub; cada candidato una vez', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(3), issue(4)], ahead: 2, prs: [{ number: 35, state: 'MERGED', head: 'agent/issue-5' }] });
    w.issues.set(5, issue(5));
    const night = await runNight(cfg, w.deps, { simulate: true });
    expect(w.claudeCalls).toEqual([]);
    expect(w.writes).toEqual([]);
    expect(w.pnpmCalls.map((c) => c.cwd.slice(-7))).toEqual(['issue-3', 'issue-3', 'issue-4', 'issue-4']);
    expect(night.entries.map((e) => e.outcome)).toEqual(['simulado', 'simulado']);
    expect(w.logLines.join('\n')).toMatch(/simulado/);
  });

  test('--un-ticket: solo ese, aunque haya otros y esté fuera de la ventana', async () => {
    const cfg = setup({ ventana: { desde: '01:00', hasta: '07:30' } });
    const w = world({ issues: [issue(3), issue(8)], start: new Date(2026, 11, 16, 12, 0), agent: opensPr() });
    const night = await runNight(cfg, w.deps, { only: 8 });
    expect(w.claudeCalls.map((c) => c.cwd.slice(-7))).toEqual(['issue-8']);
    expect(night.entries).toHaveLength(1);
  });

  test('--un-ticket con un issue que no es candidato: dice por qué y no hace nada', async () => {
    const cfg = setup();
    const w = world({ issues: [issue(8, { author: 'alguien' })] });
    const night = await runNight(cfg, w.deps, { only: 8 });
    expect(night.end).toMatch(/#8.*alguien/);
    expect(w.claudeCalls).toEqual([]);
  });
});

describe('renderPrompt', () => {
  test('rellena las variables y deja intactas las que no conoce', () => {
    expect(renderPrompt('#{{ISSUE}} en {{RAMA}} {{OTRA}}', { ISSUE: 7, RAMA: 'agent/issue-7' })).toBe('#7 en agent/issue-7 {{OTRA}}');
  });
});

test('el orquestador no deja archivos en la carpeta de trabajo', async () => {
  const cfg = setup();
  const w = world({ issues: [issue(3), issue(4)], agent: opensPr() });
  await runNight(cfg, w.deps);
  expect(readdirSync(cfg.rutas.trabajo)).toEqual([]);
});

describe('tandas', () => {
  test('solapa trabajos independientes, respeta grupos, rutas, presupuesto y cerrojo', async () => {
    const cfg = setup({ paralelo: 3, ticketsPorVez: 2, grupos: [[1, 2]] });
    const w = world({ issues: [issue(1, { body: 'Rutas: packages/core' }), issue(2),
      issue(3, { body: 'Rutas: packages/core/src/a.ts' }), issue(4, { body: 'Blocked by #1' }), issue(5), issue(6)] });
    const starts = [];
    w.deps.claude = async ({ cwd }) => {
      starts.push(Number(cwd.split('-').at(-1)));
      await Promise.resolve();
      expect(existsSync(cfg.rutas.cerrojo)).toBe(true);
      return { log: resultLine(), exitCode: 0 };
    };
    const pending = runNight(cfg, w.deps);
    await Promise.resolve(); // termina la comprobación asíncrona de la rama agentes
    expect(starts).toEqual([1, 5]);
    expect((await pending).entries).toHaveLength(2);
    expect(existsSync(cfg.rutas.cerrojo)).toBe(false);
  });

  test('una cuota y un éxito en paralelo solo reintentan el primero', async () => {
    const cfg = setup({ paralelo: 2 });
    let limited = true;
    const w = world({ issues: [issue(1), issue(2)], agent: (n, opts, state) => {
      if (n === 1 && limited) {
        limited = false;
        return { log: resultLine({ is_error: true, result: 'usage limit' }) };
      }
      return opensPr()(n, opts, state);
    } });
    expect((await runNight(cfg, w.deps)).entries.map(e => e.issue)).toEqual([1, 2, 1]);
    expect(w.sleeps).toHaveLength(1);
  });

  test('Codex se elige sin llamar a Claude y un error no activa la unión', async () => {
    const cfg = setup({ proveedor: 'codex' });
    const w = world({ issues: [issue(1)] });
    w.deps.codex = async () => {
      opensPr()(1, {}, w);
      return { ok: false, tail: 'falló', exitCode: 1 };
    };
    await runNight(cfg, w.deps);
    expect(w.claudeCalls).toHaveLength(0);
    expect(writesOf(w, 'mergeAuto')).toEqual([]);
    expect(w.issues.get(1).labels).toContain(HUMAN);
  });

  test.each([{ proveedor: 'otro' }, { paralelo: 0 }, { paralelo: 1.5 }, { grupos: [1] }, { modeloCodex: 'x&dir' }])('rechaza %j', (cfg) => {
    expect(() => setup(cfg)).toThrow();
  });
});

test('no empieza una ruta ocupada hasta que se una el PR anterior', async () => {
  const cfg = setup({ paralelo: 2 });
  const w = world({
    issues: [issue(1, { body: 'Rutas: src' }), issue(2, { body: 'Rutas: src/file.ts' })],
    agent: opensPr(),
    onSleep(state) { state.prs[0].state = 'MERGED'; },
  });
  const night = await runNight(cfg, w.deps);
  expect(w.sleeps).toHaveLength(1);
  expect(night.entries.map(e => e.issue)).toEqual([1, 2]);
});

test('dos tickets que acaban tocando el mismo fichero no se unen a la vez', async () => {
  const cfg = setup({ paralelo: 2 });
  const w = world({ issues: [issue(1), issue(2)], agent: opensPr() });
  await runNight(cfg, w.deps);
  expect(writesOf(w, 'mergeAuto')).toHaveLength(1);
  expect(w.issues.get(2).labels).toContain(HUMAN);
});

test('la cuota durante una corrección conserva el commit y el informe para el reintento', async () => {
  const cfg = setup({ proveedor: 'codex' });
  const w = world({ issues: [issue(7)] });
  const sha = 'a'.repeat(40);
  const tree = 'b'.repeat(40);
  const report = ['---', 'tree: ' + tree, 'base: ' + sha, 'round: 1', 'blocking: true', 'level: completo', '---', 'Hallazgo'].join('\n');
  const git = w.deps.git;
  w.deps.git = args => args[0] === 'log' ? sha + ':' + tree : git(args);
  const calls = [];
  w.deps.codex = async opts => {
    calls.push(opts);
    if (calls.length > 1) return { ok: false };
    const dir = join(opts.cwd, '.claude', 'reviews', 'agent_issue-7');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, tree + '.md'), report);
    return { usageLimit: { resetAt: null } };
  };
  await runNight(cfg, w.deps);
  expect(w.gitCalls.filter(args => args[1] === 'add').map(args => args.at(-1))).toEqual(['origin/agentes', sha]);
  expect(calls[1].resume).toBe(report);
});

describe('sincronización antes de crear worktrees', () => {
  test('el estado clean transitorio de GitHub se reintenta y se espera a la integración', async () => {
    const w = world({ ahead: 3, issues: [issue(72), issue(75)], onSleep(state) {
      expect(state.gitCalls.some(c => c[1] === 'add')).toBe(false);
      if (state.sleeps.length === 2) state.ahead = 0;
    } });
    let calls = 0;
    w.gh.mergeAuto = () => {
      if (++calls === 1) throw new Error('GraphQL: Pull request Pull request is in clean status (enablePullRequestAutoMerge)');
    };
    await runNight(setup({ paralelo: 2 }), w.deps);
    expect(calls).toBe(2);
    expect(w.sleeps).toHaveLength(2);
    expect(w.claudeCalls).toHaveLength(2);
    expect(w.comments.has(100)).toBe(false);
  });

  test('una denegación de GitHub no se anuncia como conflicto ni se lanza trabajo', async () => {
    const w = world({ ahead: 1, issues: [issue(72)] });
    w.gh.mergeAuto = () => { throw new Error('Forbidden'); };
    const night = await runNight(setup(), w.deps);
    expect(night.end).toMatch(/#100.*Forbidden/);
    expect(w.comments.has(100)).toBe(false);
    expect(w.claudeCalls).toHaveLength(0);
  });

  test('si el PR ya tiene unión automática espera con límite y deja libres los tickets', async () => {
    const w = world({ ahead: 1, issues: [issue(72)] });
    w.syncPr = { number: 80, mergeable: 'MERGEABLE' };
    w.gh.autoMerge = () => true;
    const night = await runNight(setup({ esperaCiMaxMinutos: 1 }), w.deps);
    expect(night.end).toMatch(/#80.*pendiente/);
    expect(w.sleeps.reduce((a,b) => a+b, 0)).toBe(60_000);
    expect(w.writes).toEqual([]);
  });

  test('si GitHub integró el PR durante la petición se continúa sin falso conflicto', async () => {
    const w = world({ ahead: 1, issues: [issue(72)] });
    w.gh.mergeAuto = () => { w.ahead = 0; throw new Error('PR already merged'); };
    await runNight(setup(), w.deps);
    expect(w.claudeCalls).toHaveLength(1);
    expect(w.comments.has(100)).toBe(false);
  });
});

test('si reemplazan el PR de sincronización durante la espera no se actúa sobre otro', async () => {
  const w = world({ ahead: 1, onSleep(state) { state.syncPr.number = 81; } });
  w.syncPr = { number: 80, mergeable: 'MERGEABLE' };
  w.gh.mergeAuto = () => { throw new Error('in clean status'); };
  const night = await runNight(setup(), w.deps);
  expect(night.end).toMatch(/#80.*cerró/);
  expect(w.sleeps).toHaveLength(1);
});

test('el resumen distingue una petición de ayuda de un fallo de proceso y conserva las pruebas', async () => {
  const w = world({ issues: [issue(72)] });
  w.deps.codex = async () => ({ ok: false, blocked: true, tail: 'Probé las dos ROM', result: { turns: 2 } });
  const night = await runNight(setup({ proveedor: 'codex' }), w.deps);
  expect(w.comments.get(72)[0]).toContain('Probé las dos ROM');
  expect(w.comments.get(72)[0]).not.toMatch(/undefined|sin éxito/);
  expect(night.entries[0]).toMatchObject({ outcome: 'needs-human (lo pidió el agente)', turns: 2 });
  expect(w.issues.get(72).labels).toContain(HUMAN);
});

test('el agente recibe los criterios de autonomía en tickets y arreglos de CI', async () => {
  const w = world({ issues: [issue(72), issue(75)], prs: [{ number: 9, state: 'OPEN', head: 'agent/issue-75' }],
    runs: { 'sha-9': { status: 'completed', conclusion: 'failure', databaseId: 99 } } });
  await runNight(setup(), w.deps);
  expect(w.claudeCalls).toHaveLength(2);
  for (const call of w.claudeCalls) {
    expect(call.prompt).toContain('decisiones funcionales');
    expect(call.prompt).toContain('alternativas seguras');
    expect(call.prompt).toContain('riesgo para la partida');
  }
});
