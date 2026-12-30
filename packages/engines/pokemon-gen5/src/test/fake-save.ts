// Una partida de Blanco y Negro de mentira. Las posiciones van escritas aquí, aparte de las del motor, para no repetir sus errores.
import { crc16, encodeText5 } from '@ss-link/family-pokemon';

/** Una copia de la partida, en el cartucho o en la memoria. */
export const COPY = 0x24000;
const PROFILE = 0x19400;
const VARS = 0x20100;
const FLAGS = 0x2037c;
const BADGES = 0x21204;
const CARD = 0x1c100;
export const POCKETS = { items: 0x18400, key: 0x188d8, machines: 0x18a24, medicine: 0x18bd8, berries: 0x18c98 };
/** Los bloques que lee el motor: su puesto en la tabla de sumas, dónde empiezan y cuánto ocupan. */
const BLOCKS = [
  [25, 0x18400, 0x9c0],
  [27, 0x19400, 0x68],
  [33, 0x1c100, 0x658],
  [45, 0x20100, 0x3ec],
  [52, 0x21200, 0xec],
];
const FOOTER = 0x23f00;

export class FakeSave {
  readonly bytes: Uint8Array;
  private readonly dv: DataView;

  /** `bytes`: si la partida está dentro de otra cosa (la memoria), ese trozo. */
  constructor(bytes = new Uint8Array(COPY)) {
    this.bytes = bytes;
    this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  u16 = (at: number) => this.dv.getUint16(at, true);
  put16 = (at: number, value: number) => this.dv.setUint16(at, value, true);

  /** Una partida empezada. `edition`: 20, Blanco; 21, Negro. */
  begin({ name = 'MAYA', trainerId = 0x374cacc9, edition = 20 } = {}): this {
    encodeText5(name).forEach((unit, i) => this.put16(PROFILE + 4 + i * 2, unit));
    this.dv.setUint32(PROFILE + 0x14, trainerId, true);
    this.bytes[PROFILE + 0x1f] = edition;
    return this;
  }

  flag = (n: number) => (this.bytes[FLAGS + (n >> 3)] >> (n & 7)) & 1;
  setFlag = (n: number, on = true) =>
    void (this.bytes[FLAGS + (n >> 3)] = on ? this.bytes[FLAGS + (n >> 3)] | (1 << (n & 7)) : this.bytes[FLAGS + (n >> 3)] & ~(1 << (n & 7)));
  variable = (id: number) => this.u16(VARS + 2 * (id - 0x4000));
  setVar = (id: number, value: number) => this.put16(VARS + 2 * (id - 0x4000), value);
  badges = () => this.bytes[BADGES];
  setBadges = (bits: number) => void (this.bytes[BADGES] = bits);
  /** El año (desde 2000), el mes y el día de una medalla. */
  badgeDate = (bit: number) => [...this.bytes.subarray(CARD + 0x604 + bit * 4, CARD + 0x607 + bit * 4)];

  fill = (pocket: keyof typeof POCKETS, items: [number, number][]) =>
    items.forEach(([item, n], i) => (this.put16(POCKETS[pocket] + 4 * i, item), this.put16(POCKETS[pocket] + 4 * i + 2, n)));
  pocket = (pocket: keyof typeof POCKETS): number[][] =>
    Array.from({ length: 40 }, (_, i) => [this.u16(POCKETS[pocket] + 4 * i), this.u16(POCKETS[pocket] + 4 * i + 2)]).filter(([item]) => item !== 0);

  /** Pone las sumas y el pie, como al guardar. */
  seal(count: number): this {
    for (const [index, at, size] of BLOCKS) this.put16(FOOTER + index * 2, crc16(this.bytes.subarray(at, at + size)));
    this.dv.setUint32(FOOTER + 0x8c, count, true);
    this.dv.setUint32(FOOTER + 0x90, 0x23f9c, true);
    this.put16(FOOTER + 0x9a, crc16(this.bytes.subarray(FOOTER, FOOTER + 0x8c)));
    return this;
  }
}

/** Un cartucho con esas dos copias. */
export function cartridge(first: FakeSave | null, second: FakeSave | null = first): Uint8Array {
  const sram = new Uint8Array(0x80000).fill(0xff);
  if (first) sram.set(first.bytes, 0);
  if (second) sram.set(second.bytes, COPY);
  return sram;
}
