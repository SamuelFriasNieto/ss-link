// Un juego de mentira que da vueltas llamando a una función, para probar lo que se engancha a su bucle.
import { assemble } from '../arm-asm';
import { runArm } from './arm';
import { GappyMemory } from './memory';

export const [LOOP, STEP, SITE, BLOCK] = [0x00106700, 0x0015f860, 0x00106708, 0x0053bedc];
const STACK = 0x0fff0000;

export class FakeLoop {
  readonly memory = new GappyMemory();
  /** Lo que ha recibido la función del juego en cada vuelta. */
  readonly steps: number[][] = [];
  readonly calls = new Map<number, (r: Uint32Array, s: Float32Array) => number | void>([[STEP, (r) => void this.steps.push([...r.subarray(0, 4)])]]);

  constructor() {
    this.memory.put(STACK - 0x1000, new Uint8Array(0x1000));
    this.memory.put(BLOCK - 0xedc, new Uint8Array(0x1000));
    this.memory.put(LOOP, assemble('push {r4, lr}\nmov r0, #7\nbl step\npop {r4, pc}', LOOP, { step: STEP }).bytes);
  }

  /** Una vuelta. `reading` se llama antes de cada lectura del código: ahí puede acabar un fotograma. */
  turn(reading: (address: number) => void = () => {}): void {
    const r = new Uint32Array(16);
    r.set([1, 2, 3, 4]);
    r[13] = STACK;
    runArm({ r, load32: (a) => (reading(a), this.memory.u32(a)), store32: this.memory.w32, calls: this.calls }, LOOP);
  }
}
