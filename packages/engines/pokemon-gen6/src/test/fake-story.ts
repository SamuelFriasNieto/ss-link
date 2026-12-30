// La historia de una partida de X e Y de mentira. Los sitios van escritos aparte de los del motor, para no repetir sus errores.
import { crc16 } from '@ss-link/family-pokemon';

/** Los bloques donde está la historia: su número, su sitio en el archivo y en los datos de la partida, y lo que ocupan. */
const BLOCKS = {
  bag: { id: 1, file: 0x400, memory: 0x2d8, size: 0xb88 },
  misc: { id: 11, file: 0x4200, memory: 0x3418, size: 0x140 },
  trainer: { id: 17, file: 0x14000, memory: 0x129b0, size: 0x170 },
  events: { id: 19, file: 0x14a00, memory: 0x1314c, size: 0x504 },
};
const TABLE = 0x65410;

export class FakeStory {
  private readonly blocks = Object.fromEntries(Object.entries(BLOCKS).map(([name, b]) => [name, new Uint8Array(b.size)])) as Record<
    keyof typeof BLOCKS,
    Uint8Array
  >;

  constructor(name = 'Lía', id = 0x1234_abcd) {
    const v = new DataView(this.blocks.trainer.buffer);
    v.setUint32(0, id, true);
    [...name].forEach((c, i) => v.setUint16(0x48 + i * 2, c.charCodeAt(0), true));
  }

  badge(bit: number) {
    this.blocks.misc[0x0c] |= 1 << bit;
    return this;
  }
  flag(n: number) {
    this.blocks.events[0x2f0 + (n >> 3)] |= 1 << (n & 7);
    return this;
  }
  trainer = (n: number) => this.flag(1740 + n);
  variable(id: number, value: number) {
    new DataView(this.blocks.events.buffer).setUint16((id - 16384) * 2, value, true);
    return this;
  }
  /** En el hueco `slot` de un bolsillo, por su sitio en el archivo. */
  item(pocket: number, slot: number, item: number, quantity = 1) {
    const v = new DataView(this.blocks.bag.buffer);
    v.setUint16(pocket - 0x400 + slot * 4, item, true);
    v.setUint16(pocket - 0x400 + slot * 4 + 2, quantity, true);
    return this;
  }

  /** En la memoria del juego. */
  play(game: { put(address: number, bytes: ArrayLike<number>): void }, gameData: number) {
    for (const [name, b] of Object.entries(BLOCKS)) game.put(gameData + b.memory, this.blocks[name as keyof typeof BLOCKS]);
    return this;
  }

  /** Lo que hay ahora en la memoria del juego. */
  static now(game: { bytes(address: number, length: number): Uint8Array }, gameData: number): FakeStory {
    const story = new FakeStory();
    for (const [name, b] of Object.entries(BLOCKS)) story.blocks[name as keyof typeof BLOCKS].set(game.bytes(gameData + b.memory, b.size));
    return story;
  }
  get badges() {
    return this.blocks.misc[0x0c];
  }
  hasFlag = (n: number) => (this.blocks.events[0x2f0 + (n >> 3)] >> (n & 7)) & 1;
  hasBeaten = (n: number) => this.hasFlag(1740 + n);
  value = (id: number) => new DataView(this.blocks.events.buffer).getUint16((id - 16384) * 2, true);
  /** Los objetos y las cantidades de un bolsillo, por su sitio en el archivo, hasta el primer hueco. */
  pocket(at: number): [number, number][] {
    const v = new DataView(this.blocks.bag.buffer);
    const out: [number, number][] = [];
    for (let i = at - 0x400; v.getUint16(i, true); i += 4) out.push([v.getUint16(i, true), v.getUint16(i + 2, true)]);
    return out;
  }

  /** Guardada por el juego: el archivo entero, con sus sumas. */
  file(): Uint8Array {
    const save = new Uint8Array(0x65600);
    const v = new DataView(save.buffer);
    save.set(
      [...'FEEB'].map((c) => c.charCodeAt(0)),
      TABLE,
    );
    for (const [name, b] of Object.entries(BLOCKS)) {
      save.set(this.blocks[name as keyof typeof BLOCKS], b.file);
      const entry = TABLE + 4 + b.id * 8;
      v.setUint32(entry, b.size, true);
      v.setUint16(entry + 4, b.id, true);
      v.setUint16(entry + 6, crc16(save.subarray(b.file, b.file + b.size)), true);
    }
    return save;
  }
}
