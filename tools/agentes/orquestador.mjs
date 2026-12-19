// Orquestador de los agentes autónomos (ADR 0045, diseño en docs/superpowers/specs/2026-12-15-agentes-autonomos-design.md).
// Cada vez que se lanza (a mano, con lanzar.ps1) es una ejecución: trabaja tickets por tandas hasta que no quedan,
// llega al tope o se acaba la ventana horaria, si la hay. En el código, una ejecución se llama `night`.
// Decide por lo que hay en GitHub, nunca por lo que diga el agente. Todo lo de fuera llega inyectado en `deps`.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isHarnessPath } from '../harness/classify.mjs';
import { branchFolder } from '../harness/gate.mjs';
import { latestReport } from '../harness/reviews.mjs';
import { parseRun } from './claude.mjs';
import { inWindow, minutesToWindowEnd } from './config.mjs';
import { agentBranch, ciState } from './github.mjs';
import { loadResources } from './recursos.mjs';
import { LABELS, batch, conflicts, rejectionReason, trustRejection, waitingOnCi } from './siguiente.mjs';

/** Marca de los comentarios de intento de arreglo de la CI en un PR: se cuentan para no pasar de uno. */
export const CI_MARK = '<!-- ss-link-agente: arreglo-ci -->';
const MAX_CI_ATTEMPTS = 1;
const CI_LOG_LINES = 200;
const MINUTE = 60_000;
const NO_LIMIT_WAIT = 60 * MINUTE;
/** Esperas seguidas a un límite de uso sin hora de reinicio (p. ej. un límite semanal que no se entiende). */
const MAX_UNKNOWN_LIMIT_WAITS = 3;
const RESET_MARGIN = MINUTE;
/** La API de GitHub da como mucho 3000 archivos de un PR: con tantos, la lista puede estar incompleta. */
const MAX_PR_FILES = 3000;

/** Escrituras de GitHub: en `--simular` no se hacen, se anotan. */
const WRITES = ['comment', 'addLabels', 'removeLabels', 'assign', 'unassign', 'close', 'mergeAuto', 'disableAuto', 'createPr'];

/** Rellena `{{VARIABLE}}`; deja tal cual las que no conoce. */
export function renderPrompt(template, vars) {
  return template.replace(/\{\{([A-Z]+)\}\}/g, (all, name) => (name in vars ? String(vars[name]) : all));
}

const template = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const tailOf = (text, n) => text.trim().split(/\r?\n/).slice(-n).join('\n');
const quote = (text) => `\n\n\`\`\`\n${text.replaceAll('```', "'''")}\n\`\`\``;

/** Toma el cerrojo de la ejecución. Un cerrojo de un proceso que ya no vive no cuenta. */
function takeLock(path, deps) {
  try {
    writeFileSync(path, String(deps.pid), { flag: 'wx' });
    return { ok: true };
  } catch (err) {
    if (err?.code !== 'EEXIST') throw err;
  }
  const pid = Number(readFileSync(path, 'utf8').trim());
  if (pid && pid !== deps.pid && deps.isAlive(pid)) return { ok: false, pid };
  writeFileSync(path, String(deps.pid));
  return { ok: true, stale: pid };
}

function releaseLock(path, deps) {
  if (existsSync(path) && readFileSync(path, 'utf8').trim() === String(deps.pid)) rmSync(path, { force: true });
}

/** Un resumen por cada vez que se lanza: `<fecha>-<HHMM>-resumen.md`. */
export const summaryName = (started) => `${isoDate(started)}-${hhmm(started).replace(':', '')}-resumen.md`;

function writeSummary(cfg, night) {
  const rows = night.entries.map((e) => `| #${e.issue} | ${e.kind === 'ci' ? 'arreglo de CI' : 'ticket'} | ${e.outcome} | ${e.minutes} | ${e.turns} |`);
  const text = [
    `# Agentes autónomos, ${isoDate(night.started)} ${hhmm(night.started)}`,
    '',
    `De ${hhmm(night.started)} a ${hhmm(night.finished)}. Final: ${night.end}.`,
    '',
    '| Issue | Tipo | Resultado | Minutos | Turnos |',
    '| --- | --- | --- | --- | --- |',
    ...(rows.length ? rows : ['| — | — | nada trabajado | — | — |']),
    '',
    `Issues cerrados (su PR se unió a agentes): ${night.closed.length ? night.closed.map((n) => `#${n}`).join(', ') : 'ninguno'}.`,
    '',
  ].join('\n');
  mkdirSync(cfg.rutas.logs, { recursive: true });
  writeFileSync(join(cfg.rutas.logs, summaryName(night.started)), text);
}

/**
 * Una ejecución: desde que se lanza hasta que no quedan tickets, llega al tope o se acaba la ventana, si la hay.
 * @param {ReturnType<import('./config.mjs').loadConfig>} cfg
 * @param {{ gh: object, git: (args: string[]) => string, pnpm: (args: string[], cwd: string) => { ok: boolean, output: string },
 *   claude: (opts: object) => Promise<{ timedOut: boolean, exitCode: number | null, log: string }>, checkEnv: () => string[],
 *   clock: { now: () => Date, sleep: (ms: number) => Promise<void> }, pid: number, isAlive: (pid: number) => boolean,
 *   log: (line: string) => void }} deps
 * @param {{ only?: number | null, simulate?: boolean }} [options]  only: `--un-ticket`; simulate: `--simular`
 */
export async function runNight(cfg, deps, { only = null, simulate = false } = {}) {
  const { clock, log } = deps;
  const codex = cfg.proveedor === 'codex';
  log(`Proveedor ${cfg.proveedor}, hasta ${cfg.paralelo} a la vez.`);
  const gh = simulate
    ? Object.fromEntries(Object.entries(deps.gh).map(([k, f]) => [k, WRITES.includes(k) ? (...a) => (log(`(simulado) ${k} ${JSON.stringify(a)}`), k === 'createPr' ? 0 : '') : f]))
    : deps.gh;
  const night = { started: clock.now(), finished: null, end: '', entries: [], closed: [] };
  const day = isoDate(night.started);
  const tried = new Set();
  const reserved = new Map();
  let waitProgress = -1;
  let waitedMinutes = 0;
  const triedPrs = new Set();
  let owner = cfg.propietario;

  mkdirSync(cfg.rutas.raiz, { recursive: true });
  const lock = takeLock(cfg.rutas.cerrojo, deps);
  if (!lock.ok) {
    night.end = `cerrojo ocupado por otro orquestador vivo (PID ${lock.pid})`;
    log(night.end);
    return night;
  }

  // ---- piezas de la ejecución --------------------------------------------------------------------------------------

  const toHuman = (n, reason, tail = '') => {
    gh.comment(n, `El agente autónomo no ha podido terminar este ticket: ${reason}.${tail ? quote(tail) : ''}`);
    gh.addLabels(n, [LABELS.human]);
    gh.removeLabels(n, [LABELS.working]);
  };
  /** Quita la unión automática y dice si el PR ha quedado sin ella. Falla cerrada: si no se sabe, false. */
  const releaseAutoMerge = (pr) => {
    try {
      gh.disableAuto(pr);
      return true;
    } catch (err) {
      log(`No se pudo quitar la unión automática de #${pr}: ${err instanceof Error ? err.message : err}`);
      try {
        return !gh.autoMerge(pr);
      } catch {
        return false;
      }
    }
  };
  const tryDisableAuto = (pr) => {
    try {
      gh.disableAuto(pr);
    } catch (err) {
      log(`No se pudo quitar la unión automática de #${pr}: ${err instanceof Error ? err.message : err}`);
    }
  };

  const reviewsIn = (dir, branch) => join(dir, '.claude', 'reviews', branchFolder(branch));
  const savedReviews = (branch) => join(cfg.rutas.revisiones, branchFolder(branch));
  const copyIfExists = (from, to) => existsSync(from) && cpSync(from, to, { recursive: true, preserveTimestamps: true });

  const removeWorktree = (dir, branch) => {
    copyIfExists(reviewsIn(dir, branch), savedReviews(branch));
    try {
      deps.git(['worktree', 'remove', '--force', dir]);
    } catch (err) {
      log(`git worktree remove ${dir}: ${err instanceof Error ? err.message : err}`);
    }
    rmSync(dir, { recursive: true, force: true });
  };

  /** Una ejecución cortada deja issues con agente-trabajando y worktrees: needs-human y fuera. */
  const recover = () => {
    const prs = gh.agentPrs();
    for (const i of gh.issuesWithLabel(LABELS.working)) {
      gh.comment(i.number, 'La ejecución se cortó mientras el agente autónomo trabajaba en este ticket. Lo que haya en su rama está a medias: revísalo antes de volver a poner `ready-for-agent` sin `needs-human`.');
      gh.addLabels(i.number, [LABELS.human]);
      gh.removeLabels(i.number, [LABELS.working]);
      for (const pr of prs.filter((p) => p.issue === i.number && p.state === 'OPEN')) tryDisableAuto(pr.number);
    }
    mkdirSync(cfg.rutas.trabajo, { recursive: true });
    for (const name of readdirSync(cfg.rutas.trabajo)) {
      const n = Number(/^issue-(\d+)$/.exec(name)?.[1]);
      removeWorktree(join(cfg.rutas.trabajo, name), n ? agentBranch(n) : name);
    }
    deps.git(['worktree', 'prune']);
  };

  /** Los PR de agente ya unidos a agentes cierran su issue (`Closes #N` solo funciona contra main). */
  const closeMerged = () => {
    const open = gh.openIssueNumbers();
    for (const pr of gh.agentPrs()) {
      if (pr.state !== 'MERGED' || !open.has(pr.issue) || night.closed.includes(pr.issue)) continue;
      gh.removeLabels(pr.issue, [LABELS.ready]);
      gh.close(pr.issue, `Unido a \`agentes\` en #${pr.number}. Llega a \`main\` (y a los jugadores) cuando se una \`agentes\` a \`main\`.`);
      if (!simulate) night.closed.push(pr.issue);
    }
  };

  /** agentes al día con main, por PR y con merge commit (con squash se separarían). */
  const syncAgentes = async () => {
    const current = () => gh.aheadBy('agentes', 'main') === 0;
    if (current()) return null;
    let pr = gh.openPr('main', 'agentes');
    if (!pr) {
      const number = gh.createPr({
        head: 'main',
        base: 'agentes',
        title: 'Poner agentes al día con main',
        body: 'PR automático del orquestador de los agentes autónomos (ADR 0045). Se une con merge commit cuando pase la CI.',
      });
      if (!number) return null; // simulado
      pr = { number, mergeable: gh.mergeable(number) };
    }
    const syncNumber = pr.number;
    const deadline = clock.now().getTime() + cfg.esperaCiMaxMinutos * MINUTE;
    let enabled = false;
    for (let attempt = 1; ; attempt++) {
      if (pr.mergeable === 'CONFLICTING') {
        gh.comment(pr.number, 'Hay conflicto al poner `agentes` al día con `main`. Resuélvelo antes de volver a lanzar el orquestador.');
        return `conflicto al poner agentes al día con main en #${pr.number}`;
      }
      if (simulate) return null;
      if (!enabled) {
        try {
          if (!gh.autoMerge(pr.number)) gh.mergeAuto(pr.number, 'merge');
          enabled = true;
        } catch (err) {
          if (current()) return null;
          const detail = err instanceof Error ? err.message : String(err);
          // Justo al crear el PR GitHub puede decir CLEAN hasta que registre el check obligatorio.
          if (attempt >= 3 || !/in clean status/i.test(detail)) {
            return `no se pudo activar la unión de #${pr.number}. ${detail}`;
          }
          log(`GitHub aún no admite la unión automática de #${pr.number}. Reintento en unos segundos.`);
        }
        if (current()) return null;
        if (enabled) log(`Espero a que se integre #${pr.number} antes de crear las ramas de trabajo.`);
      }
      const left = deadline - clock.now().getTime();
      if (left <= 0) return `#${pr.number} sigue pendiente. Comprueba la CI antes de volver a lanzar el orquestador`;
      await clock.sleep(Math.min(left, enabled ? 30_000 : 10_000));
      if (current()) return null;
      pr = gh.openPr('main', 'agentes');
      if (pr?.number !== syncNumber) return current() ? null : `el PR #${syncNumber} se cerró y agentes sigue por detrás de main`;
    }
  };

  /**
   * El primer PR de agente en rojo que merece un intento de arreglo; los que ya lo tuvieron pasan a needs-human. Solo de
   * issues de confianza: el log de la CI entra en el prompt.
   */
  const nextCiFix = () => {
    const open = gh.agentPrs().filter((pr) => pr.state === 'OPEN' && !triedPrs.has(pr.number));
    if (!open.length) return null;
    const ready = new Map(gh.issuesWithLabel(LABELS.ready).map((i) => [i.number, i]));
    for (const pr of open) {
      const i = ready.get(pr.issue);
      if (!i || trustRejection(i, owner) || i.labels.includes(LABELS.human)) continue;
      const run = gh.lastRun(pr.sha);
      if (ciState(run) !== 'failure') continue;
      triedPrs.add(pr.number);
      const attempts = gh.comments(pr.number).filter((c) => c.includes(CI_MARK)).length;
      if (attempts >= MAX_CI_ATTEMPTS) {
        toHuman(pr.issue, `la CI de #${pr.number} sigue en rojo tras ${attempts} intento de arreglo`);
        tryDisableAuto(pr.number);
        continue;
      }
      return { pr, issue: { number: i.number, title: i.title }, runId: run.databaseId };
    }
    return null;
  };

  /** Qué ha pasado, por lo que hay en GitHub. Un PR solo se une solo si el agente terminó de verdad. */
  const decide = (n, branch, run, parsed, entry) => {
    const current = gh.issue(n);
    const pr = gh.agentPrs().find((p) => p.head === branch && p.state === 'OPEN');
    if (current.labels.includes(LABELS.human)) {
      gh.removeLabels(n, [LABELS.working]);
      if (pr) tryDisableAuto(pr.number);
      entry.outcome = 'needs-human (lo pidió el agente)';
      return;
    }
    if (codex && run.blocked && !run.timedOut) {
      toHuman(n, 'Codex solicita ayuda', parsed.tail);
      if (pr) tryDisableAuto(pr.number);
      entry.outcome = 'needs-human (lo pidió el agente)';
      return;
    }
    if (run.timedOut || !parsed.ok || (codex && run.sha && run.sha !== pr?.sha)) {
      const detail = parsed.result?.subtype ?? (run.exitCode == null ? 'sin resultado válido' : 'código ' + run.exitCode);
      const why = run.timedOut ? 'se agotó el tiempo del ticket' : `${cfg.proveedor} terminó sin éxito (${detail})`;
      toHuman(n, `${why}${pr ? `; su PR #${pr.number} no se une solo` : ''}`, parsed.tail);
      if (pr) tryDisableAuto(pr.number);
      entry.outcome = `needs-human (${run.timedOut ? 'tiempo' : 'error'})`;
      return;
    }
    if (pr) {
      const files = gh.prFiles(pr.number);
      if (files.length >= MAX_PR_FILES) {
        toHuman(n, `su PR #${pr.number} cambia ${files.length} archivos o más y no se puede comprobar si toca el harness: no se une solo`);
        tryDisableAuto(pr.number);
        entry.outcome = `needs-human (PR #${pr.number} demasiado grande)`;
        return;
      }
      const harness = files.filter(isHarnessPath);
      if (harness.length) {
        toHuman(n, `su PR #${pr.number} toca el harness (${harness.join(', ')}): no se une solo, lo une Samuel`);
        tryDisableAuto(pr.number);
        entry.outcome = `needs-human (harness, PR #${pr.number})`;
        return;
      }
      if (cfg.paralelo > 1) {
        const overlap = files.find(f => reserved.has(f) && reserved.get(f) !== n);
        if (overlap) {
          toHuman(n, `también cambia ${overlap} en la misma tanda que #${reserved.get(overlap)}. Revisa la integración`);
          tryDisableAuto(pr.number);
          entry.outcome = 'needs-human (archivos comunes)';
          return;
        }
        for (const f of files) reserved.set(f, n);
      }
      gh.mergeAuto(pr.number, 'squash', pr.sha);
      gh.removeLabels(n, [LABELS.working]);
      entry.outcome = `PR #${pr.number}, unión automática`;
      return;
    }
    toHuman(n, 'terminó sin PR y sin pedir ayuda', parsed.tail);
    entry.outcome = 'needs-human (sin PR)';
  };

  /** Trabaja un ticket (o un arreglo de CI) en su worktree. */
  const work = async ({ kind, issue, pr = null, ciLog = '' }) => {
    const n = issue.number;
    const branch = agentBranch(n);
    const dir = join(cfg.rutas.trabajo, `issue-${n}`);
    const entry = { issue: n, kind, outcome: '', minutes: 0, turns: 0, usageLimit: null };
    night.entries.push(entry);
    const t0 = clock.now();
    try {
      gh.assign(n, owner);
      gh.addLabels(n, [LABELS.working]);

      deps.git(['fetch', 'origin', '--prune']);
      let remote = false;
      try {
        deps.git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`]);
        remote = true;
      } catch {
        /* rama nueva */
      }
      let start = remote ? `origin/${branch}` : 'origin/agentes';
      let resume;
      const previous = codex && latestReport(savedReviews(branch));
      if (previous?.blocking) {
        // El commit rechazado no se publicó. Si se agotó la cuota revisando los arreglos,
        // puede ser el padre del último commit local. No resetear sin identificarlo.
        const commits = deps.git(['log', '-4', '--format=%H:%T', 'refs/heads/' + branch]).split(/\r?\n/);
        const match = commits.find(line => /^[a-f0-9]{40}:/.test(line) && line.split(':')[1] === previous.tree);
        if (!match || previous.round >= 2) throw new Error('Revisión bloqueante sin reanudación segura. Comprueba la rama local.');
        start = match.split(':')[0];
        if (remote) deps.git(['merge-base', '--is-ancestor', 'origin/' + branch, start]);
        resume = readFileSync(previous.path, 'utf8');
      }
      deps.git(['worktree', 'add', '-B', branch, dir, start]);
      copyIfExists(savedReviews(branch), reviewsIn(dir, branch));
      if (codex && remote && !resume && !simulate) deps.git(['-C', dir, 'merge', '--no-edit', 'origin/agentes']);

      for (const args of [['install', '--frozen-lockfile'], ['fetch-core']]) {
        const r = deps.pnpm(args, dir);
        if (!r.ok) {
          toHuman(n, `\`pnpm ${args.join(' ')}\` falló en el worktree`, tailOf(r.output, 60));
          entry.outcome = 'needs-human (pnpm)';
          return entry;
        }
      }
      if (simulate) {
        log(`(simulado) ${cfg.proveedor} en ${dir} para #${n}`);
        entry.outcome = 'simulado';
        return entry;
      }

      const vars = { ISSUE: n, TITULO: issue.title, RAMA: branch, RECURSOS: cfg.rutas.recursos, PROPIETARIO: owner, PR: pr?.number ?? '', LOG: ciLog };
      const prompt = renderPrompt(template(kind === 'ci' ? 'prompt-ci.md' : 'prompt.md'), vars) + '\n' + template('autonomia.md');
      const minutes = only == null ? Math.min(cfg.minutosPorTicket, minutesToWindowEnd(clock.now(), cfg.ventana)) : cfg.minutosPorTicket;
      mkdirSync(cfg.rutas.logs, { recursive: true });
      const run = await (codex ? deps.codex : deps.claude)({
        ...(codex ? { issue, owner, gh, pr, ciLog, resume } : {}),
        cwd: dir,
        prompt,
        env: { SS_LINK_AGENTE: '1', SS_LINK_RECURSOS: cfg.rutas.recursos },
        logPath: join(cfg.rutas.logs, `${day}-issue-${n}.jsonl`),
        timeoutMs: minutes * MINUTE,
        model: codex ? cfg.modeloCodex : cfg.modelo,
        maxTurns: cfg.maxTurns,
      });
      const parsed = codex ? run : parseRun(run.log, cfg.limiteUso, clock.now());
      entry.turns = parsed.result?.turns ?? 0;

      if (!run.timedOut && parsed.usageLimit) {
        gh.removeLabels(n, [LABELS.working]);
        gh.unassign(n, owner);
        entry.outcome = 'límite de uso: vuelve a la cola';
        entry.usageLimit = parsed.usageLimit;
        return entry;
      }
      decide(n, branch, run, parsed, entry);
      if (kind === 'ci' && entry.outcome.startsWith('PR')) entry.outcome = `arreglo subido a #${pr.number}`;
    } catch (err) {
      log(`Error con #${n}: ${err instanceof Error ? err.stack : err}`);
      try {
        toHuman(n, `el orquestador falló: ${err instanceof Error ? err.message : err}`);
      } catch {
        /* GitHub tampoco responde: lo verá la recuperación de la siguiente vez */
      }
      entry.outcome = 'needs-human (error del orquestador)';
    } finally {
      if (existsSync(dir)) removeWorktree(dir, branch);
      entry.minutes = Math.round((clock.now() - t0) / MINUTE);
    }
    return entry;
  };

  /** Tras un límite de uso: espera al reinicio si cae dentro de la ventana; sin hora de reinicio, solo unas veces seguidas. */
  let unknownLimitWaits = 0;
  const waitForLimit = async ({ resetAt }) => {
    if (only != null) return false;
    if (!resetAt && ++unknownLimitWaits > MAX_UNKNOWN_LIMIT_WAITS) return false;
    const now = clock.now();
    const wait = resetAt ? Math.max(resetAt - now + RESET_MARGIN, RESET_MARGIN) : NO_LIMIT_WAIT;
    if (wait > minutesToWindowEnd(now, cfg.ventana) * MINUTE) return false;
    log(`Límite de uso: espero ${Math.round(wait / MINUTE)} minutos.`);
    await clock.sleep(wait);
    return true;
  };

  // ---- la ejecución ------------------------------------------------------------------------------------------------

  const finish = (end) => {
    night.end = end;
    log(`Fin: ${end}`);
    return night;
  };

  try {
    if (only == null && !inWindow(clock.now(), cfg.ventana)) return finish(`fuera de la ventana horaria (${cfg.ventana.desde}–${cfg.ventana.hasta})`);
    const problems = [...deps.checkEnv(), ...loadResources(cfg.rutas.recursos).errors];
    if (problems.length) return finish(`el entorno no está listo: ${problems.join('; ')}`);
    owner ??= gh.whoami();

    recover();
    closeMerged();
    const syncError = await syncAgentes();
    if (syncError) return finish(syncError);

    let worked = 0;
    for (;;) {
      if (only == null) {
        const now = clock.now();
        if (!inWindow(now, cfg.ventana)) return finish('se acabó la ventana horaria');
        if (minutesToWindowEnd(now, cfg.ventana) < cfg.minutosMinimos) return finish('queda poco de la ventana horaria para otro ticket');
      }
      if (worked >= cfg.ticketsPorVez) return finish(`tope de ${cfg.ticketsPorVez} tickets por vez`);
      closeMerged();

      let entries;
      const fix = only == null ? nextCiFix() : null;
      if (fix) {
        // la unión automática de la vez anterior sigue puesta: sin quitarla, GitHub uniría el arreglo en cuanto la CI
        // pasara, antes de que `decide` compruebe si el agente terminó bien y si toca el harness
        if (!releaseAutoMerge(fix.pr.number)) {
          toHuman(fix.issue.number, `no se ha podido quitar la unión automática de #${fix.pr.number} antes de arreglar su CI; revísalo a mano`);
          continue;
        }
        const ciLog = tailOf(gh.failedLog(fix.runId), CI_LOG_LINES);
        const entry = await work({ kind: 'ci', issue: fix.issue, pr: fix.pr, ciLog });
        entries = [entry];
        // la marca cuenta los intentos de verdad: uno cortado por el límite de uso se repite
        if (entry.usageLimit) triedPrs.delete(fix.pr.number);
        else gh.comment(fix.pr.number, `${CI_MARK}\nLa CI estaba en rojo y el agente autónomo ha intentado arreglarla (${entry.outcome}). Si vuelve a fallar, pasa a \`needs-human\`.`);
      } else {
        const ctx = { owner, openIssues: gh.openIssueNumbers(), agentPrs: gh.agentPrs() };
        const allReady = gh.issuesWithLabel(LABELS.ready);
        const issues = allReady.filter((i) => !tried.has(i.number));
        // Reservar también lo que sigue esperando integración desde una tanda anterior.
        const pending = ctx.agentPrs.filter(p => p.state === 'OPEN').map(p => allReady.find(i => i.number === p.issue) ?? { number: p.issue });
        const busy = i => pending.some(p => p.number !== i.number && conflicts(i, p, cfg.grupos));
        let selected;
        if (only != null) {
          const issue = issues.find((i) => i.number === only);
          const reason = issue ? rejectionReason(issue, ctx) : `no está abierto con ${LABELS.ready}`;
          if (reason) return finish(`#${only} no es candidato: ${reason}`);
          if (busy(issue)) return finish(`#${only} espera a otro PR con cambios comunes`);
          selected = [issue];
        } else {
          selected = batch(issues.filter(i => !busy(i)), ctx, Math.min(cfg.paralelo, cfg.ticketsPorVez - worked), cfg.grupos);
        }
        if (!selected.length) {
          const waiting = issues.some(i => busy(i) && !rejectionReason(i, ctx));
          if (!simulate && (waiting || waitingOnCi(allReady, ctx))) {
            // la espera tiene final: un PR puede quedarse abierto para siempre (CI en rojo tras el arreglo, conflicto…)
            const progress = night.closed.length + night.entries.length;
            if (progress !== waitProgress) [waitProgress, waitedMinutes] = [progress, 0];
            if (waitedMinutes + cfg.esperaCiMinutos > cfg.esperaCiMaxMinutos) {
              return finish(`quedan tickets bloqueados por PR que no se han unido en ${waitedMinutes} minutos`);
            }
            log(`Quedan tickets que esperan a un PR que pasa la CI: espero ${cfg.esperaCiMinutos} minutos.`);
            await clock.sleep(cfg.esperaCiMinutos * MINUTE);
            waitedMinutes += cfg.esperaCiMinutos;
            continue;
          }
          return finish('no quedan tickets');
        }
        reserved.clear();
        const results = await Promise.allSettled(selected.map(issue => work({ kind: 'ticket', issue })));
        entries = results.map(r => {
          if (r.status === 'rejected') throw r.reason;
          if (!r.value.usageLimit) tried.add(r.value.issue);
          return r.value;
        });
      }

      const limits = entries.map(e => e.usageLimit).filter(Boolean);
      worked += entries.length - limits.length;
      if (limits.length) {
        const latest = limits.sort((a, b) => (b.resetAt ?? 0) - (a.resetAt ?? 0))[0];
        if (!(await waitForLimit(latest))) return finish('límite de uso de la suscripción');
        continue;
      }
      unknownLimitWaits = 0;
      if (only != null) return finish(`#${only} trabajado`);
    }
  } finally {
    night.finished = clock.now();
    try {
      writeSummary(cfg, night);
    } finally {
      releaseLock(cfg.rutas.cerrojo, deps);
    }
  }
}
