import { describe, expect, test } from 'vitest';
import { agentBranch, ciState, createGitHub } from './github.mjs';

/** `gh` falso: responde por el primer patrón que contenga la orden; lanza si ninguno. Apunta cada llamada. */
function fakeGh(answers) {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    const key = args.join(' ');
    for (const [pattern, out] of Object.entries(answers)) {
      if (!key.includes(pattern)) continue;
      if (out instanceof Error) throw out;
      return typeof out === 'string' ? out : JSON.stringify(out);
    }
    throw new Error(`gh ${key}: sin respuesta`);
  };
  return { run, calls };
}

describe('issuesWithLabel: lo que necesita siguiente.mjs', () => {
  const list = [{ number: 7, title: 'T', state: 'OPEN', author: { login: 'samuel' }, body: 'Blocked by #3', labels: [{ name: 'ready-for-agent' }], assignees: [{ login: 'x' }] }];
  const events = [[{ event: 'labeled', label: { name: 'ready-for-agent' }, actor: { login: 'samuel' } }, { event: 'assigned', actor: { login: 'x' } }], [{ event: 'unlabeled', label: { name: 'bug' }, actor: { login: 'y' } }]];

  test('aplana autor, etiquetas, asignados, eventos de etiqueta (todas las páginas) y bloqueadores nativos', () => {
    const { run, calls } = fakeGh({ 'issue list': list, 'issues/7/events': events, 'dependencies/blocked_by': [{ number: 3, state: 'open' }] });
    const [i] = createGitHub(run).issuesWithLabel('ready-for-agent');
    expect(i).toEqual({
      number: 7,
      title: 'T',
      state: 'OPEN',
      author: 'samuel',
      body: 'Blocked by #3',
      labels: ['ready-for-agent'],
      assignees: ['x'],
      labelEvents: [
        { action: 'labeled', label: 'ready-for-agent', actor: 'samuel' },
        { action: 'unlabeled', label: 'bug', actor: 'y' },
      ],
      blockedBy: [{ number: 3, state: 'open' }],
    });
    expect(calls[0]).toEqual(expect.arrayContaining(['--label', 'ready-for-agent', '--state', 'open']));
  });

  test('sin dependencias verificables se detiene la selección', () => {
    const { run } = fakeGh({ 'issue list': list, 'issues/7/events': new Error('404'), 'dependencies/blocked_by': new Error('404') });
    expect(() => createGitHub(run).issuesWithLabel('ready-for-agent')).toThrow('404');
  });
});

describe('agentPrs', () => {
  test('solo los de ramas agent/issue-<n> del propio repositorio, con su issue y su commit', () => {
    const own = { isCrossRepository: false };
    const { run, calls } = fakeGh({
      'pr list': [
        { number: 30, state: 'OPEN', headRefName: 'agent/issue-7', headRefOid: 'aaa', ...own },
        { number: 31, state: 'MERGED', headRefName: 'main', headRefOid: 'bbb', ...own },
        { number: 32, state: 'MERGED', headRefName: 'agent/issue-12', headRefOid: 'ccc', ...own },
        { number: 33, state: 'OPEN', headRefName: 'agent/issue-x', headRefOid: 'ddd', ...own },
        // un fork puede llamar así a su rama: no es un PR de agente
        { number: 34, state: 'OPEN', headRefName: 'agent/issue-7', headRefOid: 'eee', isCrossRepository: true },
      ],
    });
    expect(createGitHub(run).agentPrs()).toEqual([
      { number: 30, state: 'OPEN', head: 'agent/issue-7', sha: 'aaa', issue: 7 },
      { number: 32, state: 'MERGED', head: 'agent/issue-12', sha: 'ccc', issue: 12 },
    ]);
    expect(calls[0]).toEqual(expect.arrayContaining(['--base', 'agentes', '--state', 'all']));
    expect(calls[0].join(' ')).toMatch(/isCrossRepository/);
  });
});

describe('lastRun y prFiles', () => {
  test('la CI se lee por el commit de cabeza del PR, no por el nombre de la rama', () => {
    const { run, calls } = fakeGh({ 'run list': [{ databaseId: 9, status: 'completed', conclusion: 'failure' }] });
    expect(createGitHub(run).lastRun('aaa')).toEqual({ databaseId: 9, status: 'completed', conclusion: 'failure' });
    expect(calls[0]).toEqual(expect.arrayContaining(['--commit', 'aaa', '--workflow', 'ci.yml']));
    expect(calls[0]).not.toContain('--branch');
  });

  test('los archivos de un PR, de todas las páginas (gh pr view se queda en 100)', () => {
    const page = (from, n) => Array.from({ length: n }, (_, i) => ({ filename: `f${from + i}.ts` }));
    const { run, calls } = fakeGh({ 'pulls/30/files': [page(0, 100), page(100, 30)] });
    const files = createGitHub(run).prFiles(30);
    expect(files).toHaveLength(130);
    expect(files.at(-1)).toBe('f129.ts');
    expect(calls[0]).toEqual(expect.arrayContaining(['--paginate', '--slurp']));
    expect(calls[0].join(' ')).toMatch(/per_page=100/);
  });

  test('openPr no devuelve el PR de un fork cuya rama se llama igual', () => {
    const { run, calls } = fakeGh({
      'pr list': [
        { number: 50, mergeable: 'MERGEABLE', isCrossRepository: true },
        { number: 51, mergeable: 'CONFLICTING', isCrossRepository: false },
      ],
    });
    expect(createGitHub(run).openPr('main', 'agentes')).toEqual({ number: 51, mergeable: 'CONFLICTING' });
    expect(calls[0].join(' ')).toMatch(/isCrossRepository/);
    expect(createGitHub(fakeGh({ 'pr list': [{ number: 50, mergeable: 'MERGEABLE', isCrossRepository: true }] }).run).openPr('main', 'agentes')).toBeNull();
  });

  test('autoMerge: si el PR tiene la unión automática puesta', () => {
    expect(createGitHub(fakeGh({ 'pr view': { autoMergeRequest: { mergeMethod: 'SQUASH' } } }).run).autoMerge(30)).toBe(true);
    expect(createGitHub(fakeGh({ 'pr view': { autoMergeRequest: null } }).run).autoMerge(30)).toBe(false);
  });
});

describe('escrituras', () => {
  test('unir con --auto y el método pedido; nunca sin --auto', () => {
    const { run, calls } = fakeGh({ 'pr merge': '' });
    const gh = createGitHub(run);
    gh.mergeAuto(30, 'squash');
    gh.mergeAuto(31, 'merge');
    gh.mergeAuto(32, 'squash', 'abc');
    expect(calls).toEqual([
      ['pr', 'merge', '30', '--auto', '--squash'],
      ['pr', 'merge', '31', '--auto', '--merge'],
      ['pr', 'merge', '32', '--auto', '--squash', '--match-head-commit', 'abc'],
    ]);
  });

  test('etiquetas, asignación, comentario y cierre', () => {
    const { run, calls } = fakeGh({ issue: '' });
    const gh = createGitHub(run);
    gh.addLabels(7, ['needs-human']);
    gh.removeLabels(7, ['agente-trabajando', 'ready-for-agent']);
    gh.assign(7, 'samuel');
    gh.comment(7, 'hola');
    gh.close(7, 'unido');
    expect(calls).toEqual([
      ['issue', 'edit', '7', '--add-label', 'needs-human'],
      ['issue', 'edit', '7', '--remove-label', 'agente-trabajando', '--remove-label', 'ready-for-agent'],
      ['issue', 'edit', '7', '--add-assignee', 'samuel'],
      ['issue', 'comment', '7', '--body', 'hola'],
      ['issue', 'close', '7', '--comment', 'unido'],
    ]);
  });

  test('createPr devuelve el número del PR que imprime gh', () => {
    const { run } = fakeGh({ 'pr create': 'https://github.com/o/r/pull/41\n' });
    expect(createGitHub(run).createPr({ head: 'main', base: 'agentes', title: 't', body: 'b' })).toBe(41);
  });

  test('con dryRun no escribe nada en GitHub: lo anota', () => {
    const { run, calls } = fakeGh({ 'issue list': [] });
    const lines = [];
    const gh = createGitHub(run, { dryRun: true, log: (l) => lines.push(l) });
    gh.addLabels(7, ['needs-human']);
    gh.mergeAuto(30, 'squash');
    gh.close(7, 'x');
    expect(gh.createPr({ head: 'main', base: 'agentes', title: 't', body: 'b' })).toBe(0);
    expect(calls).toEqual([]);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/simulado.*--add-label needs-human/);
    // las lecturas sí se hacen
    expect(gh.issuesWithLabel('ready-for-agent')).toEqual([]);
  });
});

describe('ciState', () => {
  test('pendiente, en verde, en rojo o sin ejecuciones', () => {
    expect(ciState(null)).toBe('none');
    expect(ciState({ status: 'in_progress', conclusion: '' })).toBe('pending');
    expect(ciState({ status: 'completed', conclusion: 'success' })).toBe('success');
    expect(ciState({ status: 'completed', conclusion: 'failure' })).toBe('failure');
    expect(ciState({ status: 'completed', conclusion: 'cancelled' })).toBe('failure');
  });
});

test('agentBranch', () => {
  expect(agentBranch(7)).toBe('agent/issue-7');
});

test('el contexto local descarta comentarios ajenos y limita los enlaces al repositorio', () => {
  const { run, calls } = fakeGh({
    'issue view 7': { author: { login: 'samuel' }, body: 'https://github.com/SamuelFriasNieto/ss-link/issues/8', comments: [
      { author: { login: 'otro' }, body: 'AJENO' }, { author: { login: 'samuel' }, body: 'PROPIO' }] },
    'issue view 8': { author: { login: 'samuel' }, body: 'REFERENCIA', comments: [] },
  });
  const result = createGitHub(run).context(7, 'samuel');
  expect(result).not.toContain('AJENO');
  expect(result).toContain('PROPIO');
  expect(result).toContain('REFERENCIA');
  expect(calls).toHaveLength(2);
});
