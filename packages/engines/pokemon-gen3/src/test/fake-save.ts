// Una partida de Esmeralda de mentira: los dos bloques, y el cartucho donde se guardan. Los sitios van escritos aparte de los del motor.
import { sectorSum } from '../story/saved-game';

export const KEY = 0x1234_a5c3;
export const POCKETS = { items: [0x560, 30], key: [0x5d8, 30], balls: [0x650, 16], machines: [0x690, 64], berries: [0x790, 46] } as const;
export type Pocket = keyof typeof POCKETS;
const [BLOCK1, BLOCK2] = [0x3d88, 0xf2c];
const FLAGS = 0x1270;
const VARS = 0x139c;
const SECTOR = 0x1000;
/** «MAYA», como lo escribe el juego. */
const NAME = [0xc7, 0xbb, 0xd3, 0xbb, 0xff, 0, 0, 0];

type Io = { get(at: number, size: number): Uint8Array; put(at: number, bytes: Uint8Array): void };
const inBytes = (bytes: Uint8Array): Io => ({ get: (at, size) => bytes.slice(at, at + size), put: (at, b) => bytes.set(b, at) });

export class FakeSave {
  constructor(
    readonly one: Io = inBytes(new Uint8Array(BLOCK1)),
    readonly two: Io = inBytes(new Uint8Array(BLOCK2)),
  ) {}

  private u16 = (at: number) => new DataView(this.one.get(at, 2).buffer).getUint16(0, true);
  private put16 = (at: number, value: number) => this.one.put(at, new Uint8Array(Uint16Array.of(value).buffer));

  begin({ girl = true, name = NAME, key = KEY } = {}): this {
    this.two.put(0, Uint8Array.from(name));
    this.two.put(8, Uint8Array.of(girl ? 1 : 0, 0, 0xc9, 0xcc, 0x4a, 0x37));
    this.two.put(0xac, new Uint8Array(Uint32Array.of(key).buffer));
    for (const p of Object.keys(POCKETS) as Pocket[]) this.fill(p, []);
    return this;
  }

  flag = (id: number) => (this.one.get(FLAGS + (id >> 3), 1)[0] >> (id & 7)) & 1;
  setFlag = (id: number, on = true) => {
    const at = FLAGS + (id >> 3);
    const was = this.one.get(at, 1)[0];
    this.one.put(at, Uint8Array.of(on ? was | (1 << (id & 7)) : was & ~(1 << (id & 7))));
  };
  variable = (id: number) => this.u16(VARS + 2 * (id - 0x4000));
  setVar = (id: number, value: number) => this.put16(VARS + 2 * (id - 0x4000), value);
  badge = (bit: number, on = true) => this.setFlag(0x867 + bit, on);

  /** Los huecos de un bolsillo, con los vacíos en medio; la cantidad, sin la clave. */
  pocket(name: Pocket): number[][] {
    const [at, slots] = POCKETS[name];
    const all = Array.from({ length: slots }, (_, i) => [this.u16(at + 4 * i), this.u16(at + 4 * i + 2) ^ (KEY & 0xffff)]);
    while (all.length && !all.at(-1)![0]) all.pop();
    return all;
  }
  fill(name: Pocket, content: readonly (readonly [number, number])[]): void {
    const [at, slots] = POCKETS[name];
    for (let i = 0; i < slots; i++) {
      this.put16(at + 4 * i, content[i]?.[0] ?? 0);
      this.put16(at + 4 * i + 2, (content[i]?.[1] ?? 0) ^ (KEY & 0xffff));
    }
  }

  /** Lo escribe en el cartucho como el juego: en la copia que toca, girado un sector más que la vez anterior. */
  saveTo(sram: Uint8Array, count: number): Uint8Array {
    const sizes = [BLOCK2, 0xf80, 0xf80, 0xf80, 0xf08, ...Array.from({ length: 8 }, () => 0xf80), 0x7d0];
    for (let id = 0; id < 14; id++) {
      const bytes = new Uint8Array(SECTOR);
      if (id === 0) bytes.set(this.two.get(0, BLOCK2));
      else if (id < 5) bytes.set(this.one.get((id - 1) * 0xf80, sizes[id]));
      const dv = new DataView(bytes.buffer);
      dv.setUint16(0xff4, id, true);
      dv.setUint16(0xff6, sectorSum(bytes.subarray(0, sizes[id])), true);
      dv.setUint32(0xff8, 0x08012025, true);
      dv.setUint32(0xffc, count, true);
      sram.set(bytes, ((count % 2) * 14 + ((id + count) % 14)) * SECTOR);
    }
    return sram;
  }
}

export const emptyCartridge = () => new Uint8Array(0x20000).fill(0xff);

/** Lo que se suma de cada sector: los datos del jugador, la partida (cuatro) y las cajas (nueve). */
const SIZES = [0xf2c, 0xf80, 0xf80, 0xf80, 0xf08, ...Array<number>(8).fill(0xf80), 0x7d0];

/** Escribe un guardado entero, con datos cualesquiera, en una de las dos mitades. `key`: lo que hay en 0xAC (en Esmeralda, una clave al azar). */
export function writeSlot(flash: Uint8Array, slot: 0 | 1, { key = 0x5a17_9c3e, count = 3 } = {}): void {
  const dv = new DataView(flash.buffer);
  SIZES.forEach((size, id) => {
    // El juego va rotando los sectores: el 0 no está siempre al principio.
    const at = (slot * 14 + ((id + count) % 14)) * SECTOR;
    for (let i = 0; i < size; i++) flash[at + i] = (id * 7 + i) & 0xff;
    if (id === 0) dv.setUint32(at + 0xac, key, true);
    let sum = 0;
    for (let i = 0; i < size; i += 4) sum = (sum + dv.getUint32(at + i, true)) >>> 0;
    dv.setUint16(at + 0xff4, id, true);
    dv.setUint16(at + 0xff6, ((sum >>> 16) + sum) & 0xffff, true);
    dv.setUint32(at + 0xff8, 0x08012025, true);
    dv.setUint32(at + 0xffc, count, true);
  });
}
