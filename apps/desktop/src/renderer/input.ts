import type { Disposable, InputState, ScreenArea } from '@ss-link/core';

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

/** ¿Va esta tecla a un control de la ventana (escribir un nombre, mover un deslizador) y no al juego? */
export const isTyping = (e: Event) => TYPING.includes((e.target as HTMLElement | null)?.tagName ?? '');

/** Traduce el teclado y el ratón (sobre el lienzo táctil) a un `InputState`, y avisa de cada cambio. */
export class Input {
  private buttons = 0;
  private pointer = { x: 0, y: 0, pressed: false };
  private readonly listening = new AbortController();

  constructor(
    private readonly target: EventTarget,
    private readonly onChange: (s: InputState) => void,
    private readonly keys = DEFAULT_KEYS,
  ) {
    const { signal } = this.listening;
    target.addEventListener('keydown', (e) => this.key(e as KeyboardEvent, true), { signal });
    target.addEventListener('keyup', (e) => this.key(e as KeyboardEvent, false), { signal });
    target.addEventListener('blur', () => this.setButtons(0), { signal });
  }

  get state(): InputState {
    return { buttons: this.buttons, pointer: { ...this.pointer } };
  }

  /** `canvas` enseña la pantalla táctil: `area` es su sitio dentro de la imagen completa, que mide `frame`. */
  touch(canvas: HTMLElement, area: ScreenArea, frame: { width: number; height: number }): Disposable {
    const attached = new AbortController();
    const signal = AbortSignal.any([this.listening.signal, attached.signal]);
    const release = () => {
      if (!this.pointer.pressed) return;
      this.pointer.pressed = false;
      this.changed();
    };
    const on = (target: EventTarget, type: string, cb: (e: MouseEvent) => void) => target.addEventListener(type, (e) => cb(e as MouseEvent), { signal });
    on(canvas, 'mousedown', (e) => {
      if (e.button !== 0) return;
      this.move(e, canvas, area, frame);
      this.pointer.pressed = true;
      this.changed();
    });
    // En toda la ventana: al arrastrar fuera del lienzo, el lápiz se queda en el borde.
    on(this.target, 'mousemove', (e) => {
      if (!this.pointer.pressed) return;
      this.move(e, canvas, area, frame);
      this.changed();
    });
    on(this.target, 'mouseup', (e) => {
      if (e.button === 0) release();
    });
    return {
      dispose: () => {
        attached.abort();
        release();
      },
    };
  }

  dispose(): void {
    this.listening.abort();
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
    if (down && isTyping(e)) return;
    e.preventDefault?.();
    this.setButtons(down ? this.buttons | (1 << b) : this.buttons & ~(1 << b));
  }

  /** Coordenadas del ratón → píxel de la pantalla táctil → rango libretro -0x7FFF..0x7FFF sobre la imagen completa. */
  private move(e: MouseEvent, canvas: HTMLElement, area: ScreenArea, frame: { width: number; height: number }): void {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const pixel = (at: number, size: number, pixels: number) => Math.min(pixels - 1, Math.max(0, (at / size) * pixels));
    const x = area.x + pixel(e.clientX - r.left, r.width, area.width);
    const y = area.y + pixel(e.clientY - r.top, r.height, area.height);
    this.pointer.x = Math.round(((x / frame.width) * 2 - 1) * RANGE);
    this.pointer.y = Math.round(((y / frame.height) * 2 - 1) * RANGE);
  }
}
