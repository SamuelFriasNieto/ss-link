import { DEVICE_JOYPAD, DEVICE_POINTER, JOYPAD, POINTER } from '../core/libretro-types';

/** Teclas por defecto (KeyboardEvent.code → botón libretro). Documentadas en el README. */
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

/** Traduce teclado y ratón (sobre el canvas) a la entrada de libretro. */
export class Input {
  private readonly buttons = new Set<number>();
  private pointer = { x: 0, y: 0, pressed: false };

  constructor(target: HTMLElement, private readonly canvas: HTMLCanvasElement, private readonly keys = DEFAULT_KEYS) {
    target.addEventListener('keydown', (e) => this.key(e as KeyboardEvent, true));
    target.addEventListener('keyup', (e) => this.key(e as KeyboardEvent, false));
    target.addEventListener('blur', () => this.buttons.clear());
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.move(e);
      this.pointer.pressed = true;
    });
    canvas.addEventListener('mousemove', (e) => this.move(e));
    target.addEventListener('mouseup', (e) => {
      if ((e as MouseEvent).button === 0) this.pointer.pressed = false;
    });
  }

  state(port: number, device: number, _index: number, id: number): number {
    if (port !== 0) return 0;
    if (device === DEVICE_JOYPAD) return this.buttons.has(id) ? 1 : 0;
    if (device === DEVICE_POINTER) {
      if (id === POINTER.X) return this.pointer.x;
      if (id === POINTER.Y) return this.pointer.y;
      if (id === POINTER.PRESSED) return this.pointer.pressed ? 1 : 0;
    }
    return 0;
  }

  private key(e: KeyboardEvent, down: boolean): void {
    const b = this.keys[e.code];
    if (b === undefined) return;
    const t = e.target as HTMLElement | null;
    if (down && t && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return; // escribiendo en la interfaz
    e.preventDefault?.();
    if (down) this.buttons.add(b);
    else this.buttons.delete(b);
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
