// Plan de pulsaciones para el arranque sin ventana (tools/headless/cli.ts).

export const BUTTONS = ['B', 'Y', 'SELECT', 'START', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'X', 'L', 'R'] as const;
export type Button = (typeof BUTTONS)[number];

export type PlanStep =
  | { wait: number }
  | { press: Button[]; frames: number; after: number }
  /** Toca la pantalla de abajo, en sus píxeles: x de 0 a 255, y de 0 a 191. */
  | { touch: [number, number]; frames: number; after: number }
  | { shot: string }
  | { dump: string }
  /** Copia lo que hay guardado en el cartucho a un `.sav`. */
  | { save: string }
  /** El texto instantáneo (ADR 0068), desde aquí. */
  | { instantText: boolean };

const ACTIONS = ['wait', 'press', 'touch', 'shot', 'dump', 'save', 'instantText'] as const;
/** Claves permitidas en cada tipo de paso, además de la propia acción. */
const MODIFIERS: Record<(typeof ACTIONS)[number], string[]> = { wait: [], press: ['frames', 'after'], touch: ['frames', 'after'], shot: [], dump: [], save: [], instantText: [] };
const SAFE_NAME = /^[\w.-]+$/;
const SCREEN = [256, 192];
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
    if (action === 'press' || action === 'touch') {
      const frames = step.frames ?? 6;
      const after = step.after ?? 0;
      if (!isCount(frames) || !isCount(after)) throw new Error(`${where}: frames y after deben ser enteros >= 0`);
      const times = { frames: frames as number, after: after as number };
      if (action === 'touch') {
        const at = step.touch;
        if (!Array.isArray(at) || at.length !== 2 || !at.every((v, i) => isCount(v) && v < SCREEN[i])) throw new Error(`${where}: touch debe ser [x, y] en la pantalla de abajo (256 × 192)`);
        return { touch: [at[0], at[1]], ...times };
      }
      if (typeof step.press !== 'string') throw new Error(`${where}: press debe ser texto, p. ej. "A" o "A+B"`);
      const buttons = step.press.split('+');
      const bad = buttons.find((b) => !BUTTONS.includes(b as Button));
      if (bad !== undefined) throw new Error(`${where}: el botón "${bad}" no existe (válidos: ${BUTTONS.join(', ')})`);
      return { press: buttons as Button[], ...times };
    }
    if (action === 'instantText') {
      if (typeof step.instantText !== 'boolean') throw new Error(`${where}: instantText debe ser true o false`);
      return { instantText: step.instantText };
    }
    const name = step[action];
    if (typeof name !== 'string' || !SAFE_NAME.test(name)) throw new Error(`${where}: ${action} debe ser un nombre de archivo sin rutas`);
    return action === 'shot' ? { shot: name } : action === 'dump' ? { dump: name } : { save: name };
  });
}
