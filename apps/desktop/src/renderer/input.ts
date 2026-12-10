import type { InputState } from '@ss-link/core';

/** Botones libretro (bit de `InputState.buttons`). */
export const JOYPAD = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, X: 9, L: 10, R: 11 } as const;

/** Teclas por defecto (KeyboardEvent.code → botón). Documentadas en el README. */
export const DEFAULT_KEYS: Record<string, number> = {
  ArrowUp: JOYPAD.UP,
  ArrowDown: JOYPAD.DOWN,
  ArrowLeft: JOYPAD.LEFT,
  ArrowRight: JOYPAD.RIGHT,
  KeyX: JOYPAD.A,
  KeyZ: JOYPAD.B,
  KeyS: JOYPAD.X,
  KeyA: JOYPAD.Y,
  KeyQ: JOYPAD.L,
  KeyW: JOYPAD.R,
  Enter: JOYPAD.START,
  ShiftRight: JOYPAD.SELECT,
};

const RANGE = 0x7fff;
const TYPING = ['INPUT', 'SELECT', 'TEXTAREA'];

/** Traduce teclado y ratón (sobre el canvas) a un `InputState`, y avisa de cada cambio. */
export class Input {
  private buttons = 0;
  private pointer = { x: 0, y: 0, pressed: false };

  constructor(
    target: EventTarget,
    private readonly canvas: HTMLCanvasElement,
    private readonly onChange: (s: InputState) => void,
    private readonly keys = DEFAULT_KEYS,
  ) {
    target.addEventListener('keydown', (e) => this.key(e as KeyboardEvent, true));
    target.addEventListener('keyup', (e) => this.key(e as KeyboardEvent, false));
    target.addEventListener('blur', () => this.setButtons(0));
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.move(e);
      this.pointer.pressed = true;
      this.changed();
    });
    canvas.addEventListener('mousemove', (e) => {
      this.move(e);
      if (this.pointer.pressed) this.changed();
    });
    target.addEventListener('mouseup', (e) => {
      if ((e as MouseEvent).button !== 0 || !this.pointer.pressed) return;
      this.pointer.pressed = false;
      this.changed();
    });
  }

  get state(): InputState {
    return { buttons: this.buttons, pointer: { ...this.pointer } };
  }

  private changed(): void {
    this.onChange(this.state);
  }

  private setButtons(b: number): void {
    if (b === this.buttons) return;
    this.buttons = b;
    this.changed();
  }

  private key(e: KeyboardEvent, down: boolean): void {
    const b = this.keys[e.code];
    if (b === undefined) return;
    const t = e.target as HTMLElement | null;
    if (down && t && TYPING.includes(t.tagName)) return; // escribiendo en la interfaz
    e.preventDefault?.();
    this.setButtons(down ? this.buttons | (1 << b) : this.buttons & ~(1 << b));
  }

  /** Coordenadas del ratón → rango libretro -0x7FFF..0x7FFF sobre el fotograma completo. */
  private move(e: MouseEvent): void {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    this.pointer.x = Math.round((nx * 2 - 1) * RANGE);
    this.pointer.y = Math.round((ny * 2 - 1) * RANGE);
  }
}
