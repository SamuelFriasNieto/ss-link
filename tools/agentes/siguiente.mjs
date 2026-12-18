// Qué ticket trabaja ahora el agente autónomo (ADR 0045). Funciones puras: reciben los issues ya leídos de GitHub.
//
// Un issue: { number, title, state, author, body, labels: string[], assignees: string[],
//             labelEvents: { action: 'labeled'|'unlabeled', label, actor }[] (en orden), blockedBy: { number, state }[] }
// El contexto: { owner, openIssues: Set<number> (los abiertos del repo), agentPrs: { issue, number, state }[] }

export const LABELS = { ready: 'ready-for-agent', working: 'agente-trabajando', human: 'needs-human' };

const same = (a, b) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
const isOpen = (state) => same(state, 'open');

/** Números de `Blocked by #N` en el cuerpo, como los escribe `/to-tickets`: varios por línea, en la misma línea. */
export function bodyBlockers(body) {
  const found = [];
  for (const line of (body ?? '').split(/\r?\n/)) {
    const m = /blocked by\b(.*)$/i.exec(line);
    if (!m) continue;
    for (const [, n] of m[1].matchAll(/#(\d+)/g)) found.push(Number(n));
  }
  return [...new Set(found)];
}

/** Issues abiertos que bloquean a `issue`: los nativos abiertos y los del cuerpo que siguen abiertos. */
function openBlockers(issue, context) {
  const native = (issue.blockedBy ?? []).filter((b) => isOpen(b.state)).map((b) => b.number);
  const written = bodyBlockers(issue.body).filter((n) => context.openIssues.has(n));
  return [...new Set([...native, ...written])].sort((a, b) => a - b);
}

/**
 * ¿Es de confianza? Lo creó el propietario y la última vez que se le puso `ready-for-agent` la puso él. El repositorio es
 * público: un issue ajeno es un prompt ajeno. Vale también para los arreglos de la CI. Devuelve el motivo, o null.
 */
export function trustRejection(issue, owner) {
  if (!(issue.labels ?? []).includes(LABELS.ready)) return `no tiene ${LABELS.ready}`;
  if (!same(issue.author, owner)) return `lo creó ${issue.author}, no ${owner}`;
  const lastLabeled = (issue.labelEvents ?? []).filter((e) => e.action === 'labeled' && e.label === LABELS.ready).at(-1);
  if (!lastLabeled) return `no se sabe quién le puso la etiqueta ${LABELS.ready}`;
  if (!same(lastLabeled.actor, owner)) return `la etiqueta ${LABELS.ready} la puso ${lastLabeled.actor}, no ${owner}`;
  return null;
}

/** Todo lo que no depende de los bloqueadores. Devuelve el motivo para descartarlo, o null. */
function basicRejection(issue, context) {
  if (!isOpen(issue.state)) return 'está cerrado';
  const labels = issue.labels ?? [];
  if (!labels.includes(LABELS.ready)) return `no tiene ${LABELS.ready}`;
  for (const l of [LABELS.human, LABELS.working]) if (labels.includes(l)) return `tiene ${l}`;
  if (issue.assignees?.length) return `está asignado a ${issue.assignees.join(', ')}`;
  const untrusted = trustRejection(issue, context.owner);
  if (untrusted) return untrusted;
  const pr = context.agentPrs.find((p) => p.issue === issue.number && (isOpen(p.state) || same(p.state, 'merged')));
  if (pr) return `ya tiene el PR #${pr.number} (${pr.state.toLowerCase()})`;
  return null;
}

/** Por qué `issue` no es candidato, o null si lo es. */
export function rejectionReason(issue, context) {
  const basic = basicRejection(issue, context);
  if (basic) return basic;
  const blockers = openBlockers(issue, context);
  if (blockers.length) return `lo bloquea ${blockers.map((n) => `#${n}`).join(', ')}`;
  return null;
}

/** El siguiente ticket: entre los candidatos, el de número más bajo. `/to-tickets` publica primero los bloqueadores. */
export function nextIssue(issues, context) {
  return [...issues].sort((a, b) => a.number - b.number).find((i) => rejectionReason(i, context) === null) ?? null;
}

/**
 * ¿Hay un ticket listo que solo espera a issues con un PR de agente abierto (pasando la CI, a punto de unirse)? Entonces
 * merece la pena esperar (con un tope) en vez de terminar.
 */
export function waitingOnCi(issues, context) {
  // un PR cuyo issue está en needs-human no se va a unir solo: no merece la espera
  const stuck = new Set(issues.filter((i) => (i.labels ?? []).includes(LABELS.human)).map((i) => i.number));
  const pending = new Set(context.agentPrs.filter((p) => isOpen(p.state) && !stuck.has(p.issue)).map((p) => p.issue));
  return issues.some((issue) => {
    if (basicRejection(issue, context)) return false;
    const blockers = openBlockers(issue, context);
    return blockers.length > 0 && blockers.every((n) => pending.has(n));
  });
}

// Rutas declaradas por el propietario, separadas por comas. Un directorio reserva todo su árbol.
function paths(issue) {
  return [...(issue.body ?? '').matchAll(/^Rutas:[ \t]*(.+)$/gim)].flatMap(m => m[1].split(','))
    .map(p => p.trim().toLowerCase().replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')).filter(Boolean);
}

export function conflicts(a, b, groups) {
  if (groups.some(g => g.includes(a.number) && g.includes(b.number))) return true;
  return paths(a).some(x => paths(b).some(y => x === y || x.startsWith(y + '/') || y.startsWith(x + '/')));
}

export function batch(issues, ctx, capacity, groups) {
  const selected = [];
  const remaining = [...issues];
  while (selected.length < capacity) {
    const candidate = nextIssue(remaining.filter(i => !selected.some(s => conflicts(i, s, groups))), ctx);
    if (!candidate) break;
    selected.push(candidate);
    remaining.splice(remaining.indexOf(candidate), 1);
  }
  return selected;
}
