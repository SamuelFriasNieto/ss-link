import { type Memory, type MemoryPart, MemoryView } from '@ss-link/core';

const RAM = { name: 'main', base: 0x02000000, size: 0x400000 };

/** La memoria de la consola, que se lee y se escribe, y cuántas veces se ha escrito de cada manera. */
export class FakeMemory {
  ram = new Uint8Array(RAM.size);
  writes = 0;
  codeWrites = 0;
  /** Si el emulador admite cambiar código. */
  canWriteCode = true;

  put = (address: number, bytes: ArrayLike<number>) => this.ram.set(bytes, address - RAM.base);
  bytes = (address: number, length: number) => this.ram.slice(address - RAM.base, address - RAM.base + length);
  u32 = (address: number) => new DataView(this.ram.buffer).getUint32(address - RAM.base, true);
  w32 = (address: number, value: number) => new DataView(this.ram.buffer).setUint32(address - RAM.base, value, true);

  memory: Memory = {
    regions: () => [RAM],
    read: (_: string, part?: MemoryPart) => {
      if (!part) return new MemoryView(RAM, this.ram.slice());
      const inside = part.address >= RAM.base && part.address + part.length <= RAM.base + RAM.size;
      return inside ? new MemoryView({ name: 'main', base: part.address, size: part.length }, this.bytes(part.address, part.length)) : null;
    },
    write: (_: string, address: number, bytes: Uint8Array) => (this.writes++, this.put(address, bytes), true),
    writeCode: (_: string, pieces: readonly { address: number; bytes: Uint8Array }[]) => {
      this.codeWrites++;
      if (this.canWriteCode) for (const p of pieces) this.put(p.address, p.bytes);
      return this.canWriteCode;
    },
    checkpoint: () => null,
  } as Memory;
}
