// Plan de pulsaciones para el arranque sin ventana (tools/headless/cli.ts).
import { type Condition, parseCondition } from './until';

export const BUTTONS = ['B', 'Y', 'SELECT', 'START', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'X', 'L', 'R'] as const;
export type Button = (typeof BUTTONS)[number];

export type PlanStep =
  | { wait: number }
  | { press: Button[]; frames: number; after: number }
  /** Toca la pantalla táctil, en sus píxeles: en la DS, x de 0 a 255, y de 0 a 191. */
  | { touch: [number, number]; frames: number; after: number }
  | { shot: string }
  | { dump: string }
  /** Copia lo que hay guardado en el cartucho a un `.sav`. */
  | { save: string }
  /** El texto instantáneo (ADR 0068), desde aquí. */
  | { instantText: boolean };

/** Juega hasta que se cumple la condición, con `max` fotogramas como mucho. `keys`: lo que se pulsa mientras, por turnos. */
export interface UntilPlanStep {
  until: Condition;
  keys: Button[][];
  frames: number;
  after: number;
  max: number;
}

interface PlanOptions {
  until: true;
  touchScreen?: readonly [number, number];
}

const ACTIONS = ['wait', 'press', 'touch', 'shot', 'dump', 'save', 'instantText'] as const;
/** Claves permitidas en cada tipo de paso, además de la propia acción. */
const MODIFIERS: Record<(typeof ACTIONS)[number], string[]> = {
  wait: [],
  press: ['frames', 'after'],
  touch: ['frames', 'after'],
  shot: [],
  dump: [],
  save: [],
  instantText: [],
};
const UNTIL_KEYS = ['press', 'frames', 'after', 'max'];
/** Un paso andando: con un toque más corto, el personaje solo se gira. */
const STEP_FRAMES = 24;
const DIRECTIONS: readonly string[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
const SAFE_NAME = /^[\w.-]+$/;
/** La táctil de la DS. */
const SCREEN = [256, 192] as const;
const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;

/** «A» o «A+B» (a la vez). */
function parseButtons(text: string, where: string): Button[] {
  const buttons = text.split('+');
  const bad = buttons.find((b) => !BUTTONS.includes(b as Button));
  if (bad !== undefined) throw new Error(`${where}: el botón "${bad}" no existe (válidos: ${BUTTONS.join(', ')})`);
  return buttons as Button[];
}

function parseUntil(step: Record<string, unknown>, where: string): UntilPlanStep {
  const unknown = Object.keys(step).filter((k) => k !== 'until' && !UNTIL_KEYS.includes(k));
  if (unknown.length) throw new Error(`${where}: claves no válidas para "until": ${unknown.join(', ')}`);
  if (typeof step.until !== 'string') throw new Error(`${where}: until debe ser texto, p. ej. "map"`);
  if (step.press !== undefined && typeof step.press !== 'string') throw new Error(`${where}: press debe ser texto, p. ej. "A" o "LEFT,RIGHT"`);
  let until: Condition;
  try {
    until = parseCondition(step.until);
  } catch (err) {
    throw new Error(`${where}: ${(err as Error).message}`, { cause: err });
  }
  const keys = step.press === undefined ? [] : step.press.split(',').map((turn) => parseButtons(turn, where));
  const { frames = keys.flat().some((k) => DIRECTIONS.includes(k)) ? STEP_FRAMES : 6, after = 20, max = 3600 } = step;
  if (!isCount(frames) || !isCount(after) || !isCount(max) || !frames || !max) throw new Error(`${where}: frames y max deben ser enteros > 0, y after, >= 0`);
  return { until, keys, frames: frames as number, after: after as number, max: max as number };
}

/**
 * Valida un plan (lista de pasos) y rellena los valores por defecto. Cada paso hace exactamente una cosa
 * y solo admite claves conocidas: un plan que no hace lo que dice se rechaza diciendo qué paso falla.
 */
export function parsePlan(json: unknown): PlanStep[];
/**
 * Con `until`, también los pasos que esperan a una condición. Quien no sabe esperar los rechaza, en vez de saltárselos.
 * `touchScreen`: lo que mide la táctil de la consola, si no es la DS.
 */
export function parsePlan(json: unknown, options: PlanOptions): (PlanStep | UntilPlanStep)[];
export function parsePlan(json: unknown, options?: PlanOptions): (PlanStep | UntilPlanStep)[] {
  if (!Array.isArray(json)) throw new Error('El plan debe ser una lista de pasos');
  const screen = options?.touchScreen ?? SCREEN;
  return json.map((raw, i) => {
    const where = `paso ${i + 1}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(`${where}: debe ser un objeto, no ${JSON.stringify(raw)}`);
    const step = raw as Record<string, unknown>;
    if ('until' in step) {
      if (!options?.until) throw new Error(`${where}: esta herramienta no sabe esperar con "until" (solo headless)`);
      return parseUntil(step, where);
    }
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
        if (!Array.isArray(at) || at.length !== 2 || !at.every((v, i) => isCount(v) && v < screen[i]))
          throw new Error(`${where}: touch debe ser [x, y] en la pantalla de abajo (${screen.join(' × ')})`);
        return { touch: [at[0], at[1]], ...times };
      }
      if (typeof step.press !== 'string') throw new Error(`${where}: press debe ser texto, p. ej. "A" o "A+B"`);
      return { press: parseButtons(step.press, where), ...times };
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
