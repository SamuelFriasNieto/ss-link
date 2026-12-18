// Acceso a GitHub del orquestador (ADR 0045): un envoltorio fino sobre `gh`, que se ejecuta en el clon del repositorio
// (`{owner}/{repo}` lo rellena `gh` con el repositorio actual). Recibe `run(args) => stdout` inyectable, que lanza si
// `gh` falla. Con `dryRun`, lo que escribe en GitHub no se ejecuta: se anota en `log` (para `--simular`).
import { execFileSync } from 'node:child_process';

const AGENT_BRANCH = /^agent\/issue-(\d+)$/;
const json = (text) => JSON.parse(text || 'null');
const MAX_OUTPUT = 64 * 1024 * 1024;

/** `gh` real en `cwd`. */
export function realGh(cwd) {
  return (args) => execFileSync('gh', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: MAX_OUTPUT });
}

/** Estado de la CI de la última ejecución: 'failure' | 'success' | 'pending' | 'none'. */
export function ciState(run) {
  if (!run) return 'none';
  if (run.status !== 'completed') return 'pending';
  return ['success', 'skipped', 'neutral'].includes(run.conclusion) ? 'success' : 'failure';
}

/** Rama de un agente para el issue `n`. */
export const agentBranch = (n) => `agent/issue-${n}`;

/**
 * @param {(args: string[]) => string} run
 * @param {{ dryRun?: boolean, log?: (line: string) => void }} [options]
 */
export function createGitHub(run, { dryRun = false, log = () => {} } = {}) {
  const read = (args) => run(args);
  const write = (args) => {
    if (dryRun) {
      log(`(simulado) gh ${args.join(' ')}`);
      return '';
    }
    return run(args);
  };
  const tryJson = (args, fallback) => {
    try {
      return json(read(args)) ?? fallback;
    } catch {
      return fallback;
    }
  };

  return {
    /** ¿Hay sesión de gh? Lanza con el motivo si no. */
    authStatus: () => read(['auth', 'status']),
    whoami: () => read(['api', 'user', '--jq', '.login']).trim(),

    /** Números de todos los issues abiertos (para los `Blocked by #N` del cuerpo). */
    openIssueNumbers() {
      return new Set(json(read(['issue', 'list', '--state', 'open', '--limit', '1000', '--json', 'number'])).map((i) => i.number));
    },

    /** Issues abiertos con la etiqueta `label`, con todo lo que necesita `siguiente.mjs`. */
    issuesWithLabel(label) {
      const list = json(read(['issue', 'list', '--state', 'open', '--label', label, '--limit', '200', '--json', 'number,title,state,author,body,labels,assignees']));
      return list.map((i) => {
        const events = tryJson(['api', '--paginate', '--slurp', `repos/{owner}/{repo}/issues/${i.number}/events`], []).flat();
        const blockedBy = json(read(['api', '--paginate', '--slurp', `repos/{owner}/{repo}/issues/${i.number}/dependencies/blocked_by`])).flat();
        return {
          number: i.number,
          title: i.title,
          state: i.state,
          author: i.author?.login,
          body: i.body ?? '',
          labels: (i.labels ?? []).map((l) => l.name),
          assignees: (i.assignees ?? []).map((a) => a.login),
          labelEvents: events
            .filter((e) => e.event === 'labeled' || e.event === 'unlabeled')
            .map((e) => ({ action: e.event, label: e.label?.name, actor: e.actor?.login })),
          blockedBy: blockedBy.map((b) => ({ number: b.number, state: b.state })),
        };
      });
    },

    /** Codex trabaja sin red. Solo se siguen enlaces directos del propietario dentro del repositorio. */
    context(n, owner) {
      const owned = item => item.author?.login?.toLowerCase() === owner.toLowerCase();
      const ticket = number => {
        const i = json(read(['issue', 'view', String(number), '--json', 'author,body,comments']));
        if (!owned(i)) throw new Error('Autor inesperado en #' + number);
        return ['#' + number, i.body, ...i.comments.filter(owned).map(c => c.body)].join('\n');
      };
      const main = ticket(n);
      const links = [...main.matchAll(/https:\/\/github\.com\/SamuelFriasNieto\/ss-link\/issues\/(\d+)/gi)];
      const ids = [...new Set(links.map(m => Number(m[1])))].filter(id => id !== n);
      return [main, ...ids.map(ticket)].join('\n\n');
    },

    /** Etiquetas y estado actuales de un issue. */
    issue(n) {
      const i = json(read(['issue', 'view', String(n), '--json', 'number,title,state,labels']));
      return { number: i.number, title: i.title, state: i.state, labels: (i.labels ?? []).map((l) => l.name) };
    },

    /**
     * PR de agente (`agent/issue-<n>`) contra `base`, abiertos, unidos o cerrados, con su commit de cabeza. Solo los de
     * ramas del propio repositorio: el repositorio es público y un fork puede llamar así a su rama.
     */
    agentPrs(base = 'agentes') {
      const list = json(read(['pr', 'list', '--state', 'all', '--base', base, '--limit', '300', '--json', 'number,state,headRefName,headRefOid,isCrossRepository']));
      return list
        .filter((p) => p.isCrossRepository === false)
        .map((p) => ({ number: p.number, state: p.state, head: p.headRefName, sha: p.headRefOid, issue: Number(AGENT_BRANCH.exec(p.headRefName)?.[1]) }))
        .filter((p) => p.issue > 0);
    },

    /** Archivos que cambia un PR, de todas las páginas (`gh pr view --json files` se queda en 100; la API, en 3000). */
    prFiles: (pr) => json(read(['api', '--paginate', '--slurp', `repos/{owner}/{repo}/pulls/${pr}/files?per_page=100`])).flat().map((f) => f.filename),
    /** Cuerpos de los comentarios de un PR o issue. */
    comments: (n) => json(read(['issue', 'view', String(n), '--json', 'comments'])).comments.map((c) => c.body ?? ''),
    /** La última ejecución de la CI de un commit, o null. Por commit y no por rama: un fork puede tener una rama igual. */
    lastRun(sha) {
      const runs = json(read(['run', 'list', '--commit', sha, '--workflow', 'ci.yml', '--limit', '1', '--json', 'databaseId,status,conclusion']));
      return runs[0] ?? null;
    },
    failedLog: (runId) => read(['run', 'view', String(runId), '--log-failed']),
    /** Commits de `head` que no están en `base` (p. ej. cuánto va `agentes` por detrás de `main`). */
    aheadBy: (base, head) => Number(read(['api', `repos/{owner}/{repo}/compare/${base}...${head}`, '--jq', '.ahead_by']).trim()),
    /** El PR abierto de `head` contra `base` del propio repositorio (un fork suele tener su `main`), o null: { number, mergeable }. */
    openPr(head, base) {
      const list = json(read(['pr', 'list', '--state', 'open', '--head', head, '--base', base, '--json', 'number,mergeable,isCrossRepository']));
      const own = list.find((p) => p.isCrossRepository === false);
      return own ? { number: own.number, mergeable: own.mergeable } : null;
    },
    /** ¿Tiene el PR la unión automática puesta? */
    autoMerge: (pr) => json(read(['pr', 'view', String(pr), '--json', 'autoMergeRequest'])).autoMergeRequest != null,
    mergeable: (pr) => json(read(['pr', 'view', String(pr), '--json', 'mergeable'])).mergeable,

    // Escrituras: con dryRun solo se anotan.
    comment: (n, body) => write(['issue', 'comment', String(n), '--body', body]),
    addLabels: (n, labels) => write(['issue', 'edit', String(n), ...labels.flatMap((l) => ['--add-label', l])]),
    removeLabels: (n, labels) => write(['issue', 'edit', String(n), ...labels.flatMap((l) => ['--remove-label', l])]),
    assign: (n, login) => write(['issue', 'edit', String(n), '--add-assignee', login]),
    unassign: (n, login) => write(['issue', 'edit', String(n), '--remove-assignee', login]),
    close: (n, body) => write(['issue', 'close', String(n), '--comment', body]),
    /** Unión automática cuando pase la CI. `method`: 'squash' (tickets) o 'merge' (puesta al día main → agentes). */
    mergeAuto: (pr, method, sha) => write(['pr', 'merge', String(pr), '--auto', `--${method}`, ...(sha ? ['--match-head-commit', sha] : [])]),
    disableAuto: (pr) => write(['pr', 'merge', String(pr), '--disable-auto']),
    /** Crea un PR y devuelve su número (0 si es simulado). */
    createPr({ head, base, title, body }) {
      const out = write(['pr', 'create', '--head', head, '--base', base, '--title', title, '--body', body]);
      return Number(/\/pull\/(\d+)/.exec(out)?.[1] ?? 0);
    },
  };
}
