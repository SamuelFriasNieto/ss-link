import type { Disposable, InputState, ScreenArea } from '@ss-link/core';
import { DEFAULT_CONTROLS, dsBits, JOYPAD, type Controls } from './controls';

/** Botones libretro (bit de `InputState.buttons`). */
export { JOYPAD };

const RANGE = 0x7fff;
const TYPING = ['INPUT', 'SELECT', 'TEXTAREA'];

/** ¿Va esta tecla a un control de la ventana (escribir un nombre, mover un deslizador) y no al juego? */
export const isTyping = (e: Event) => TYPING.includes((e.target as HTMLElement | null)?.tagName ?? '');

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

  get state(): InputState {
    return { buttons: this.buttons, pointer: { ...this.pointer } };
  }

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
