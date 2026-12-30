import type { Disposable, InputState, ScreenArea } from '@ss-link/core';
import { buttonBits, DEFAULT_CONTROLS, JOYPAD, STICK_DIRECTIONS, type Controls, type StickDirection } from './controls';
import { MinPress } from './min-press';
import { crossOf, STICK_AT_REST, type Stick } from './stick';

/** Botones libretro (bit de `InputState.buttons`). */
export { JOYPAD };

const RANGE = 0x7fff;
const PUSH: Record<StickDirection, Stick> = { stickUp: { x: 0, y: -1 }, stickDown: { x: 0, y: 1 }, stickLeft: { x: -1, y: 0 }, stickRight: { x: 1, y: 0 } };
const X_AND_Y = (1 << JOYPAD.X) | (1 << JOYPAD.Y);
const TYPING = ['INPUT', 'SELECT', 'TEXTAREA'];

/** ¿Va esta tecla a un control de la ventana (escribir un nombre, mover un deslizador) y no al juego? */
export const isTyping = (e: Event) => TYPING.includes((e.target as HTMLElement | null)?.tagName ?? '');

/** Al rango libretro. Un eje puede pasarse un poco de 1. */
const toRange = ({ x, y }: Stick): Stick => ({ x: axis(x), y: axis(y) });
const axis = (v: number) => Math.round(Math.min(1, Math.max(-1, v)) * RANGE) || 0;

/** En una cruceta de verdad no se pueden pulsar a la vez. */
const OPPOSITE = new Map<number, number>([
  [JOYPAD.UP, JOYPAD.DOWN],
  [JOYPAD.DOWN, JOYPAD.UP],
  [JOYPAD.LEFT, JOYPAD.RIGHT],
  [JOYPAD.RIGHT, JOYPAD.LEFT],
]);

/** Traduce el teclado, el mando, los botones en pantalla y el lápiz (el ratón o un dedo sobre el lienzo táctil) a un `InputState`, y avisa de cada cambio. */
export class Input {
  private buttons = 0;
  /** Null si la consola no tiene joystick: el juego no se entera de que existe. */
  private stick: Stick | null = null;
  private keyButtons = 0;
  private keyDirections = new Set<StickDirection>();
  private padButtons = 0;
  private padStick = STICK_AT_REST;
  /** Los botones en pantalla que tienen un dedo encima, y los que el juego ve pulsados: uno muy corto dura un poco más. */
  private touchHeld = 0;
  private touchButtons = 0;
  private readonly touchPresses = new Map<number, MinPress>();
  private suspended = false;
  private withoutXY = false;
  private keys: Map<string, number>;
  private pointer = { x: 0, y: 0, pressed: false };
  private readonly listening = new AbortController();

  constructor(
    private readonly target: EventTarget,
    private readonly onChange: (s: InputState) => void,
    private keyboard: Controls['keyboard'] = DEFAULT_CONTROLS.keyboard,
  ) {
    this.keys = buttonBits(keyboard);
    const { signal } = this.listening;
    target.addEventListener('keydown', (e) => this.key(e as KeyboardEvent, true), { signal });
    target.addEventListener('keyup', (e) => this.key(e as KeyboardEvent, false), { signal });
    target.addEventListener('blur', () => this.releaseKeys(), { signal });
  }

  get state(): InputState {
    return { buttons: this.buttons, pointer: { ...this.pointer }, ...(this.stick && { stick: toRange(this.stick) }) };
  }

  /** Otras teclas (ventana Ajustes). Las que estaban pulsadas se sueltan: con otra asignación, ya no significan lo mismo. */
  setKeys(keyboard: Controls['keyboard']): void {
    this.keyboard = keyboard;
    this.keys = buttonBits(keyboard);
    this.releaseKeys();
  }

  /** ¿Tiene joystick la consola (ADR 0076)? Sin él, el stick izquierdo del mando es otra cruceta y sus teclas no hacen nada. */
  setStick(on: boolean): void {
    if (on === (this.stick !== null)) return;
    this.stick = on ? STICK_AT_REST : null;
    this.releaseKeys();
    if (!on) this.changed(); // aunque nada se mueva: el último estado llevaba `stick`
  }

  /** Con una consola que no tiene X ni Y, no se mandan: su emulador puede usarlos para otra cosa. */
  setWithoutXY(on: boolean): void {
    this.withoutXY = on;
    this.update();
  }

  /** Lo que tiene pulsado el mando: los botones, como máscara libretro, y el stick izquierdo. */
  setPad(buttons: number, stick: Stick): void {
    this.padButtons = buttons;
    this.padStick = stick;
    this.update();
  }

  /** Los botones en pantalla que se están tocando, como máscara libretro. */
  setTouchButtons(buttons: number): void {
    for (const bit of Object.values(JOYPAD)) {
      const mask = 1 << bit;
      const [before, now] = [this.touchHeld & mask, buttons & mask];
      if (before === now) continue;
      let press = this.touchPresses.get(bit);
      if (!press) this.touchPresses.set(bit, (press = new MinPress()));
      if (now) {
        press.down();
        this.touchButtons |= mask;
        // La contraria puede estar cumpliendo aún su mínimo: el dedo ya se ha ido de ella.
        const opposite = OPPOSITE.get(bit);
        if (opposite !== undefined && !(buttons & (1 << opposite))) {
          this.touchPresses.get(opposite)?.cancel();
          this.touchButtons &= ~(1 << opposite);
        }
      } else
        press.up(() => {
          this.touchButtons &= ~mask;
          this.update();
        });
    }
    this.touchHeld = buttons;
    this.update();
  }

  /** Mientras la ventana Ajustes está abierta, el juego no recibe nada, y lo que se pulse entonces no cuenta. */
  setSuspended(on: boolean): void {
    this.suspended = on;
    if (on) {
      this.touchPresses.forEach((p) => p.cancel());
      this.touchHeld = this.touchButtons = 0;
      this.releaseKeys();
    } else this.update();
  }

  /** `canvas` enseña la pantalla táctil: `area` es su sitio dentro de la imagen completa, que mide `frame`. */
  touch(canvas: HTMLElement, area: ScreenArea, frame: { width: number; height: number }): Disposable {
    const attached = new AbortController();
    const signal = AbortSignal.any([this.listening.signal, attached.signal]);
    const press = new MinPress();
    /** El dedo o el ratón que lleva el lápiz: con los botones en pantalla puede haber otros dedos a la vez. */
    let holder: number | null = null;
    const release = () => {
      if (!this.pointer.pressed) return;
      this.pointer.pressed = false;
      this.changed();
    };
    const on = (target: EventTarget, type: string, cb: (e: PointerEvent) => void) => target.addEventListener(type, (e) => cb(e as PointerEvent), { signal });
    const start = (e: PointerEvent) => {
      if (e.button !== 0 || holder !== null) return;
      holder = e.pointerId;
      press.down();
      this.move(e, canvas, area, frame);
      this.pointer.pressed = true;
      this.changed();
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== holder) return;
      holder = null;
      press.up(release);
    };
    on(canvas, 'pointerdown', start);
    // Con un botón del ratón ya pulsado, los demás no llegan como `pointerdown` ni `pointerup`, sino en un `pointermove`.
    on(canvas, 'pointermove', (e) => {
      if (e.buttons & 1) start(e);
    });
    // En toda la ventana: al arrastrar fuera del lienzo, el lápiz se queda en el borde.
    on(this.target, 'pointermove', (e) => {
      if (e.pointerId !== holder) return;
      if (e.button === 0 && !(e.buttons & 1)) return end(e);
      this.move(e, canvas, area, frame);
      this.changed();
    });
    // `pointercancel`: el sistema se queda con el gesto (volver atrás, una notificación).
    for (const type of ['pointerup', 'pointercancel']) on(this.target, type, end);
    return {
      dispose: () => {
        attached.abort();
        press.cancel();
        release();
      },
    };
  }

  dispose(): void {
    this.listening.abort();
    this.touchPresses.forEach((p) => p.cancel());
  }

  private changed(): void {
    this.onChange(this.state);
  }

  private releaseKeys(): void {
    this.keyButtons = 0;
    this.keyDirections.clear();
    this.update();
  }

  /** Las teclas, si empujan hacia algún lado; si no, el mando, que suelto casi nunca marca cero. */
  private pushed(): Stick {
    if (this.suspended) return STICK_AT_REST;
    if (this.keyDirections.size === 0) return this.padStick;
    let [x, y] = [0, 0];
    for (const d of this.keyDirections) [x, y] = [x + PUSH[d].x, y + PUSH[d].y];
    const length = Math.hypot(x, y) || 1; // en diagonal no llega más lejos que en recto, como el de verdad
    return { x: x / length, y: y / length };
  }

  /** El juego recibe la suma de teclado, mando y botones en pantalla; solo se avisa si cambia. */
  private update(): void {
    const pushed = this.pushed();
    const stick = this.stick && pushed;
    const all = this.suspended ? 0 : this.keyButtons | this.padButtons | this.touchButtons | (stick ? 0 : crossOf(pushed));
    const b = this.withoutXY ? all & ~X_AND_Y : all;
    if (b === this.buttons && stick?.x === this.stick?.x && stick?.y === this.stick?.y) return;
    this.buttons = b;
    this.stick = stick;
    this.changed();
  }

  private key(e: KeyboardEvent, down: boolean): void {
    const b = this.keys.get(e.code);
    const direction = this.stick && STICK_DIRECTIONS.find((d) => this.keyboard[d] === e.code);
    if ((b === undefined && !direction) || this.suspended) return;
    if (down && isTyping(e)) return;
    e.preventDefault?.();
    if (b !== undefined) this.keyButtons = down ? this.keyButtons | (1 << b) : this.keyButtons & ~(1 << b);
    if (direction) this.keyDirections[down ? 'add' : 'delete'](direction);
    this.update();
  }

  /** Coordenadas del puntero → píxel de la pantalla táctil → rango libretro -0x7FFF..0x7FFF sobre la imagen completa. */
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
