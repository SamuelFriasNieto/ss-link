// Una memoria de mentira como la de la 3DS: zonas sueltas, y null si se pide algo que no está en uso (ADR 0074).
import { type Memory, type MemoryPart, type MemoryPiece, MemoryView } from '@ss-link/core';

const MAIN = { name: 'main', base: 0x0010_0000, size: 0x3ff0_0000 };
const PAGE = 0x1000;

export class GappyMemory implements Memory {
  private readonly pages = new Map<number, Uint8Array>();
  /** Cuántas veces ha escrito quien se prueba. */
  writes = 0;

  /** Pone esos bytes como lo haría el juego, y deja en uso las páginas que toquen. */
  put = (address: number, bytes: ArrayLike<number>) => {
    for (let i = 0; i < bytes.length; i++) {
      const page = Math.floor((address + i) / PAGE);
      if (!this.pages.has(page)) this.pages.set(page, new Uint8Array(PAGE));
      this.pages.get(page)![(address + i) % PAGE] = bytes[i];
    }
  };
  w32 = (address: number, value: number) => this.put(address, new Uint8Array(new Uint32Array([value]).buffer));
  u32 = (address: number): number => {
    const value = this.read('main', { address, length: 4 })?.u32(address);
    if (value === undefined || value === null) throw new Error(`memoria sin usar: 0x${address.toString(16)}`);
    return value;
  };
  /** Lo que hace el juego al descargar una pieza. */
  unmap = (address: number, length: number) => {
    for (let page = Math.floor(address / PAGE); page * PAGE < address + length; page++) this.pages.delete(page);
  };

  regions = () => [MAIN];
  read = (_region: string, part?: MemoryPart): MemoryView | null => {
    if (!part || !this.used(part.address, part.length)) return null;
    const { address, length } = part;
    const bytes = Uint8Array.from({ length }, (_, i) => this.pages.get(Math.floor((address + i) / PAGE))![(address + i) % PAGE]);
    return new MemoryView({ name: 'main', base: address, size: length }, bytes);
  };
  write = (_region: string, address: number, bytes: Uint8Array): boolean => {
    this.writes++;
    if (!this.used(address, bytes.length)) return false;
    this.put(address, bytes);
    return true;
  };
  writeCode = (region: string, pieces: readonly MemoryPiece[]): boolean => {
    this.writes++;
    if (!pieces.every((p) => this.used(p.address, p.bytes.length))) return false;
    return pieces.every((p) => this.write(region, p.address, p.bytes));
  };
  checkpoint = () => null;

  private used(address: number, length: number): boolean {
    for (let page = Math.floor(address / PAGE); page * PAGE < address + length; page++) if (!this.pages.has(page)) return false;
    return length > 0;
  }
}

export interface FakeModule {
  name: string;
  at: number;
  /** Cuánto mide su código, que empieza en `at + 0x180`, como en X e Y. */
  code: number;
  data?: MemoryPart;
}

/** Las piezas que el juego tiene cargadas, en su lista, que empieza por el propio programa. */
export function putModules(memory: GappyMemory, list: number, modules: readonly FakeModule[]): void {
  const program = 0x012b6000;
  memory.w32(list, program);
  let previous = program;
  for (const { name, at, code, data } of modules) {
    const table = at + 0x180 + code;
    memory.put(at, new Uint8Array(0x180 + code + 0x100));
    memory.w32(previous + 0x88, at);
    memory.w32(at + 0x84, table + 0x40);
    memory.put(
      table + 0x40,
      [...name].map((letter) => letter.charCodeAt(0)),
    );
    memory.w32(at + 0xc8, table);
    [at + 0x180, code].forEach((value, i) => memory.w32(table + i * 4, value));
    if (data) [data.address, data.length].forEach((value, i) => memory.w32(table + 24 + i * 4, value));
    previous = at;
  }
  memory.w32(previous + 0x88, 0);
}
