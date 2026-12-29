// Qué tecla y qué botón del mando hacen cada cosa: los botones de la consola y los atajos de la app. Se recuerda entre
// sesiones, para todos los juegos.

/** Botones libretro (bit de `InputState.buttons`). */
export const JOYPAD = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, X: 9, L: 10, R: 11 } as const;

/** Los de la DS, que son también los de la 3DS. */
export const CONSOLE_BUTTONS = ['a', 'b', 'x', 'y', 'l', 'r', 'start', 'select', 'up', 'down', 'left', 'right'] as const;
/** Los emotes de los amigos en el mapa (ADR 0048), del 1 al 8. En el mando van con el stick derecho, en `gamepad.ts`. */
export const EMOTE_SHORTCUTS = ['emote1', 'emote2', 'emote3', 'emote4', 'emote5', 'emote6', 'emote7', 'emote8'] as const;
export const APP_SHORTCUTS = ['slower', 'faster', 'swap', ...EMOTE_SHORTCUTS] as const;
export type ConsoleButton = (typeof CONSOLE_BUTTONS)[number];
/** El joystick de la consola que lo tenga, con teclas (ADR 0076). En el mando es siempre el stick izquierdo. */
export const STICK_DIRECTIONS = ['stickUp', 'stickDown', 'stickLeft', 'stickRight'] as const;
export type AppShortcut = (typeof APP_SHORTCUTS)[number];
export type StickDirection = (typeof STICK_DIRECTIONS)[number];
export type EmoteShortcut = (typeof EMOTE_SHORTCUTS)[number];
export type Action = ConsoleButton | AppShortcut | StickDirection;
/** En el orden de Ajustes → Controles. Si al leer dos acciones comparten tecla, se la queda la primera. */
export const ACTIONS: readonly Action[] = [...CONSOLE_BUTTONS, ...APP_SHORTCUTS, ...STICK_DIRECTIONS];

export const BUTTON_BIT: Record<ConsoleButton, number> = {
  a: JOYPAD.A,
  b: JOYPAD.B,
  x: JOYPAD.X,
  y: JOYPAD.Y,
  l: JOYPAD.L,
  r: JOYPAD.R,
  start: JOYPAD.START,
  select: JOYPAD.SELECT,
  up: JOYPAD.UP,
  down: JOYPAD.DOWN,
  left: JOYPAD.LEFT,
  right: JOYPAD.RIGHT,
};

export type Device = 'keyboard' | 'gamepad';

export interface Controls {
  /** `KeyboardEvent.code`, o null si la acción no tiene tecla. */
  keyboard: Record<Action, string | null>;
  /** Índice del botón del mando en la distribución estándar, o null si no tiene. */
  gamepad: Record<Action, number | null>;
}

/** Los de fábrica. En el mando, por posición, como en una DS: el A es el botón de la derecha. Documentados en docs/playing.md. */
export const DEFAULT_CONTROLS: Controls = {
  keyboard: {
    a: 'KeyX',
    b: 'KeyZ',
    x: 'KeyS',
    y: 'KeyA',
    l: 'KeyQ',
    r: 'KeyW',
    start: 'Enter',
    select: 'ShiftRight',
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    slower: 'Comma',
    faster: 'Period',
    swap: 'KeyE',
    ...(Object.fromEntries(EMOTE_SHORTCUTS.map((e, i) => [e, `Digit${i + 1}`])) as Record<EmoteShortcut, string>),
    stickUp: 'KeyI',
    stickDown: 'KeyK',
    stickLeft: 'KeyJ',
    stickRight: 'KeyL',
  },
  gamepad: {
    a: 1,
    b: 0,
    x: 3,
    y: 2,
    l: 4,
    r: 5,
    start: 9,
    select: 8,
    up: 12,
    down: 13,
    left: 14,
    right: 15,
    slower: 6,
    faster: 7,
    swap: 11,
    ...(Object.fromEntries(EMOTE_SHORTCUTS.map((e) => [e, null])) as Record<EmoteShortcut, null>),
    stickUp: null,
    stickDown: null,
    stickLeft: null,
    stickRight: null,
  },
};

/** El número del emote (1 a 8) de un atajo, o null si no es de un emote. */
export function emoteOf(shortcut: string): number | null {
  const i = (EMOTE_SHORTCUTS as readonly string[]).indexOf(shortcut);
  return i < 0 ? null : i + 1;
}

/** Teclas que no se pueden asignar: Esc sale de la pantalla completa y cancela; F1–F4 son los estados de guardado; la Mayús izquierda los guarda. */
export const RESERVED_KEYS: readonly string[] = ['Escape', 'F1', 'F2', 'F3', 'F4', 'ShiftLeft'];
const MAX_BUTTON = 31;

const valid: Record<Device, (v: unknown) => boolean> = {
  keyboard: (v) => typeof v === 'string' && v !== '' && !RESERVED_KEYS.includes(v),
  gamepad: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_BUTTON,
};

/** Da `code` a `action`. Si era de otra acción, esa se queda sin nada, y se dice cuál. Un código no válido no cambia nada. */
export function assign(controls: Controls, device: Device, action: Action, code: string | number | null): { controls: Controls; lost: Action | null } {
  if (code !== null && !valid[device](code)) return { controls, lost: null };
  if (controls[device][action] === code) return { controls, lost: null };
  const map: Record<Action, string | number | null> = { ...controls[device] };
  const lost = code === null ? null : (ACTIONS.find((a) => a !== action && map[a] === code) ?? null);
  if (lost) map[lost] = null;
  map[action] = code;
  return { controls: { ...controls, [device]: map } as Controls, lost };
}

const KEY = 'sslink.controls';

/** Las asignaciones guardadas. Cada una que no se entienda vuelve a la de fábrica, sin afectar a las demás. */
export function loadControls(store: Pick<Storage, 'getItem'>): Controls {
  let saved: Record<string, unknown> = {};
  try {
    saved = Object(JSON.parse(store.getItem(KEY) ?? '{}'));
  } catch {
    // nada guardado que se pueda leer
  }
  const read = (device: Device) => {
    const from = Object(saved[device]) as Record<string, unknown>;
    const taken = new Set<unknown>();
    const out = {} as Record<Action, string | number | null>;
    for (const a of ACTIONS) {
      const v = from[a] === null || valid[device](from[a]) ? (from[a] as string | number | null) : DEFAULT_CONTROLS[device][a];
      out[a] = v !== null && taken.has(v) ? null : v;
      if (out[a] !== null) taken.add(out[a]);
    }
    return out;
  };
  return { keyboard: read('keyboard'), gamepad: read('gamepad') } as Controls;
}

export function saveControls(store: Pick<Storage, 'setItem'>, controls: Controls): void {
  try {
    store.setItem(KEY, JSON.stringify(controls));
  } catch (err) {
    console.error('No se pudieron guardar los controles:', err);
  }
}

/** Tecla o botón → bit libretro, solo de los botones de la consola que tienen algo asignado. */
export function buttonBits<C extends string | number>(map: Record<Action, C | null>): Map<C, number> {
  return new Map(CONSOLE_BUTTONS.flatMap((b) => (map[b] === null ? [] : [[map[b] as C, BUTTON_BIT[b]] as [C, number]])));
}
