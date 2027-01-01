import { type MemoryPart, type MemoryPiece, type MemoryRegion, MemoryView } from '@ss-link/core';
import type { LibretroCore } from './libretro';
import { MEMORY_SYSTEM_RAM } from './libretro-types';

/** La memoria del juego tal como la da un núcleo (ADR 0074). Solo se usa con un juego cargado. */
export interface GameMemory {
  read(part?: MemoryPart): MemoryView | null;
  write(address: number, bytes: Uint8Array): boolean;
  writeCode(pieces: readonly MemoryPiece[]): boolean;
  checkpoint(): { back(): boolean } | null;
  /** Lo que el juego tiene en uso ahora mismo. */
  zones(): MemoryPart[];
  /** El juego ha avanzado o ha vuelto a un estado: lo que se hubiera leído ya no vale. */
  changed(): void;
}

/** Dónde caen dentro de la región `length` bytes, o null si no cabe entera. */
export function offsetInRegion(region: MemoryRegion, address: number, length: number): number | null {
  const offset = address - region.base;
  return Number.isInteger(offset) && offset >= 0 && offset + length <= region.size ? offset : null;
}

/**
 * Escribe todos los trozos o ninguno, y devuelve cómo dejar lo que había. Null, sin haber cambiado nada, si alguno no se
 * puede escribir.
 */
function writeAll(memory: Pick<GameMemory, 'read' | 'write'>, pieces: readonly MemoryPiece[]): (() => void) | null {
  const before: MemoryPiece[] = [];
  for (const { address, bytes } of pieces) {
    const now = memory.read({ address, length: bytes.length });
    if (!now) return null;
    before.push({ address, bytes: now.raw });
  }
  before.reverse(); // si dos se pisan, lo que hay que dejar es lo del primero
  const undo = () => before.forEach(({ address, bytes }) => memory.write(address, bytes));
  if (pieces.every(({ address, bytes }) => memory.write(address, bytes))) return undo;
  undo();
  return null;
}

/** Un bloque seguido que el núcleo da entero (`retro_get_memory_data`): la DS. */
export class BlockMemory implements GameMemory {
  /**
   * La última copia de la región entera, mientras el juego no cambie: varias funcionalidades la leen en el mismo
   * fotograma, y son 4 MB cada vez. Todo lo que cambie la memoria del juego tiene que soltarla.
   */
  private whole: MemoryView | null = null;

  constructor(
    private readonly core: LibretroCore,
    private readonly region: MemoryRegion,
  ) {}

  read(part?: MemoryPart): MemoryView | null {
    if (!part) {
      if (!this.whole) {
        const bytes = this.core.memory(MEMORY_SYSTEM_RAM);
        this.whole = bytes && new MemoryView(this.region, bytes);
      }
      return this.whole;
    }
    const offset = offsetInRegion(this.region, part.address, part.length);
    const bytes = offset === null ? null : this.core.memory(MEMORY_SYSTEM_RAM, { offset, length: part.length });
    return bytes ? new MemoryView({ name: this.region.name, base: part.address, size: part.length }, bytes) : null;
  }

  write(address: number, bytes: Uint8Array): boolean {
    const offset = offsetInRegion(this.region, address, bytes.length);
    if (offset === null) return false;
    this.changed(); // no se cambia: quien ya la tenga conserva lo que leyó
    return this.core.writeMemory(MEMORY_SYSTEM_RAM, bytes, offset);
  }

  /**
   * melonDS traduce el código del juego y guarda la traducción. Escribir desde fuera no la tira, pero cargar un estado sí:
   * se escribe, se guarda un estado y se vuelve a él al momento (unos 55 ms).
   */
  writeCode(pieces: readonly MemoryPiece[]): boolean {
    const undo = writeAll(this, pieces);
    if (!undo) return false;
    const state = this.core.serialize();
    if (state && this.restore(state)) return true;
    undo();
    return false;
  }

  checkpoint(): { back(): boolean } | null {
    const state = this.core.serialize();
    return state && { back: () => this.restore(state) };
  }

  zones(): MemoryPart[] {
    return [{ address: this.region.base, length: this.region.size }];
  }

  changed(): void {
    this.whole = null;
  }

  private restore(state: Uint8Array): boolean {
    this.changed();
    return this.core.unserialize(state);
  }
}

/** Cómo se llega a la memoria por las direcciones que ve el juego. */
export interface MappedAccess {
  /** Null si alguna parte no está en uso. */
  read(address: number, length: number): Uint8Array | null;
  /** Todo o nada: false si alguna parte no está en uso. También vale para código: el emulador olvida el que hubiera traducido ahí. */
  write(address: number, bytes: Uint8Array): boolean;
  zones(): MemoryPart[];
  /** Copia lo que los estados del núcleo no reponen, y devuelve cómo dejarlo así. Sin este método, lo reponen todo. */
  keepOutside?(): () => void;
}

/**
 * Lo más que mide un trozo para guardarlo mientras el juego no cambie. Cabe la lista de personajes de un mapa de la 3DS (87 KB),
 * que varias funcionalidades leen en cada fotograma; los más grandes son para buscar algo, una sola vez.
 */
const SHARED_SIZE = 0x2_0000;

/**
 * Zonas sueltas, por las direcciones que ve el juego: la 3DS y la GBA. La región las abarca todas, así que entera nunca se puede
 * leer.
 */
export class MappedMemory implements GameMemory {
  /**
   * Lo leído mientras el juego no cambie, por su dirección y su tamaño: en un fotograma, varias funcionalidades siguen los
   * mismos punteros, y son decenas de lecturas. Todo lo que cambie la memoria del juego tiene que soltarlo.
   */
  private readonly shared = new Map<number, MemoryView | null>();

  constructor(
    private readonly core: Pick<LibretroCore, 'serialize' | 'unserialize'>,
    private readonly access: MappedAccess,
    private readonly region: MemoryRegion,
  ) {}

  read(part?: MemoryPart): MemoryView | null {
    if (!part || !Number.isInteger(part.length) || part.length <= 0) return null; // el tamaño puede salir de la memoria del juego
    if (offsetInRegion(this.region, part.address, part.length) === null) return null;
    const key = part.length <= SHARED_SIZE ? part.address * (SHARED_SIZE + 1) + part.length : null;
    const known = key === null ? undefined : this.shared.get(key);
    if (known !== undefined) return known;
    const bytes = this.access.read(part.address, part.length);
    const view = bytes && new MemoryView({ name: this.region.name, base: part.address, size: part.length }, bytes);
    if (key !== null) this.shared.set(key, view);
    return view;
  }

  write(address: number, bytes: Uint8Array): boolean {
    if (bytes.length === 0 || offsetInRegion(this.region, address, bytes.length) === null) return false;
    this.changed(); // no se cambia: quien ya lo tenga conserva lo que leyó
    return this.access.write(address, bytes);
  }

  /** Aquí no hace falta el estado que pide melonDS: basta con escribir. */
  writeCode(pieces: readonly MemoryPiece[]): boolean {
    return writeAll(this, pieces) !== null;
  }

  /**
   * Un estado del núcleo. Con Azahar, el juego se para 0,5 s al guardarlo y 0,8 al volver; con mGBA, unos milisegundos, y
   * lo que se tarda en copiar lo que no repone (ADR 0074).
   */
  checkpoint(): { back(): boolean } | null {
    const state = this.core.serialize();
    if (!state) return null;
    const putBack = this.access.keepOutside?.();
    return {
      back: () => {
        this.changed();
        if (!this.core.unserialize(state)) return false;
        putBack?.();
        return true;
      },
    };
  }

  zones(): MemoryPart[] {
    return this.access.zones();
  }

  changed(): void {
    this.shared.clear();
  }
}
