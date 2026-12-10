// Plan de pulsaciones para el arranque sin ventana (tools/headless/cli.ts).

export const BUTTONS = ['B', 'Y', 'SELECT', 'START', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'X', 'L', 'R'] as const;
export type Button = (typeof BUTTONS)[number];

export type PlanStep =
  | { wait: number }
  | { press: Button[]; frames: number; after: number }
  | { shot: string }
  | { dump: string };

const ACTIONS = ['wait', 'press', 'shot', 'dump'] as const;
/** Claves permitidas en cada tipo de paso, además de la propia acción. */
const MODIFIERS: Record<(typeof ACTIONS)[number], string[]> = { wait: [], press: ['frames', 'after'], shot: [], dump: [] };
const SAFE_NAME = /^[\w.-]+$/;
const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;

/**
 * Valida un plan (lista de pasos) y rellena los valores por defecto. Cada paso hace exactamente una cosa
 * y solo admite claves conocidas: un plan que no hace lo que dice se rechaza diciendo qué paso falla.
 */
export function parsePlan(json: unknown): PlanStep[] {
  if (!Array.isArray(json)) throw new Error('El plan debe ser una lista de pasos');
  return json.map((raw, i) => {
    const where = `paso ${i + 1}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(`${where}: debe ser un objeto, no ${JSON.stringify(raw)}`);
    const step = raw as Record<string, unknown>;
    const actions = ACTIONS.filter((a) => a in step);
    if (actions.length !== 1) throw new Error(`${where}: debe tener una sola acción (${ACTIONS.join(', ')}): ${JSON.stringify(raw)}`);
    const action = actions[0];
    const unknown = Object.keys(step).filter((k) => k !== action && !MODIFIERS[action].includes(k));
    if (unknown.length) throw new Error(`${where}: claves no válidas para "${action}": ${unknown.join(', ')}`);

    if (action === 'wait') {
      if (!isCount(step.wait)) throw new Error(`${where}: wait debe ser un entero >= 0`);
      return { wait: step.wait as number };
    }
    if (action === 'press') {
      if (typeof step.press !== 'string') throw new Error(`${where}: press debe ser texto, p. ej. "A" o "A+B"`);
      const buttons = step.press.split('+');
      const bad = buttons.find((b) => !BUTTONS.includes(b as Button));
      if (bad !== undefined) throw new Error(`${where}: el botón "${bad}" no existe (válidos: ${BUTTONS.join(', ')})`);
      const frames = step.frames ?? 6;
      const after = step.after ?? 0;
      if (!isCount(frames) || !isCount(after)) throw new Error(`${where}: frames y after deben ser enteros >= 0`);
      return { press: buttons as Button[], frames: frames as number, after: after as number };
    }
    const name = step[action];
    if (typeof name !== 'string' || !SAFE_NAME.test(name)) throw new Error(`${where}: ${action} debe ser un nombre de archivo sin rutas`);
    return action === 'shot' ? { shot: name } : { dump: name };
  });
}
