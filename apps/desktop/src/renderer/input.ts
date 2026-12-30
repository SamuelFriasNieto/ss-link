import type { Disposable, InputState, ScreenArea } from '@ss-link/core';
import { buttonBits, DEFAULT_CONTROLS, JOYPAD, STICK_DIRECTIONS, type Controls, type StickDirection } from './controls';
import { isMac } from './platform';
import { crossOf, STICK_AT_REST, type Stick } from './stick';

/** Botones libretro (bit de `InputState.buttons`). */
export { JOYPAD };

const RANGE = 0x7fff;
const PUSH: Record<StickDirection, Stick> = { stickUp: { x: 0, y: -1 }, stickDown: { x: 0, y: 1 }, stickLeft: { x: -1, y: 0 }, stickRight: { x: 1, y: 0 } };
const X_AND_Y = (1 << JOYPAD.X) | (1 << JOYPAD.Y);
const TYPING = ['INPUT', 'SELECT', 'TEXTAREA'];

/** ¿Va esta tecla a un control de la ventana (escribir un nombre, mover un deslizador) y no al juego? */
export const isTyping = (e: Event) => TYPING.includes((e.target as HTMLElement | null)?.tagName ?? '');

/** ¿Abre una lista? En un Mac, mientras está abierta se queda con el teclado: como sin foco, no llega aviso de lo que se levanta. */
export const opensList = (e: Event) => isMac() && (e.target as HTMLElement | null)?.tagName === 'SELECT';

/** Al rango libretro. Un eje puede pasarse un poco de 1. */
const toRange = ({ x, y }: Stick): Stick => ({ x: axis(x), y: axis(y) });
const axis = (v: number) => Math.round(Math.min(1, Math.max(-1, v)) * RANGE) || 0;

/** Traduce el teclado, el mando y el ratón (sobre el lienzo táctil) a un `InputState`, y avisa de cada cambio. */
export class Input {
  private buttons = 0;
  /** Null si la consola no tiene joystick: el juego no se entera de que existe. */
  private stick: Stick | null = null;
  private keyButtons = 0;
  private keyDirections = new Set<StickDirection>();
  private padButtons = 0;
  private padStick = STICK_AT_REST;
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
    target.addEventListener('mousedown', (e) => opensList(e) && this.releaseKeys(), { signal });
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

  /** Mientras la ventana Ajustes está abierta, el juego no recibe nada, y el teclado que se pulse entonces no cuenta. */
  setSuspended(on: boolean): void {
    this.suspended = on;
    if (on) this.releaseKeys();
    else this.update();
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

  /** El juego recibe la suma de teclado y mando; solo se avisa si cambia. */
  private update(): void {
    const pushed = this.pushed();
    const stick = this.stick && pushed;
    const all = this.suspended ? 0 : this.keyButtons | this.padButtons | (stick ? 0 : crossOf(pushed));
    const b = this.withoutXY ? all & ~X_AND_Y : all;
    if (b === this.buttons && stick?.x === this.stick?.x && stick?.y === this.stick?.y) return;
    this.buttons = b;
    this.stick = stick;
    this.changed();
  }

  private key(e: KeyboardEvent, down: boolean): void {
    // Con Cmd pulsada, macOS no avisa de las teclas que se levantan: se quedarían pilladas. Y Cmd+Q es del sistema (ADR 0081).
    if (e.metaKey && isMac()) return this.releaseKeys();
    const b = this.keys.get(e.code);
    const direction = this.stick && STICK_DIRECTIONS.find((d) => this.keyboard[d] === e.code);
    if ((b === undefined && !direction) || this.suspended) return;
    if (down && isTyping(e)) return;
    e.preventDefault?.();
    if (b !== undefined) this.keyButtons = down ? this.keyButtons | (1 << b) : this.keyButtons & ~(1 << b);
    if (direction) this.keyDirections[down ? 'add' : 'delete'](direction);
    this.update();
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
