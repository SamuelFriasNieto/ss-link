import { describe, expect, test } from 'vitest';
import { bodyBlockers, nextIssue, rejectionReason, trustRejection, waitingOnCi } from './siguiente.mjs';

const OWNER = 'SamuelFriasNieto';

/** Un issue candidato; `over` cambia lo que haga falta. */
const issue = (number, over = {}) => ({
  number,
  title: `Ticket ${number}`,
  state: 'OPEN',
  author: OWNER,
  body: '',
  labels: ['ready-for-agent'],
  assignees: [],
  labelEvents: [{ action: 'labeled', label: 'ready-for-agent', actor: OWNER }],
  blockedBy: [],
  ...over,
});

const ctx = (over = {}) => ({ owner: OWNER, openIssues: new Set(), agentPrs: [], ...over });

describe('rejectionReason: por qué un issue no es candidato', () => {
  test('un issue abierto de Samuel, etiquetado por él y sin nada pendiente es candidato', () => {
    expect(rejectionReason(issue(1), ctx())).toBeNull();
  });

  test('cerrado', () => {
    expect(rejectionReason(issue(1, { state: 'CLOSED' }), ctx())).toMatch(/cerrado/);
  });

  test('sin ready-for-agent', () => {
    expect(rejectionReason(issue(1, { labels: ['bug'] }), ctx())).toMatch(/ready-for-agent/);
  });

  test('con needs-human o agente-trabajando', () => {
    expect(rejectionReason(issue(1, { labels: ['ready-for-agent', 'needs-human'] }), ctx())).toMatch(/needs-human/);
    expect(rejectionReason(issue(1, { labels: ['ready-for-agent', 'agente-trabajando'] }), ctx())).toMatch(/agente-trabajando/);
  });

  test('ya asignado', () => {
    expect(rejectionReason(issue(1, { assignees: [OWNER] }), ctx())).toMatch(/asignado/);
  });

  test('creado por otra persona: un issue ajeno es un prompt ajeno', () => {
    expect(rejectionReason(issue(1, { author: 'alguien' }), ctx())).toMatch(/alguien/);
  });

  test('la etiqueta la puso otra persona', () => {
    const labelEvents = [{ action: 'labeled', label: 'ready-for-agent', actor: 'alguien' }];
    expect(rejectionReason(issue(1, { labelEvents }), ctx())).toMatch(/etiqueta.*alguien/);
  });

  test('cuenta la última vez que se puso: Samuel la puso, otro la quitó y la volvió a poner', () => {
    const labelEvents = [
      { action: 'labeled', label: 'ready-for-agent', actor: OWNER },
      { action: 'unlabeled', label: 'ready-for-agent', actor: 'alguien' },
      { action: 'labeled', label: 'ready-for-agent', actor: 'alguien' },
    ];
    expect(rejectionReason(issue(1, { labelEvents }), ctx())).toMatch(/alguien/);
    // y al revés: otro la puso, pero la última vez la puso Samuel
    expect(rejectionReason(issue(1, { labelEvents: [...labelEvents, { action: 'labeled', label: 'ready-for-agent', actor: OWNER }] }), ctx())).toBeNull();
  });

  test('sin ningún evento que diga quién puso la etiqueta', () => {
    expect(rejectionReason(issue(1, { labelEvents: [{ action: 'labeled', label: 'bug', actor: OWNER }] }), ctx())).toMatch(/etiqueta/);
  });

  test('el nombre del propietario no distingue mayúsculas', () => {
    expect(rejectionReason(issue(1, { author: OWNER.toLowerCase() }), ctx())).toBeNull();
  });

  test('con un bloqueador nativo abierto, no; cerrado, sí', () => {
    expect(rejectionReason(issue(2, { blockedBy: [{ number: 1, state: 'OPEN' }] }), ctx())).toMatch(/#1/);
    expect(rejectionReason(issue(2, { blockedBy: [{ number: 1, state: 'CLOSED' }] }), ctx())).toBeNull();
  });

  test('con «Blocked by #N» en el cuerpo y #N abierto, no; cerrado, sí', () => {
    const blocked = issue(3, { body: 'Hacer X.\n\nBlocked by #1' });
    expect(rejectionReason(blocked, ctx({ openIssues: new Set([1]) }))).toMatch(/#1/);
    expect(rejectionReason(blocked, ctx({ openIssues: new Set([5]) }))).toBeNull();
  });

  test('con un PR abierto o ya unido de agent/issue-<n>', () => {
    expect(rejectionReason(issue(4), ctx({ agentPrs: [{ issue: 4, state: 'OPEN', number: 50 }] }))).toMatch(/#50/);
    expect(rejectionReason(issue(4), ctx({ agentPrs: [{ issue: 4, state: 'MERGED', number: 51 }] }))).toMatch(/#51/);
    // un PR cerrado sin unir no impide volver a intentarlo
    expect(rejectionReason(issue(4), ctx({ agentPrs: [{ issue: 4, state: 'CLOSED', number: 52 }] }))).toBeNull();
    // el PR de otro issue no cuenta
    expect(rejectionReason(issue(4), ctx({ agentPrs: [{ issue: 40, state: 'OPEN', number: 53 }] }))).toBeNull();
  });
});

describe('bodyBlockers: «Blocked by #N» en el cuerpo, como lo escribe /to-tickets', () => {
  test('uno o varios, con cualquier mayúscula, en una o varias líneas', () => {
    expect(bodyBlockers('Blocked by #12')).toEqual([12]);
    expect(bodyBlockers('- blocked by #3, #4 and #5\n- BLOCKED BY: #7')).toEqual([3, 4, 5, 7]);
    expect(bodyBlockers('## Blocked by\n\n- #8\n- #9')).toEqual([]); // solo en la misma línea
  });

  test('sin cuerpo o sin bloqueadores', () => {
    expect(bodyBlockers(undefined)).toEqual([]);
    expect(bodyBlockers('Ver #3 para el contexto')).toEqual([]);
  });

  test('no repite números', () => {
    expect(bodyBlockers('Blocked by #3\nBlocked by #3')).toEqual([3]);
  });
});

describe('nextIssue: el siguiente ticket', () => {
  test('entre los candidatos, el de número más bajo', () => {
    const issues = [issue(9), issue(4, { author: 'alguien' }), issue(6), issue(7)];
    expect(nextIssue(issues, ctx())?.number).toBe(6);
  });

  test('ninguno si no hay candidatos o la lista está vacía', () => {
    expect(nextIssue([], ctx())).toBeNull();
    expect(nextIssue([issue(1, { labels: [] })], ctx())).toBeNull();
  });

  test('un ticket bloqueado por otro abierto espera aunque tenga número más bajo', () => {
    const issues = [issue(2, { body: 'Blocked by #5' }), issue(5)];
    expect(nextIssue(issues, ctx({ openIssues: new Set([2, 5]) }))?.number).toBe(5);
  });
});

describe('waitingOnCi: merece la pena esperar a que se una un PR que está pasando la CI', () => {
  test('sí, si un ticket listo solo espera a issues con un PR de agente abierto', () => {
    const issues = [issue(2, { body: 'Blocked by #1' })];
    const c = ctx({ openIssues: new Set([1, 2]), agentPrs: [{ issue: 1, state: 'OPEN', number: 30 }] });
    expect(waitingOnCi(issues, c)).toBe(true);
  });

  test('no, si algún bloqueador no tiene PR abierto (nadie lo va a resolver esta noche)', () => {
    const issues = [issue(3, { body: 'Blocked by #1, #2' })];
    const c = ctx({ openIssues: new Set([1, 2, 3]), agentPrs: [{ issue: 1, state: 'OPEN', number: 30 }] });
    expect(waitingOnCi(issues, c)).toBe(false);
  });

  test('no, si el ticket bloqueado no está listo por otra razón', () => {
    const issues = [issue(2, { body: 'Blocked by #1', labels: ['ready-for-agent', 'needs-human'] })];
    const c = ctx({ openIssues: new Set([1, 2]), agentPrs: [{ issue: 1, state: 'OPEN', number: 30 }] });
    expect(waitingOnCi(issues, c)).toBe(false);
  });

  test('también con bloqueadores nativos', () => {
    const issues = [issue(2, { blockedBy: [{ number: 1, state: 'OPEN' }] })];
    const c = ctx({ openIssues: new Set([1, 2]), agentPrs: [{ issue: 1, state: 'OPEN', number: 30 }] });
    expect(waitingOnCi(issues, c)).toBe(true);
  });

  test('no, si el PR del bloqueador no se va a unir solo (su issue está en needs-human)', () => {
    const issues = [issue(1, { labels: ['ready-for-agent', 'needs-human'] }), issue(2, { body: 'Blocked by #1' })];
    const c = ctx({ openIssues: new Set([1, 2]), agentPrs: [{ issue: 1, state: 'OPEN', number: 30 }] });
    expect(waitingOnCi(issues, c)).toBe(false);
  });

  test('no, sin tickets', () => {
    expect(waitingOnCi([], ctx())).toBe(false);
  });
});

describe('trustRejection: ¿es un issue de confianza? (lo creó y lo etiquetó el propietario)', () => {
  test('sí, aunque esté asignado o tenga PR: solo mira quién lo creó y quién puso la etiqueta', () => {
    expect(trustRejection(issue(1, { assignees: [OWNER] }), OWNER)).toBeNull();
  });

  test('no, si lo creó otro, si la etiqueta la puso otro o si no tiene la etiqueta', () => {
    expect(trustRejection(issue(1, { author: 'alguien' }), OWNER)).toMatch(/alguien/);
    expect(trustRejection(issue(1, { labelEvents: [{ action: 'labeled', label: 'ready-for-agent', actor: 'alguien' }] }), OWNER)).toMatch(/alguien/);
    expect(trustRejection(issue(1, { labels: [] }), OWNER)).toMatch(/ready-for-agent/);
  });
});
