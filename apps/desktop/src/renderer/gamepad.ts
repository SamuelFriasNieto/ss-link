// El mando, con la API Gamepad del navegador. Chromium da los mandos habituales (Xbox, PlayStation, Switch Pro…) en la
// distribución estándar, así que una sola asignación por índice de botón sirve para todos.
import { APP_SHORTCUTS, BUTTON_BIT, CONSOLE_BUTTONS, EMOTE_SHORTCUTS, type AppShortcut, type Controls } from './controls';
import { DEAD_ZONE, STICK_AT_REST, type Stick } from './stick';

/** Lo que se usa de cada `Gamepad`: así los tests pueden dar mandos de mentira. */
export interface PadLike {
  id: string;
  /** `standard` si Chromium lo da en la distribución estándar. */
  mapping?: string;
  buttons: readonly { pressed: boolean; value: number }[];
  axes: readonly number[];
}
export type GetGamepads = () => readonly (PadLike | null)[];

/** Cuánto hay que apretar un gatillo analógico para que cuente. */
const TRIGGER = 0.5;

export interface PadReading {
  /** Máscara libretro de los botones de la consola pulsados, sumando todos los mandos. */
  buttons: number;
  /** El stick izquierdo; con varios mandos, el más empujado. */
  stick: Stick;
  /** Atajos cuyo botón se acaba de pulsar en esta lectura. */
  shortcuts: AppShortcut[];
  /** Botones (por índice) que se acaban de pulsar en esta lectura, en cualquier mando: para capturar. */
  pressed: number[];
  /** El nombre del primer mando conectado, o null. */
  name: string | null;
}

/** Entre dos direcciones del stick derecho, cuánto (en fracción de una dirección) no es ninguna: así no salen dos seguidas. */
const STICK_MARGIN = 0.3;

/**
 * Hacia cuál de sus 8 direcciones está empujado el stick derecho (arriba, 0, y en el sentido de las agujas del reloj); null
 * si está suelto, y `between` si está entre dos. Son los emotes (ADR 0048): es lo único libre del mando, junto con L3. Solo
 * en los mandos con la distribución estándar: en otros, esos ejes pueden ser gatillos, que sueltos valen -1.
 */
function rightStick(pads: readonly PadLike[]): number | 'between' | null {
  for (const { axes, mapping } of pads) {
    if (mapping !== 'standard') continue;
    const [x = 0, y = 0] = [axes[2], axes[3]];
    if (Math.hypot(x, y) < DEAD_ZONE) continue;
    const turn = Math.atan2(x, -y) / (Math.PI / 4);
    if (Math.abs(turn - Math.round(turn)) > 0.5 - STICK_MARGIN) return 'between';
    return ((Math.round(turn) % 8) + 8) % 8;
  }
  return null;
}

export class GamepadReader {
  private held = new Set<number>();
  /** Hacia dónde estaba el stick derecho en la lectura anterior: mantenerlo no repite el emote. */
  private stick: number | null = null;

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
    let left = STICK_AT_REST;
    for (const pad of pads) {
      pad.buttons.forEach((b, i) => {
        if (b.pressed || b.value > TRIGGER) now.add(i);
      });
      const [x = 0, y = 0] = pad.axes;
      if (Math.hypot(x, y) > Math.hypot(left.x, left.y)) left = { x, y };
    }
    const pressed = [...now].filter((i) => !this.held.has(i));
    this.held = now;
    const map = this.controls.gamepad;
    for (const b of CONSOLE_BUTTONS) {
      const i = map[b];
      if (i !== null && now.has(i)) buttons |= 1 << BUTTON_BIT[b];
    }
    const shortcuts: AppShortcut[] = APP_SHORTCUTS.filter((s) => map[s] !== null && pressed.includes(map[s]!));
    const stick = rightStick(pads);
    if (stick === 'between') return { buttons, stick: left, shortcuts, pressed, name: pads[0]?.id ?? null }; // sigue la de antes
    if (stick !== null && stick !== this.stick) shortcuts.push(EMOTE_SHORTCUTS[stick]);
    this.stick = stick;
    return { buttons, stick: left, shortcuts, pressed, name: pads[0]?.id ?? null };
  }
}
