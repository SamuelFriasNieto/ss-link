# Mando y controles configurables: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** jugar con mando (botones, cruceta y stick izquierdo) y poder cambiar qué tecla y qué botón hace cada botón de la DS y cada atajo de la app (frenar, acelerar, intercambiar pantallas), desde una ventana «Controles» en la barra.

**Architecture:** todo en `apps/desktop/src/renderer`. Un modelo de asignaciones (`controls.ts`) que se guarda en `localStorage`; un lector de mandos (`gamepad.ts`) sobre la API Gamepad, que la app consulta en cada refresco de la pantalla; `Input` une teclado y mando en el mismo `InputState` de siempre; `shortcuts.ts` lee sus teclas de las asignaciones; y una ventana modal (`Controls.tsx`) para cambiarlas. Sin cambios en el núcleo, los puertos ni el protocolo con el motor.

**Tech Stack:** TypeScript estricto, React 19, Vitest 5 con jsdom y Testing Library, Electron 45 (Chromium: API Gamepad).

**Spec:** `docs/superpowers/specs/2026-12-13-mando-y-controles-configurables-design.md`

## Global Constraints

- Código e identificadores en inglés; comentarios, textos de la interfaz y documentación en español.
- Capa `app`: React/DOM permitido en `apps/desktop/src/renderer`. No se toca `packages/*`.
- TDD: escribe el test, **míralo fallar**, implementa lo mínimo, míralo pasar.
- Commits con la puerta del `pre-commit` (`tools/harness/gate.mjs`): `git add` de todo lo que va en el commit y `git commit`. Si la puerta pide revisión, lanza el subagente `revisor` con exactamente los valores `base`, `tree`, `round` y `report` que indique, espera su informe y repite el mismo commit. Nunca `--no-verify`.
- Los mensajes de commit terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Clave de `localStorage`: `sslink.controls`. Zona muerta del stick: `0.5`. Umbral de los gatillos: `value > 0.5`.
- Teclas que no se pueden asignar: `Escape`, `F1`, `F2`, `F3`, `F4` (salir y cancelar; estados de guardado).
- Comando de tests del paquete: `pnpm --filter @ss-link/desktop test -- <ruta>` (desde la raíz del repo).

## Mapa de archivos

| Archivo | Qué |
|---|---|
| `apps/desktop/src/renderer/controls.ts` (nuevo) | Acciones, `JOYPAD`, valores de fábrica, `assign`, `loadControls`/`saveControls`, `dsBits` |
| `apps/desktop/src/renderer/gamepad.ts` (nuevo) | `GamepadReader`: mandos → máscara, atajos y botones recién pulsados |
| `apps/desktop/src/renderer/input.ts` | Teclas desde las asignaciones; une teclado y mando; se puede suspender |
| `apps/desktop/src/renderer/shortcuts.ts` | Teclas de los atajos desde las asignaciones; la guarda de Select sigue a su tecla |
| `apps/desktop/src/renderer/control-names.ts` (nuevo) | Nombres legibles de acciones, teclas y botones |
| `apps/desktop/src/renderer/Controls.tsx` (nuevo) | La ventana Controles |
| `apps/desktop/src/renderer/Toolbar.tsx`, `icons.tsx`, `style.css` | Botón «Controles», su icono y los estilos de la ventana |
| `apps/desktop/src/renderer/App.tsx` | Une todo: asignaciones, lector del mando, ventana |
| `README.md`, `apps/desktop/CLAUDE.md` | Documentación |

---

### Task 1: Modelo de asignaciones (`controls.ts`)

**Files:**
- Create: `apps/desktop/src/renderer/controls.ts`
- Modify: `apps/desktop/src/renderer/input.ts` (solo mover `JOYPAD`)
- Test: `apps/desktop/test/renderer/controls.test.ts`

**Interfaces:**
- Produces:
  - `JOYPAD` (movido aquí desde `input.ts`; `input.ts` lo reexporta).
  - `DS_BUTTONS`, `APP_SHORTCUTS`, `ACTIONS`; tipos `DsButton`, `AppShortcut`, `Action`, `Device = 'keyboard' | 'gamepad'`.
  - `interface Controls { keyboard: Record<Action, string | null>; gamepad: Record<Action, number | null> }`.
  - `BUTTON_BIT: Record<DsButton, number>`, `DEFAULT_CONTROLS: Controls`, `RESERVED_KEYS: readonly string[]`.
  - `assign(controls, device, action, code: string | number | null): { controls: Controls; lost: Action | null }`.
  - `loadControls(store: Pick<Storage, 'getItem'>): Controls`, `saveControls(store: Pick<Storage, 'setItem'>, c: Controls): void`.
  - `dsBits<C extends string | number>(map: Record<Action, C | null>): Map<C, number>`: código → bit libretro, solo botones de la DS.

- [ ] **Step 1: Write the failing test**

`apps/desktop/test/renderer/controls.test.ts`:

```ts
import { describe, expect, test, vi } from 'vitest';
import { assign, DEFAULT_CONTROLS, dsBits, JOYPAD, loadControls, saveControls, type Controls } from '../../src/renderer/controls';

const KEY = 'sslink.controls';
const store = (saved: unknown) => ({ getItem: (k: string) => (k === KEY ? (typeof saved === 'string' ? saved : JSON.stringify(saved)) : null) });

describe('valores de fábrica', () => {
  test('teclado: los de siempre, y los atajos , . E', () => {
    expect(DEFAULT_CONTROLS.keyboard).toMatchObject({ a: 'KeyX', b: 'KeyZ', select: 'ShiftRight', up: 'ArrowUp', slower: 'Comma', faster: 'Period', swap: 'KeyE' });
  });

  test('mando por posición: A de la DS es el botón de la derecha (1), B el de abajo (0)', () => {
    expect(DEFAULT_CONTROLS.gamepad).toEqual({ a: 1, b: 0, x: 3, y: 2, l: 4, r: 5, start: 9, select: 8, up: 12, down: 13, left: 14, right: 15, slower: 6, faster: 7, swap: 11 });
  });
});

describe('assign', () => {
  test('cambia la tecla de una acción', () => {
    const { controls, lost } = assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyP');
    expect(controls.keyboard.a).toBe('KeyP');
    expect(lost).toBeNull();
    expect(DEFAULT_CONTROLS.keyboard.a).toBe('KeyX'); // no cambia el original
  });

  test('si la tecla era de otra acción, esa se queda sin nada y se dice cuál', () => {
    const { controls, lost } = assign(DEFAULT_CONTROLS, 'keyboard', 'b', 'Enter');
    expect(controls.keyboard.b).toBe('Enter');
    expect(controls.keyboard.start).toBeNull();
    expect(lost).toBe('start');
  });

  test('lo mismo con los botones del mando', () => {
    const { controls, lost } = assign(DEFAULT_CONTROLS, 'gamepad', 'faster', 5);
    expect(controls.gamepad).toMatchObject({ faster: 5, r: null });
    expect(lost).toBe('r');
  });

  test('volver a asignar la misma tecla no quita nada', () => {
    expect(assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyX')).toEqual({ controls: DEFAULT_CONTROLS, lost: null });
  });

  test('null deja la acción sin asignar', () => {
    expect(assign(DEFAULT_CONTROLS, 'gamepad', 'swap', null).controls.gamepad.swap).toBeNull();
  });

  test('Esc y F1–F4 no se pueden asignar: no cambia nada', () => {
    for (const code of ['Escape', 'F1', 'F4']) expect(assign(DEFAULT_CONTROLS, 'keyboard', 'a', code)).toEqual({ controls: DEFAULT_CONTROLS, lost: null });
  });
});

describe('loadControls', () => {
  test('sin nada guardado, o ilegible: los de fábrica', () => {
    expect(loadControls(store(null))).toEqual(DEFAULT_CONTROLS);
    expect(loadControls(store('{no es json'))).toEqual(DEFAULT_CONTROLS);
  });

  test('cada entrada que no se entienda vuelve a la de fábrica, sin afectar a las demás', () => {
    const c = loadControls(store({ keyboard: { a: 'KeyP', b: 7, x: '', y: 'Escape' }, gamepad: { a: 2.5, b: -1, l: 40, r: 6 } }));
    expect(c.keyboard).toMatchObject({ a: 'KeyP', b: 'KeyZ', x: 'KeyS', y: 'KeyA' });
    expect(c.gamepad).toMatchObject({ a: 1, b: 0, l: 4, r: 6 });
  });

  test('una acción que se dejó sin asignar sigue sin asignar', () => {
    expect(loadControls(store({ keyboard: { swap: null } })).keyboard.swap).toBeNull();
  });

  test('si dos acciones comparten tecla, se la queda la primera y la otra se queda sin nada', () => {
    const c = loadControls(store({ keyboard: { a: 'KeyP', b: 'KeyP' }, gamepad: { up: 0 } }));
    expect(c.keyboard).toMatchObject({ a: 'KeyP', b: null });
    expect(c.gamepad).toMatchObject({ b: 0, up: null }); // b (fábrica: 0) va antes que up en la tabla
  });

  test('lo guardado se lee igual', () => {
    const saved: Record<string, string> = {};
    const mine: Controls = assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyP').controls;
    saveControls({ setItem: (k, v) => void (saved[k] = v) }, mine);
    expect(loadControls({ getItem: (k) => saved[k] ?? null })).toEqual(mine);
  });

  test('si no se puede guardar, lo dice en la consola y sigue', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    saveControls({ setItem: () => { throw new Error('lleno'); } }, DEFAULT_CONTROLS);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

test('dsBits: código → bit libretro, solo de los botones de la DS y sin los que no tienen nada', () => {
  const bits = dsBits(assign(DEFAULT_CONTROLS, 'keyboard', 'y', null).controls.keyboard);
  expect(bits.get('KeyX')).toBe(JOYPAD.A);
  expect(bits.get('ArrowUp')).toBe(JOYPAD.UP);
  expect(bits.has('Period')).toBe(false); // atajo, no botón
  expect(bits.has('KeyA')).toBe(false); // Y sin asignar
  expect(dsBits(DEFAULT_CONTROLS.gamepad).get(1)).toBe(JOYPAD.A);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/controls.test.ts`
Expected: FAIL, no se encuentra `../../src/renderer/controls`.

- [ ] **Step 3: Write minimal implementation**

`apps/desktop/src/renderer/controls.ts`:

```ts
// Qué tecla y qué botón del mando hacen cada cosa: los botones de la DS y los atajos de la app. Se recuerda entre
// sesiones, para todos los juegos.

/** Botones libretro (bit de `InputState.buttons`). */
export const JOYPAD = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, X: 9, L: 10, R: 11 } as const;

export const DS_BUTTONS = ['a', 'b', 'x', 'y', 'l', 'r', 'start', 'select', 'up', 'down', 'left', 'right'] as const;
export const APP_SHORTCUTS = ['slower', 'faster', 'swap'] as const;
export type DsButton = (typeof DS_BUTTONS)[number];
export type AppShortcut = (typeof APP_SHORTCUTS)[number];
export type Action = DsButton | AppShortcut;
/** En el orden de la ventana Controles. Si al leer dos acciones comparten tecla, se la queda la primera. */
export const ACTIONS: readonly Action[] = [...DS_BUTTONS, ...APP_SHORTCUTS];

export const BUTTON_BIT: Record<DsButton, number> = {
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

/** Los de fábrica. En el mando, por posición, como en una DS: el A es el botón de la derecha. Documentados en el README. */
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
  },
  gamepad: { a: 1, b: 0, x: 3, y: 2, l: 4, r: 5, start: 9, select: 8, up: 12, down: 13, left: 14, right: 15, slower: 6, faster: 7, swap: 11 },
};

/** Teclas que no se pueden asignar: Esc sale de la pantalla completa y cancela; F1–F4 son los estados de guardado. */
export const RESERVED_KEYS: readonly string[] = ['Escape', 'F1', 'F2', 'F3', 'F4'];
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

/** Tecla o botón → bit libretro, solo de los botones de la DS que tienen algo asignado. */
export function dsBits<C extends string | number>(map: Record<Action, C | null>): Map<C, number> {
  return new Map(DS_BUTTONS.flatMap((b) => (map[b] === null ? [] : [[map[b] as C, BUTTON_BIT[b]] as [C, number]])));
}
```

En `apps/desktop/src/renderer/input.ts`, sustituye la declaración de `JOYPAD` (la constante con su comentario) por una reexportación, y cambia `DEFAULT_KEYS` para que salga de las asignaciones de fábrica (la Task 3 lo quita del todo):

```ts
import { JOYPAD } from './controls';

/** Botones libretro (bit de `InputState.buttons`). */
export { JOYPAD };
```

(`DEFAULT_KEYS` sigue usando `JOYPAD.*` igual que antes: no cambia nada más.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/controls.test.ts test/renderer/input.test.ts`
Expected: PASS (los de `input.test.ts` siguen igual).

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/renderer/controls.ts apps/desktop/src/renderer/input.ts apps/desktop/test/renderer/controls.test.ts
git commit -m "feat(desktop): asignaciones de teclado y mando, con las de fábrica y guardadas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Lector de mandos (`gamepad.ts`)

**Files:**
- Create: `apps/desktop/src/renderer/gamepad.ts`
- Test: `apps/desktop/test/renderer/gamepad.test.ts`

**Interfaces:**
- Consumes: `Controls`, `DEFAULT_CONTROLS`, `DS_BUTTONS`, `APP_SHORTCUTS`, `BUTTON_BIT`, `AppShortcut`, `JOYPAD` (Task 1).
- Produces:
  - `interface PadLike { id: string; buttons: readonly { pressed: boolean; value: number }[]; axes: readonly number[] }`.
  - `type GetGamepads = () => readonly (PadLike | null)[]`.
  - `DEAD_ZONE = 0.5`.
  - `interface PadReading { buttons: number; shortcuts: AppShortcut[]; pressed: number[]; name: string | null }`.
  - `class GamepadReader { constructor(getGamepads: GetGamepads, controls: Controls); setControls(c: Controls): void; poll(): PadReading }`.

- [ ] **Step 1: Write the failing test**

`apps/desktop/test/renderer/gamepad.test.ts`:

```ts
import { beforeEach, expect, test } from 'vitest';
import { assign, DEFAULT_CONTROLS, JOYPAD } from '../../src/renderer/controls';
import { GamepadReader, type PadLike } from '../../src/renderer/gamepad';

/** Un mando de mentira con 17 botones y 4 ejes, todo suelto. */
function pad(id = 'Xbox Controller (STANDARD GAMEPAD)') {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  const p: PadLike & { press(i: number, on?: boolean): void; axes: number[] } = {
    id,
    buttons,
    axes,
    press(i, on = true) {
      buttons[i] = { pressed: on, value: on ? 1 : 0 };
    },
  };
  return p;
}

let pads: (PadLike | null)[];
let reader: GamepadReader;
beforeEach(() => {
  pads = [];
  reader = new GamepadReader(() => pads, DEFAULT_CONTROLS);
});
const bit = (b: number) => 1 << b;

test('sin mandos no hay nada pulsado ni nombre', () => {
  expect(reader.poll()).toEqual({ buttons: 0, shortcuts: [], pressed: [], name: null });
});

test('los huecos vacíos de getGamepads no cuentan', () => {
  const p = pad();
  pads = [null, p];
  p.press(1);
  expect(reader.poll()).toMatchObject({ buttons: bit(JOYPAD.A), name: p.id });
});

test('botón derecho (1) es A, el de abajo (0) es B y la cruceta es la cruceta', () => {
  const p = pad();
  pads = [p];
  p.press(1);
  p.press(0);
  p.press(12);
  expect(reader.poll().buttons).toBe(bit(JOYPAD.A) | bit(JOYPAD.B) | bit(JOYPAD.UP));
});

test('un gatillo cuenta si se aprieta más de la mitad, aunque no diga pressed', () => {
  const p = pad();
  pads = [p];
  const custom = assign(DEFAULT_CONTROLS, 'gamepad', 'l', 6).controls;
  reader.setControls(custom);
  p.buttons[6] = { pressed: false, value: 0.4 };
  expect(reader.poll().buttons).toBe(0);
  p.buttons[6] = { pressed: false, value: 0.6 };
  expect(reader.poll().buttons).toBe(bit(JOYPAD.L));
});

test('el stick izquierdo hace de cruceta fuera de la zona muerta', () => {
  const p = pad();
  pads = [p];
  p.axes[0] = 0.4;
  p.axes[1] = -0.4;
  expect(reader.poll().buttons).toBe(0);
  p.axes[0] = 0.6;
  p.axes[1] = -0.9;
  expect(reader.poll().buttons).toBe(bit(JOYPAD.RIGHT) | bit(JOYPAD.UP));
  p.axes[0] = -0.7;
  p.axes[1] = 0.7;
  expect(reader.poll().buttons).toBe(bit(JOYPAD.LEFT) | bit(JOYPAD.DOWN));
});

test('dos mandos a la vez se suman; el nombre es el del primero', () => {
  const one = pad('uno');
  const two = pad('dos');
  pads = [one, two];
  one.press(1);
  two.press(0);
  expect(reader.poll()).toMatchObject({ buttons: bit(JOYPAD.A) | bit(JOYPAD.B), name: 'uno' });
});

test('un atajo cuenta al pulsarlo, no mientras se mantiene; y vuelve a contar tras soltarlo', () => {
  const p = pad();
  pads = [p];
  p.press(7);
  expect(reader.poll().shortcuts).toEqual(['faster']);
  expect(reader.poll().shortcuts).toEqual([]);
  p.press(7, false);
  reader.poll();
  p.press(7);
  expect(reader.poll().shortcuts).toEqual(['faster']);
});

test('pressed: los botones que se acaban de pulsar, sean de lo que sean (para capturar)', () => {
  const p = pad();
  pads = [p];
  p.press(16);
  p.press(2);
  expect(reader.poll().pressed.sort()).toEqual([16, 2].sort());
  expect(reader.poll().pressed).toEqual([]);
});

test('al desconectarse con un botón pulsado, se suelta', () => {
  const p = pad();
  pads = [p];
  p.press(1);
  reader.poll();
  pads = [];
  expect(reader.poll().buttons).toBe(0);
});

test('setControls cambia las asignaciones en caliente', () => {
  const p = pad();
  pads = [p];
  p.press(0);
  reader.setControls(assign(DEFAULT_CONTROLS, 'gamepad', 'a', 0).controls);
  expect(reader.poll().buttons).toBe(bit(JOYPAD.A)); // B se ha quedado sin botón
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/gamepad.test.ts`
Expected: FAIL, no se encuentra `../../src/renderer/gamepad`.

- [ ] **Step 3: Write minimal implementation**

`apps/desktop/src/renderer/gamepad.ts`:

```ts
// El mando, con la API Gamepad del navegador. Chromium da los mandos habituales (Xbox, PlayStation, Switch Pro…) en la
// distribución estándar, así que una sola asignación por índice de botón sirve para todos.
import { APP_SHORTCUTS, BUTTON_BIT, DS_BUTTONS, type AppShortcut, type Controls } from './controls';

/** Lo que se usa de cada `Gamepad`: así los tests pueden dar mandos de mentira. */
export interface PadLike {
  id: string;
  buttons: readonly { pressed: boolean; value: number }[];
  axes: readonly number[];
}
export type GetGamepads = () => readonly (PadLike | null)[];

/** Cuánto hay que inclinar el stick (de 0 a 1) para que haga de cruceta. */
export const DEAD_ZONE = 0.5;
/** Cuánto hay que apretar un gatillo analógico para que cuente. */
const TRIGGER = 0.5;

export interface PadReading {
  /** Máscara libretro de los botones de la DS pulsados, sumando todos los mandos. */
  buttons: number;
  /** Atajos cuyo botón se acaba de pulsar en esta lectura. */
  shortcuts: AppShortcut[];
  /** Botones (por índice) que se acaban de pulsar en esta lectura, en cualquier mando: para capturar. */
  pressed: number[];
  /** El nombre del primer mando conectado, o null. */
  name: string | null;
}

export class GamepadReader {
  private held = new Set<number>();

  constructor(
    private readonly getGamepads: GetGamepads,
    private controls: Controls,
  ) {}

  setControls(controls: Controls): void {
    this.controls = controls;
  }

  poll(): PadReading {
    const pads = Array.from(this.getGamepads()).filter((p): p is PadLike => !!p);
    const now = new Set<number>();
    let buttons = 0;
    for (const pad of pads) {
      pad.buttons.forEach((b, i) => {
        if (b.pressed || b.value > TRIGGER) now.add(i);
      });
      const [x = 0, y = 0] = pad.axes;
      if (x <= -DEAD_ZONE) buttons |= 1 << BUTTON_BIT.left;
      if (x >= DEAD_ZONE) buttons |= 1 << BUTTON_BIT.right;
      if (y <= -DEAD_ZONE) buttons |= 1 << BUTTON_BIT.up;
      if (y >= DEAD_ZONE) buttons |= 1 << BUTTON_BIT.down;
    }
    const pressed = [...now].filter((i) => !this.held.has(i));
    this.held = now;
    const map = this.controls.gamepad;
    for (const b of DS_BUTTONS) {
      const i = map[b];
      if (i !== null && now.has(i)) buttons |= 1 << BUTTON_BIT[b];
    }
    const shortcuts = APP_SHORTCUTS.filter((s) => map[s] !== null && pressed.includes(map[s]!));
    return { buttons, shortcuts, pressed, name: pads[0]?.id ?? null };
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/gamepad.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/renderer/gamepad.ts apps/desktop/test/renderer/gamepad.test.ts
git commit -m "feat(desktop): lector de mandos con la API Gamepad, con el stick como cruceta

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `Input` une teclado y mando, con teclas asignables

**Files:**
- Modify: `apps/desktop/src/renderer/input.ts`
- Test: `apps/desktop/test/renderer/input.test.ts`

**Interfaces:**
- Consumes: `Controls`, `DEFAULT_CONTROLS`, `dsBits`, `JOYPAD` (Task 1).
- Produces (en `Input`):
  - `constructor(target: EventTarget, onChange: (s: InputState) => void, keyboard: Controls['keyboard'] = DEFAULT_CONTROLS.keyboard)`.
  - `setKeys(keyboard: Controls['keyboard']): void`: cambia las teclas y suelta las pulsadas.
  - `setPad(buttons: number): void`: la máscara del mando.
  - `setSuspended(on: boolean): void`: con `true`, el juego recibe 0 y el teclado no cuenta.
  - Se elimina `DEFAULT_KEYS`. `JOYPAD` sigue exportado (reexportado de `controls.ts`).

- [ ] **Step 1: Write the failing tests**

Añade al final de `apps/desktop/test/renderer/input.test.ts` (y añade `assign, DEFAULT_CONTROLS` al import: `import { assign, DEFAULT_CONTROLS } from '../../src/renderer/controls';`):

```ts
describe('teclas asignables y mando', () => {
  test('las teclas salen de las asignaciones, también al cambiarlas en caliente', () => {
    input.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyP').controls.keyboard);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(pressed(JOYPAD.A)).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }));
    expect(pressed(JOYPAD.A)).toBe(1);
  });

  test('al cambiar las teclas se sueltan las que estaban pulsadas', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    input.setKeys(DEFAULT_CONTROLS.keyboard);
    expect(pressed(JOYPAD.A)).toBe(0);
  });

  test('el mando y el teclado se suman', () => {
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    expect(input.state.buttons).toBe((1 << JOYPAD.A) | (1 << JOYPAD.B));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' }));
    expect(input.state.buttons).toBe(1 << JOYPAD.B);
  });

  test('el mando solo avisa cuando cambia el resultado', () => {
    input.setPad(1 << JOYPAD.B);
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' })); // B, que ya estaba
    expect(changes.map((s) => s.buttons)).toEqual([1 << JOYPAD.B]);
  });

  test('perder el foco suelta el teclado, no el mando', () => {
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    window.dispatchEvent(new Event('blur'));
    expect(input.state.buttons).toBe(1 << JOYPAD.B);
  });

  test('suspendido (ventana Controles abierta), el juego no recibe nada; al volver, solo lo que siga pulsado en el mando', () => {
    input.setPad(1 << JOYPAD.B);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    input.setSuspended(true);
    expect(input.state.buttons).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' }));
    input.setPad(1 << JOYPAD.Y);
    expect(input.state.buttons).toBe(0);
    input.setSuspended(false);
    expect(input.state.buttons).toBe(1 << JOYPAD.Y);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/input.test.ts`
Expected: FAIL con `input.setKeys is not a function` (y `setPad`, `setSuspended`).

- [ ] **Step 3: Write minimal implementation**

En `apps/desktop/src/renderer/input.ts`:

1. Cambia la cabecera: quita `DEFAULT_KEYS` y la reexportación de la Task 1 por:

```ts
import type { Disposable, InputState, ScreenArea } from '@ss-link/core';
import { DEFAULT_CONTROLS, dsBits, JOYPAD, type Controls } from './controls';

/** Botones libretro (bit de `InputState.buttons`). */
export { JOYPAD };
```

2. Cambia el comentario de la clase, sus campos y el constructor:

```ts
/** Traduce el teclado, el mando y el ratón (sobre el lienzo táctil) a un `InputState`, y avisa de cada cambio. */
export class Input {
  private buttons = 0;
  private keyButtons = 0;
  private padButtons = 0;
  private suspended = false;
  private keys: Map<string, number>;
  private pointer = { x: 0, y: 0, pressed: false };
  private readonly listening = new AbortController();

  constructor(
    private readonly target: EventTarget,
    private readonly onChange: (s: InputState) => void,
    keyboard: Controls['keyboard'] = DEFAULT_CONTROLS.keyboard,
  ) {
    this.keys = dsBits(keyboard);
    const { signal } = this.listening;
    target.addEventListener('keydown', (e) => this.key(e as KeyboardEvent, true), { signal });
    target.addEventListener('keyup', (e) => this.key(e as KeyboardEvent, false), { signal });
    target.addEventListener('blur', () => this.setKeyButtons(0), { signal });
  }
```

3. Añade, después de `get state()`:

```ts
  /** Otras teclas (ventana Controles). Las que estaban pulsadas se sueltan: con otra asignación, ya no significan lo mismo. */
  setKeys(keyboard: Controls['keyboard']): void {
    this.keys = dsBits(keyboard);
    this.setKeyButtons(0);
  }

  /** Lo que tiene pulsado el mando, como máscara libretro. */
  setPad(buttons: number): void {
    this.padButtons = buttons;
    this.update();
  }

  /** Mientras la ventana Controles está abierta, el juego no recibe nada, y el teclado que se pulse entonces no cuenta. */
  setSuspended(on: boolean): void {
    this.suspended = on;
    if (on) this.keyButtons = 0;
    this.update();
  }
```

4. Sustituye `setButtons` y `key` por:

```ts
  private setKeyButtons(b: number): void {
    this.keyButtons = b;
    this.update();
  }

  /** El juego recibe la suma de teclado y mando; solo se avisa si cambia. */
  private update(): void {
    const b = this.suspended ? 0 : this.keyButtons | this.padButtons;
    if (b === this.buttons) return;
    this.buttons = b;
    this.changed();
  }

  private key(e: KeyboardEvent, down: boolean): void {
    const b = this.keys.get(e.code);
    if (b === undefined || this.suspended) return;
    if (down && isTyping(e)) return;
    e.preventDefault?.();
    this.setKeyButtons(down ? this.keyButtons | (1 << b) : this.keyButtons & ~(1 << b));
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/input.test.ts test/renderer/player.test.tsx`
Expected: PASS (los tests antiguos de teclado y táctil siguen pasando).

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/renderer/input.ts apps/desktop/test/renderer/input.test.ts
git commit -m "feat(desktop): el juego recibe teclado y mando juntos, con teclas asignables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Atajos con teclas asignables

**Files:**
- Modify: `apps/desktop/src/renderer/shortcuts.ts`
- Test: `apps/desktop/test/renderer/shortcuts.test.ts`

**Interfaces:**
- Consumes: `APP_SHORTCUTS`, `AppShortcut`, `Controls`, `DEFAULT_CONTROLS` (Task 1).
- Produces:
  - `type Shortcut = AppShortcut | { t: 'state'; action: 'save' | 'load'; slot: number }` (mismo tipo que hoy).
  - `interface ShortcutListener extends Disposable { setKeys(keyboard: Controls['keyboard']): void }`.
  - `listenShortcuts(target, run, keyboard = DEFAULT_CONTROLS.keyboard): ShortcutListener`.

- [ ] **Step 1: Write the failing tests**

Añade a `apps/desktop/test/renderer/shortcuts.test.ts` (import: `import { assign, DEFAULT_CONTROLS } from '../../src/renderer/controls';`, y cambia el tipo de `sub` a `ReturnType<typeof listenShortcuts>`):

```ts
test('las teclas de los atajos salen de las asignaciones, también al cambiarlas', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'faster', 'KeyF').controls.keyboard);
  press('Period');
  press('KeyF');
  expect(got).toEqual(['faster']);
});

test('un atajo sin tecla no se dispara con ninguna', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'swap', null).controls.keyboard);
  press('KeyE');
  expect(got).toEqual([]);
});

test('la guarda de las F sigue a la tecla que tenga Select', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'select', 'KeyP').controls.keyboard);
  press('KeyP');
  press('F1'); // con Select (P) pulsado, nada
  press('ShiftRight', { shiftKey: true }); // ya no es Select
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyP', bubbles: true }));
  press('F2', { shiftKey: true });
  expect(got).toEqual([{ t: 'state', action: 'save', slot: 2 }]);
});

test('con Select en una tecla que no es Mayús, pulsar otra sin Mayús no la da por soltada', () => {
  sub.setKeys(assign(DEFAULT_CONTROLS, 'keyboard', 'select', 'KeyP').controls.keyboard);
  press('KeyP');
  press('ArrowUp');
  press('F1');
  expect(got).toEqual([]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/shortcuts.test.ts`
Expected: FAIL con `sub.setKeys is not a function`.

- [ ] **Step 3: Write minimal implementation**

Sustituye `apps/desktop/src/renderer/shortcuts.ts` entero por:

```ts
// Atajos de la app: no son botones de la consola (esos están en input.ts). Las teclas de frenar, acelerar e intercambiar
// salen de las asignaciones (controls.ts); las de los estados de guardado son fijas.
import type { Disposable } from '@ss-link/core';
import { APP_SHORTCUTS, DEFAULT_CONTROLS, type AppShortcut, type Controls } from './controls';
import { isTyping } from './input';

export type Shortcut = AppShortcut | { t: 'state'; action: 'save' | 'load'; slot: number };

export interface ShortcutListener extends Disposable {
  /** Otras teclas (ventana Controles). */
  setKeys(keyboard: Controls['keyboard']): void;
}

/** Estados de guardado (ADR 0025): cada tecla carga su hueco, y con la Mayús izquierda guarda en él. */
const STATE_KEYS: Record<string, number> = { F1: 1, F2: 2, F3: 3, F4: 4 };

export function listenShortcuts(target: EventTarget, run: (s: Shortcut) => void, keyboard: Controls['keyboard'] = DEFAULT_CONTROLS.keyboard): ShortcutListener {
  let keys = keyboard;
  /**
   * La tecla de Select ya le ha llegado al juego cuando se pulsa la F: el estado se guardaría con lo que Select haya
   * abierto. Con ella pulsada, las F no hacen nada.
   */
  let selectHeld = false;
  const watchSelect = (e: KeyboardEvent, down: boolean) => {
    if (keys.select !== null && e.code === keys.select) selectHeld = down;
    // Con las dos Mayúsculas, Windows puede no avisar de que se ha soltado una: sin Mayús, Select (si es una) no está.
    else if (keys.select?.startsWith('Shift') && !e.shiftKey) selectHeld = false;
  };
  const shortcutOf = (e: KeyboardEvent): Shortcut | null => {
    const slot = STATE_KEYS[e.code];
    if (!slot) return APP_SHORTCUTS.find((s) => keys[s] === e.code) ?? null;
    return selectHeld ? null : { t: 'state', action: e.shiftKey ? 'save' : 'load', slot };
  };
  const onKey = (event: Event) => {
    const e = event as KeyboardEvent;
    watchSelect(e, true);
    const shortcut = shortcutOf(e);
    if (!shortcut || e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e)) return;
    e.preventDefault();
    run(shortcut);
  };
  const onKeyUp = (e: Event) => watchSelect(e as KeyboardEvent, false);
  const onBlur = () => {
    selectHeld = false; // si se suelta con la ventana sin foco, no llega ningún aviso
  };
  target.addEventListener('keydown', onKey);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);
  return {
    setKeys(keyboard) {
      keys = keyboard;
      selectHeld = false;
    },
    dispose: () => {
      target.removeEventListener('keydown', onKey);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/shortcuts.test.ts test/renderer/player.test.tsx`
Expected: PASS (también los tests antiguos de la Mayús derecha y Windows).

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/renderer/shortcuts.ts apps/desktop/test/renderer/shortcuts.test.ts
git commit -m "feat(desktop): las teclas de los atajos salen de las asignaciones

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Ventana Controles y su botón en la barra

**Files:**
- Create: `apps/desktop/src/renderer/control-names.ts`, `apps/desktop/src/renderer/Controls.tsx`
- Modify: `apps/desktop/src/renderer/Toolbar.tsx`, `apps/desktop/src/renderer/icons.tsx`, `apps/desktop/src/renderer/style.css`
- Test: `apps/desktop/test/renderer/controls-window.test.tsx`, `apps/desktop/test/renderer/toolbar.test.tsx`

**Interfaces:**
- Consumes: `ACTIONS`, `APP_SHORTCUTS`, `DS_BUTTONS`, `assign`, `DEFAULT_CONTROLS`, `RESERVED_KEYS`, tipos `Action`, `Controls`, `Device` (Task 1); `Disposable` de `@ss-link/core`.
- Produces:
  - `control-names.ts`: `ACTION_NAMES: Record<Action, string>`, `keyLabel(code: string | null): string`, `buttonLabel(index: number | null): string`.
  - `Controls.tsx`: `interface ControlsWindowProps { controls: Controls; onChange(c: Controls): void; padName: string | null; onPadPress(listener: (button: number) => void): Disposable; onClose(): void }` y `function ControlsWindow(p: ControlsWindowProps)`.
  - `ToolbarProps.onControls(): void`; botón con `aria-label="Controles"`.
  - `icons.tsx`: `ControlsIcon`.

- [ ] **Step 1: Write the failing tests**

`apps/desktop/test/renderer/controls-window.test.tsx`:

```tsx
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buttonLabel, keyLabel } from '../../src/renderer/control-names';
import { ControlsWindow } from '../../src/renderer/Controls';
import { DEFAULT_CONTROLS, type Controls } from '../../src/renderer/controls';

afterEach(cleanup);

/** La ventana con estado de verdad, y un mando de mentira al que se le pueden pulsar botones. */
function show({ padName = null as string | null } = {}) {
  const listeners = new Set<(b: number) => void>();
  const onClose = vi.fn();
  let latest: Controls = DEFAULT_CONTROLS;
  function Host() {
    const [controls, setControls] = useState(DEFAULT_CONTROLS);
    latest = controls;
    return (
      <ControlsWindow
        controls={controls}
        onChange={setControls}
        padName={padName}
        onPadPress={(cb) => {
          listeners.add(cb);
          return { dispose: () => listeners.delete(cb) };
        }}
        onClose={onClose}
      />
    );
  }
  render(<Host />);
  return {
    onClose,
    controls: () => latest,
    padPress: (b: number) => act(() => listeners.forEach((cb) => cb(b))),
    listening: () => listeners.size,
  };
}
const cell = (name: string) => screen.getByRole('button', { name });
const key = (code: string, type = 'keydown') => act(() => void window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Escape' ? 'Escape' : code, bubbles: true, cancelable: true })));

describe('nombres', () => {
  test('teclas legibles; si no se conoce, el código', () => {
    expect([keyLabel('ArrowUp'), keyLabel('KeyX'), keyLabel('Digit5'), keyLabel('ShiftRight'), keyLabel('Comma'), keyLabel('IntlRo'), keyLabel(null)]).toEqual([
      'Flecha arriba',
      'X',
      '5',
      'Mayús dcha.',
      ',',
      'IntlRo',
      '—',
    ]);
  });

  test('botones del mando por su posición, con las letras de Xbox y PlayStation', () => {
    expect([buttonLabel(0), buttonLabel(1), buttonLabel(7), buttonLabel(12), buttonLabel(20), buttonLabel(null)]).toEqual([
      'Abajo (A / ✕)',
      'Derecha (B / ○)',
      'RT',
      'Cruceta ↑',
      'Botón 20',
      '—',
    ]);
  });
});

describe('ventana Controles', () => {
  test('enseña cada acción con su tecla y su botón, los atajos aparte, y el mando conectado', () => {
    show({ padName: 'Xbox Controller' });
    expect(screen.getByRole('dialog', { name: 'Controles' })).toBeTruthy();
    expect(cell('A, teclado: X')).toBeTruthy();
    expect(cell('A, mando: Derecha (B / ○)')).toBeTruthy();
    expect(cell('Acelerar, teclado: .')).toBeTruthy();
    expect(screen.getByText('Atajos')).toBeTruthy();
    expect(screen.getByText('Mando: Xbox Controller')).toBeTruthy();
  });

  test('sin mando, explica cómo hacer que aparezca', () => {
    show();
    expect(screen.getByText('No hay ningún mando: conéctalo y pulsa un botón')).toBeTruthy();
  });

  test('pulsar una casilla de teclado y luego una tecla la asigna', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
    key('KeyP');
    expect(w.controls().keyboard.a).toBe('KeyP');
    expect(cell('A, teclado: P')).toBeTruthy();
  });

  test('pulsar una casilla de mando y luego un botón lo asigna; el teclado no cuenta ahí', () => {
    const w = show();
    fireEvent.click(cell('A, mando: Derecha (B / ○)'));
    key('KeyP');
    expect(w.controls().keyboard.a).toBe('KeyX');
    w.padPress(16);
    expect(w.controls().gamepad.a).toBe(16);
  });

  test('en una casilla de teclado, el mando no cuenta', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    w.padPress(3);
    expect(w.controls().gamepad.a).toBe(1);
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
  });

  test('Esc cancela la captura; sin captura, cierra la ventana', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    key('Escape');
    expect(w.controls()).toEqual(DEFAULT_CONTROLS);
    expect(w.onClose).not.toHaveBeenCalled();
    key('Escape');
    expect(w.onClose).toHaveBeenCalledTimes(1);
  });

  test('F1–F4 no se asignan: se sigue esperando otra tecla', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    key('F1');
    expect(screen.getByText('Pulsa una tecla…')).toBeTruthy();
    key('KeyP');
    expect(w.controls().keyboard.a).toBe('KeyP');
  });

  test('la × deja la casilla sin asignar', () => {
    const w = show();
    fireEvent.click(cell('Quitar Intercambiar pantallas del mando'));
    expect(w.controls().gamepad.swap).toBeNull();
    expect(cell('Intercambiar pantallas, mando: —')).toBeTruthy();
  });

  test('si la tecla era de otra acción, esa se queda en — y su fila se resalta', () => {
    vi.useFakeTimers();
    try {
      show();
      fireEvent.click(cell('B, teclado: Z'));
      key('Enter');
      expect(cell('Start, teclado: —').closest('tr')!.className).toContain('flash');
      act(() => vi.advanceTimersByTime(2000));
      expect(cell('Start, teclado: —').closest('tr')!.className).not.toContain('flash');
    } finally {
      vi.useRealTimers();
    }
  });

  test('restaurar vuelve a los de fábrica', () => {
    const w = show();
    fireEvent.click(cell('A, teclado: X'));
    key('KeyP');
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar valores de fábrica' }));
    expect(w.controls()).toEqual(DEFAULT_CONTROLS);
  });

  test('Cerrar cierra, y al cerrarse deja de escuchar el mando', () => {
    const w = show();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(w.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    expect(w.listening()).toBe(0);
  });
});
```

Añade a `apps/desktop/test/renderer/toolbar.test.tsx`: en `show()`, `onControls: vi.fn(),` dentro de `all` (antes de `...props`), y este test:

```tsx
test('Toolbar: el botón Controles abre la ventana, también sin juego', () => {
  const { onControls } = show({ game: null });
  fireEvent.click(screen.getByRole('button', { name: 'Controles' }));
  expect(onControls).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/controls-window.test.tsx test/renderer/toolbar.test.tsx`
Expected: FAIL: no se encuentran `control-names` ni `Controls`, y no hay botón «Controles».

- [ ] **Step 3: Write the implementation**

`apps/desktop/src/renderer/control-names.ts`:

```ts
// Cómo se llaman, para el jugador, las acciones, las teclas y los botones del mando.
import type { Action } from './controls';

export const ACTION_NAMES: Record<Action, string> = {
  a: 'A',
  b: 'B',
  x: 'X',
  y: 'Y',
  l: 'L',
  r: 'R',
  start: 'Start',
  select: 'Select',
  up: 'Arriba',
  down: 'Abajo',
  left: 'Izquierda',
  right: 'Derecha',
  slower: 'Frenar',
  faster: 'Acelerar',
  swap: 'Intercambiar pantallas',
};

const KEYS: Record<string, string> = {
  ArrowUp: 'Flecha arriba',
  ArrowDown: 'Flecha abajo',
  ArrowLeft: 'Flecha izquierda',
  ArrowRight: 'Flecha derecha',
  Enter: 'Enter',
  NumpadEnter: 'Enter (num.)',
  Space: 'Espacio',
  Tab: 'Tab',
  Backspace: 'Retroceso',
  ShiftLeft: 'Mayús izda.',
  ShiftRight: 'Mayús dcha.',
  ControlLeft: 'Ctrl izda.',
  ControlRight: 'Ctrl dcha.',
  AltLeft: 'Alt',
  AltRight: 'Alt Gr',
  Comma: ',',
  Period: '.',
  Minus: '-',
  Slash: '/',
};

/** El nombre de una tecla (`KeyboardEvent.code`); si no se conoce, el propio código. */
export function keyLabel(code: string | null): string {
  if (code === null) return '—';
  if (KEYS[code]) return KEYS[code];
  const m = /^(?:Key|Digit)(.)$/.exec(code);
  if (m) return m[1];
  if (code.startsWith('Numpad')) return `${code.slice(6)} (num.)`;
  return code;
}

/** Los botones de la distribución estándar, por posición, con las letras de Xbox y PlayStation. */
const BUTTONS = [
  'Abajo (A / ✕)',
  'Derecha (B / ○)',
  'Izquierda (X / □)',
  'Arriba (Y / △)',
  'LB',
  'RB',
  'LT',
  'RT',
  'Back',
  'Start',
  'L3',
  'R3',
  'Cruceta ↑',
  'Cruceta ↓',
  'Cruceta ←',
  'Cruceta →',
  'Guía',
];

export function buttonLabel(index: number | null): string {
  if (index === null) return '—';
  return BUTTONS[index] ?? `Botón ${index}`;
}
```

`apps/desktop/src/renderer/Controls.tsx`:

```tsx
// La ventana Controles: qué tecla y qué botón del mando hacen cada cosa. Es de la app: se abre también sin juego.
import type { Disposable } from '@ss-link/core';
import { useEffect, useRef, useState } from 'react';
import { ACTION_NAMES, buttonLabel, keyLabel } from './control-names';
import { APP_SHORTCUTS, assign, DEFAULT_CONTROLS, DS_BUTTONS, RESERVED_KEYS, type Action, type Controls, type Device } from './controls';

export interface ControlsWindowProps {
  controls: Controls;
  onChange(controls: Controls): void;
  /** El nombre del mando conectado, o null. */
  padName: string | null;
  /** Avisa de cada botón del mando que se pulsa mientras la ventana está abierta. */
  onPadPress(listener: (button: number) => void): Disposable;
  onClose(): void;
}

type Capture = { device: Device; action: Action } | null;

/** Lo que dura resaltada la fila que se ha quedado sin tecla. */
const FLASH_MS = 1500;
const WHERE: Record<Device, string> = { keyboard: 'teclado', gamepad: 'mando' };

export function ControlsWindow(p: ControlsWindowProps) {
  const [capturing, setCapturing] = useState<Capture>(null);
  const [flash, setFlash] = useState<Action | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const latest = useRef(p);
  latest.current = p;
  // Los avisos del teclado y del mando llegan fuera de React: leen la captura de aquí, siempre al día.
  const waiting = useRef<Capture>(null);
  const capture = (c: Capture) => {
    waiting.current = c;
    setCapturing(c);
  };
  /** La tecla recién asignada: su keyup no debe pulsar el botón que tiene el foco (Espacio lo haría). */
  const swallowUp = useRef<string | null>(null);

  const set = (device: Device, action: Action, code: string | number | null) => {
    const { controls, lost } = assign(latest.current.controls, device, action, code);
    latest.current.onChange(controls);
    setFlash(lost);
    capture(null);
  };

  useEffect(() => dialog.current?.focus(), []);

  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = waiting.current;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (c) capture(null);
        else latest.current.onClose();
        return;
      }
      if (c?.device !== 'keyboard') return;
      e.preventDefault(); // la tecla es para asignar: ni mueve el foco ni pulsa botones
      if (e.repeat || RESERVED_KEYS.includes(e.code)) return;
      swallowUp.current = e.code;
      set('keyboard', c.action, e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== swallowUp.current) return;
      e.preventDefault();
      swallowUp.current = null;
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    const pad = latest.current.onPadPress((button) => {
      const c = waiting.current;
      if (c?.device === 'gamepad') set('gamepad', c.action, button);
    });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
      pad.dispose();
    };
  }, []);

  const cell = (device: Device, action: Action) => {
    const code = p.controls[device][action];
    const name = device === 'keyboard' ? keyLabel(code as string | null) : buttonLabel(code as number | null);
    const here = capturing?.device === device && capturing.action === action;
    return (
      <td>
        <span className="binding">
          <button type="button" aria-label={`${ACTION_NAMES[action]}, ${WHERE[device]}: ${here ? 'esperando' : name}`} aria-pressed={here} onClick={() => capture(here ? null : { device, action })}>
            {here ? (device === 'keyboard' ? 'Pulsa una tecla…' : 'Pulsa un botón…') : name}
          </button>
          {code !== null && !here && (
            <button type="button" className="clear" aria-label={`Quitar ${ACTION_NAMES[action]} del ${WHERE[device]}`} title="Dejar sin asignar" onClick={() => set(device, action, null)}>
              ×
            </button>
          )}
        </span>
      </td>
    );
  };
  const row = (action: Action) => (
    <tr key={action} className={flash === action ? 'flash' : undefined}>
      <th scope="row">{ACTION_NAMES[action]}</th>
      {cell('keyboard', action)}
      {cell('gamepad', action)}
    </tr>
  );

  return (
    <div className="modal-backdrop">
      <div className="modal controls" role="dialog" aria-modal="true" aria-labelledby="controls-title" tabIndex={-1} ref={dialog}>
        <h2 id="controls-title">Controles</h2>
        <p className="muted">{p.padName ? `Mando: ${p.padName}` : 'No hay ningún mando: conéctalo y pulsa un botón'}</p>
        <table>
          <thead>
            <tr>
              <th scope="col">Botón DS</th>
              <th scope="col">Teclado</th>
              <th scope="col">Mando</th>
            </tr>
          </thead>
          <tbody>{DS_BUTTONS.map(row)}</tbody>
          <tbody>
            <tr>
              <th colSpan={3} scope="colgroup">
                Atajos
              </th>
            </tr>
            {APP_SHORTCUTS.map(row)}
          </tbody>
        </table>
        <p className="muted">Esc cancela. Esc y F1–F4 (estados de guardado) no se pueden asignar.</p>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              p.onChange(DEFAULT_CONTROLS);
              capture(null);
              setFlash(null);
            }}
          >
            Restaurar valores de fábrica
          </button>
          <button type="button" onClick={p.onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
```

`apps/desktop/src/renderer/icons.tsx`: añade al final:

```tsx
export const ControlsIcon = icon(
  <>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
  </>,
);
```

`apps/desktop/src/renderer/Toolbar.tsx`:
- En `ToolbarProps`, después de `onState`:

```ts
  /** Abre la ventana Controles. */
  onControls(): void;
```

- Añade `ControlsIcon` al import de `./icons`.
- Justo después del botón «Pantalla completa», añade:

```tsx
      <button type="button" aria-label="Controles" title="Controles: teclado y mando" onClick={p.onControls}>
        <ControlsIcon />
      </button>
```

- Cambia la primera línea del archivo para que diga «… hora del juego (ADR 0026), controles y pantallas. …».

`apps/desktop/src/renderer/style.css`: añade al final:

```css
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  background: #0009;
}

.modal {
  display: grid;
  gap: 10px;
  width: min(520px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow: auto;
  padding: 16px;
  background: #1c1f26;
  border: 1px solid #3a4052;
  border-radius: 8px;
  box-shadow: 0 8px 24px #0008;
}

.modal:focus {
  outline: none;
}

.modal h2 {
  margin: 0;
  font-size: 16px;
}

.modal p {
  margin: 0;
  font-size: 12px;
}

.modal .actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.controls table {
  width: 100%;
  border-collapse: collapse;
}

.controls th,
.controls td {
  padding: 3px 6px;
  text-align: left;
  font-weight: normal;
}

.controls thead th,
.controls th[colspan] {
  padding-top: 8px;
  font-size: 12px;
  color: #9aa3b5;
}

.controls .binding {
  display: flex;
  gap: 4px;
}

.controls .binding button:first-child {
  flex: 1;
  text-align: left;
}

.controls button[aria-pressed='true'] {
  color: #f0b45a;
  border-color: #f0b45a;
}

.controls tr.flash > * {
  background: #f0b45a22;
}

.controls :focus-visible {
  outline: 2px solid #7c9cff;
  outline-offset: 1px;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/controls-window.test.tsx test/renderer/toolbar.test.tsx`
Expected: PASS

Run: `pnpm --filter @ss-link/desktop typecheck`
Expected: FAIL solo en `App.tsx` por la prop `onControls` que falta (se arregla en la Task 6). Si falla algo más, arréglalo ahora.

- [ ] **Step 5: No hay commit aquí.** La puerta compila todo el paquete, y `App.tsx` no compila hasta la Task 6. Esta tarea va en el mismo commit que la Task 6.

---

### Task 6: Unirlo todo en la app, y documentación

**Files:**
- Modify: `apps/desktop/src/renderer/App.tsx`, `README.md`, `apps/desktop/CLAUDE.md`
- Test: `apps/desktop/test/renderer/player.test.tsx`

**Interfaces:**
- Consumes: todo lo anterior: `loadControls`, `saveControls`, `GamepadReader`, `Input.setKeys/setPad/setSuspended`, `ShortcutListener.setKeys`, `ControlsWindow`, `ToolbarProps.onControls`.

- [ ] **Step 1: Write the failing tests**

Añade a `apps/desktop/test/renderer/player.test.tsx`:

```tsx
describe('controles', () => {
  const pressKey = (code: string, type = 'keydown') => act(() => void window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })));
  const openControls = () => fireEvent.click(screen.getByRole('button', { name: 'Controles' }));

  test('con la ventana Controles abierta, el juego no recibe teclas ni atajos; al cerrarla, sí', async () => {
    const e = await playing();
    openControls();
    pressKey('KeyX');
    pressKey('Period');
    expect(e.sent('input')).toEqual([]);
    expect(e.sent('playback')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    pressKey('KeyX', 'keyup');
    pressKey('KeyX');
    expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 1 << 8 } }); // A
  });

  test('una tecla cambiada en Controles se usa en el juego y se recuerda', async () => {
    const e = await playing();
    openControls();
    fireEvent.click(screen.getByRole('button', { name: 'A, teclado: X' }));
    pressKey('KeyP');
    pressKey('KeyP', 'keyup');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    pressKey('KeyP');
    expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 1 << 8 } });
    expect(JSON.parse(window.localStorage.getItem('sslink.controls')!).keyboard.a).toBe('KeyP');
  });

  test('el mando llega al juego, y sus atajos a la app', async () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ id: 'Mando', buttons, axes: [0, 0, 0, 0] }] });
    try {
      const { refresh } = fakeScreen();
      const e = await playing();
      buttons[1] = { pressed: true, value: 1 }; // derecha: A
      buttons[7] = { pressed: true, value: 1 }; // RT: acelerar
      act(() => refresh());
      expect(e.sent('input').at(-1)).toMatchObject({ state: { buttons: 1 << 8 } });
      expect(e.sent('playback').at(-1)).toMatchObject({ speed: 1.5 });
    } finally {
      delete (navigator as { getGamepads?: unknown }).getGamepads;
    }
  });
});
```

(Si el `delete` no quita la propiedad porque está en el prototipo, usa `Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: undefined })`.)

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ss-link/desktop test -- test/renderer/player.test.tsx`
Expected: FAIL: no existe el botón «Controles» en la app.

- [ ] **Step 3: Write the implementation**

En `apps/desktop/src/renderer/App.tsx`:

1. Imports nuevos:

```tsx
import { ControlsWindow } from './Controls';
import { loadControls, saveControls } from './controls';
import { GamepadReader } from './gamepad';
```

y cambia el de shortcuts a `import { listenShortcuts, type ShortcutListener } from './shortcuts';`.

2. Después de `const [room, setRoom] = …`, añade el estado:

```tsx
  // Teclado y mando: qué hace cada tecla y cada botón (se recuerda), y la ventana para cambiarlo.
  const [controls, setControls] = useState(() => loadControls(window.localStorage));
  const [controlsOpen, setControlsOpen] = useState(false);
  const [padName, setPadName] = useState<string | null>(null);
  /** Para quien lee fuera de React (el bucle del mando, los atajos): siempre al día. */
  const live = useRef({ controls, controlsOpen });
  live.current = { controls, controlsOpen };
  const inputNow = useRef<Input | null>(null);
  const padPress = useRef(new Set<(button: number) => void>());
  const shortcutKeys = useRef<ShortcutListener | null>(null);
```

3. En el efecto que conecta con el motor, la variable local `controls` (el `Input`) taparía el estado `controls`: renómbrala a `inputs` en todo el efecto. Crea `Input` con las teclas actuales y guárdalo también en la referencia:

```tsx
    const inputs = new Input(window, (state) => client.send({ t: 'input', state }), live.current.controls.keyboard);
    inputs.setSuspended(live.current.controlsOpen);
    inputNow.current = inputs;
    setInput(inputs);
```

y en su limpieza cambia `controls.dispose();` por `inputNow.current = null;` seguido de `inputs.dispose();`.

4. Después del efecto del táctil, añade:

```tsx
  // Los controles: se recuerdan y llegan al teclado del juego y a los atajos. Con la ventana abierta, el juego no recibe nada.
  useEffect(() => saveControls(window.localStorage, controls), [controls]);
  useEffect(() => input?.setKeys(controls.keyboard), [input, controls.keyboard]);
  useEffect(() => shortcutKeys.current?.setKeys(controls.keyboard), [controls.keyboard]);
  useEffect(() => input?.setSuspended(controlsOpen), [input, controlsOpen]);

  // El mando (API Gamepad), en cada refresco de la pantalla, haya juego o no. Donde no hay API (los tests), nada.
  useEffect(() => {
    if (typeof navigator.getGamepads !== 'function') return;
    const reader = new GamepadReader(() => navigator.getGamepads(), live.current.controls);
    let next = 0;
    const poll = () => {
      next = requestAnimationFrame(poll);
      reader.setControls(live.current.controls);
      const read = reader.poll();
      inputNow.current?.setPad(read.buttons);
      read.shortcuts.forEach((s) => shortcuts.current(s));
      read.pressed.forEach((b) => padPress.current.forEach((cb) => cb(b)));
      setPadName(read.name);
    };
    next = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(next);
  }, []);
```

5. En `shortcuts.current = (shortcut) => {`, como primera línea:

```tsx
    if (live.current.controlsOpen) return; // las teclas y los botones son para asignar
```

y en su efecto de suscripción:

```tsx
  useEffect(() => {
    const sub = listenShortcuts(window, (s) => shortcuts.current(s), live.current.controls.keyboard);
    shortcutKeys.current = sub;
    return () => {
      shortcutKeys.current = null;
      sub.dispose();
    };
  }, []);
```

**Ojo con el orden:** el efecto del mando llama a `shortcuts.current`, que se declara más abajo en el componente. Coloca el efecto del mando **después** de la declaración de `shortcuts` (junto al efecto de `listenShortcuts`), no antes: así se lee como el resto del archivo. Los efectos 4 de los controles pueden quedarse junto al del táctil.

6. En el `<Toolbar …>`, añade la prop:

```tsx
        onControls={() => setControlsOpen(true)}
```

7. Justo antes de `</>` final (después de `</main>`):

```tsx
      {controlsOpen && (
        <ControlsWindow
          controls={controls}
          onChange={setControls}
          padName={padName}
          onPadPress={(cb) => {
            padPress.current.add(cb);
            return { dispose: () => padPress.current.delete(cb) };
          }}
          onClose={() => {
            setControlsOpen(false);
            game.current?.focus();
          }}
        />
      )}
```

En `README.md`, sustituye la tabla `| Tecla | Botón DS |` por:

```markdown
Los controles de fábrica. Se cambian en **Controles**, en la barra (teclado y mando):

| Botón DS | Teclado | Mando (Xbox / PlayStation) |
|---|---|---|
| Cruceta | Flechas | Cruceta o stick izquierdo |
| A | X | Derecha (B / ○) |
| B | Z | Abajo (A / ✕) |
| X | S | Arriba (Y / △) |
| Y | A | Izquierda (X / □) |
| L / R | Q / W | LB / RB |
| Start | Enter | Start |
| Select | Shift derecho | Back |
| Pantalla táctil | Ratón sobre la pantalla de abajo | — |

Vale cualquier mando que reconozca Windows. Si no aparece, pulsa un botón con la ventana de la app delante.
```

En la tabla de «La barra», cambia los atajos de Velocidad (`` `,` baja y `.` sube; en el mando, LT y RT ``) y Disposición (`` `E` (en el mando, R3) intercambia las dos ``), y añade antes de «Pantalla completa»:

```markdown
| Controles | Qué tecla y qué botón del mando hacen cada botón de la DS y cada atajo. Pulsa una casilla y luego la tecla o el botón; `Esc` cancela | |
```

En `apps/desktop/CLAUDE.md`, en la viñeta «La barra y las pantallas», cambia «Los atajos de la app están en `shortcuts.ts` y los botones de la consola en `input.ts`.» por:

```markdown
Los atajos de la app están en `shortcuts.ts` y los botones de la consola en `input.ts`; qué tecla o botón hace cada uno, en `controls.ts` (se recuerda, y se cambia en la ventana `Controls.tsx`). El mando se lee en la ventana con la API Gamepad (`gamepad.ts`), en cada refresco de la pantalla, y se suma al teclado en `Input`. Con la ventana Controles abierta, el juego no recibe nada.
```

- [ ] **Step 4: Run the whole package**

Run: `pnpm --filter @ss-link/desktop test`
Expected: PASS (todos, también `app.test.tsx` y `player.test.tsx`).

Run: `pnpm --filter @ss-link/desktop typecheck` y `pnpm lint`
Expected: sin errores.

- [ ] **Step 5: Commit (Tasks 5 y 6 juntas)**

```bash
git add apps/desktop/src/renderer/control-names.ts apps/desktop/src/renderer/Controls.tsx apps/desktop/src/renderer/Toolbar.tsx apps/desktop/src/renderer/icons.tsx apps/desktop/src/renderer/style.css apps/desktop/src/renderer/App.tsx apps/desktop/test/renderer/controls-window.test.tsx apps/desktop/test/renderer/toolbar.test.tsx apps/desktop/test/renderer/player.test.tsx README.md apps/desktop/CLAUDE.md
git commit -m "feat(desktop): ventana Controles y mando en el juego

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Prueba a mano con un mando real

**Files:** ninguno, salvo lo que haya que arreglar (cada arreglo con su test que primero falla).

- [ ] **Step 1:** `pnpm --filter @ss-link/desktop start`, carga la ROM y conecta un mando.
- [ ] **Step 2:** Comprueba que mueves al personaje con la cruceta y con el stick, que A confirma (botón de la derecha) y B cancela, y que LT/RT cambian la velocidad y R3 intercambia las pantallas.
- [ ] **Step 3:** Abre Controles: aparece el nombre del mando. Reasigna una tecla (prueba también **Espacio**: no debe volver a abrir la captura) y un botón, cierra la app, ábrela y comprueba que se recuerdan.
- [ ] **Step 4:** Con el juego en marcha, pasa el foco a otra ventana dejando la de ss-link visible y pulsa el mando. Anota si el juego lo recibe. Si no lo recibe, añade al README, bajo la tabla de controles: «El mando, como el teclado, solo funciona con la ventana de la app activa.» y haz commit (`docs(readme): …`).
- [ ] **Step 5:** Abre el PR con la plantilla (resumen de las revisiones y hallazgos menores pendientes). Unir a `main` lo decide el colaborador humano.
