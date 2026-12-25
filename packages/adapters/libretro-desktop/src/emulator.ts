import type { AvInfo, Emulator, InputState, Memory, MemoryPart, MemoryPiece, MemoryRegion, VideoFrame } from '@ss-link/core';
import { MemoryView } from '@ss-link/core';
import { CoreClock, msvcrtZone, SYNCED_CLOCK } from './core-clock';
import { CoreOptions } from './core-options';
import { HiddenGl, type HardwareRender } from './hidden-gl';
import { LibretroCore } from './libretro';
import { DEVICE_JOYPAD, DEVICE_POINTER, MEMORY_SAVE_RAM, MEMORY_SYSTEM_RAM, POINTER } from './libretro-types';
import { seal, unseal } from './state-seal';

/** Valor de entrada que pide el núcleo libretro, a partir del estado de los mandos. */
export function inputValue(state: InputState, port: number, device: number, id: number): number {
  if (port !== 0) return 0;
  if (device === DEVICE_JOYPAD) return (state.buttons >> id) & 1;
  if (device === DEVICE_POINTER) {
    if (id === POINTER.X) return state.pointer.x;
    if (id === POINTER.Y) return state.pointer.y;
    if (id === POINTER.PRESSED) return state.pointer.pressed ? 1 : 0;
  }
  return 0;
}

/** Dónde caen dentro de la región `length` bytes, o null si no cabe entera. */
export function offsetInRegion(region: MemoryRegion, address: number, length: number): number | null {
  const offset = address - region.base;
  return Number.isInteger(offset) && offset >= 0 && offset + length <= region.size ? offset : null;
}

export interface VideoOptions {
  /** Cuántas veces la resolución de la consola: un entero. Con 1, por software. Se fija para todo el proceso (ADR 0070). */
  resolution?: number;
  /** Abre el contexto de OpenGL, o lanza un error si este equipo no puede. */
  openGl?: () => HardwareRender;
}

/** Null, y el juego se dibuja por software, si no hace falta OpenGL o este equipo no puede. */
function hardwareFor({ resolution = 1, openGl = () => new HiddenGl() }: VideoOptions): HardwareRender | null {
  if (resolution === 1) return null;
  try {
    return openGl();
  } catch (err) {
    console.warn('Este equipo no puede dibujar a más resolución; se usa la de la consola:', err);
    return null;
  }
}

/**
 * Puertos Emulator y Memory sobre un núcleo libretro de escritorio (DLL con koffi).
 * Un proceso, una ROM (ADR 0005): tras `unload()` no se vuelve a cargar.
 * Solo se lee y se escribe la región principal del sistema (`retro_get_memory_data(SYSTEM_RAM)`).
 */
export class LibretroEmulator implements Emulator, Memory {
  private readonly core: LibretroCore;
  private readonly hardware: HardwareRender | null;
  private readonly clock = new CoreClock(msvcrtZone());
  private input: InputState = { buttons: 0, pointer: { x: 0, y: 0, pressed: false } };
  private videoCb: (f: VideoFrame) => void = () => {};
  private audioCb: (s: Int16Array) => void = () => {};
  private loaded = false;
  /**
   * La última copia de la región entera, mientras el juego no cambie: varias funcionalidades la leen en el mismo
   * fotograma, y son 4 MB cada vez. Todo lo que cambie la memoria del juego tiene que soltarla.
   */
  private whole: MemoryView | null = null;
  private alive = true;

  constructor(
    dllPath: string,
    dirs: { system: string; save: string },
    private readonly memoryMap: MemoryRegion[],
    private readonly video: VideoOptions = {},
  ) {
    this.hardware = hardwareFor(video); // antes que el núcleo (ver hidden-gl.ts)
    const drawing: Record<string, string> = this.hardware ? { melonds_render_mode: 'compute', melonds_opengl_resolution: String(video.resolution) } : {};
    this.core = new LibretroCore(dllPath, dirs, {
      video: (rgba, width, height) => this.videoCb({ rgba, width, height }),
      audio: (samples) => this.audioCb(samples),
      input: (port, device, _index, id) => inputValue(this.input, port, device, id),
    }, new CoreOptions({ ...SYNCED_CLOCK, ...drawing }), this.hardware);
  }

  /** Cuántas veces la resolución de la consola tiene la imagen de verdad: 1 si este equipo no puede con la pedida. Vale con el juego cargado. */
  get resolution(): number {
    return this.hardware?.active ? (this.video.resolution ?? 1) : 1;
  }

  /** Nombre y versión del núcleo («melonDS DS 1.4.0»): va en cada estado de guardado, para diagnosticar. */
  coreVersion(): string {
    const { name, version } = this.core.systemInfo();
    return `${name} ${version}`;
  }

  load(rom: Uint8Array, path: string): AvInfo {
    if (!this.alive) throw new Error('El emulador ya se descargó: cada ROM necesita un proceso nuevo');
    const av = this.core.loadGame(path, rom);
    this.loaded = true;
    return av;
  }

  runFrame(draw = true): void {
    if (!this.loaded) return;
    this.clock.update();
    this.core.runFrame(draw);
    this.whole = null;
  }

  setInput(state: InputState): void {
    this.input = state;
  }

  onVideo(cb: (frame: VideoFrame) => void): void {
    this.videoCb = cb;
  }

  onAudio(cb: (samples: Int16Array) => void): void {
    this.audioCb = cb;
  }

  saveRam(): Uint8Array | null {
    return this.loaded ? this.core.memory(MEMORY_SAVE_RAM) : null;
  }

  writeSaveRam(data: Uint8Array): boolean {
    return this.loaded ? this.core.writeMemory(MEMORY_SAVE_RAM, data) : false;
  }

  /** El estado del núcleo, sellado: melonDS no comprueba lo que se le da a cargar. */
  saveState(): Uint8Array | null {
    const state = this.loaded ? this.core.serialize() : null;
    return state && seal(state);
  }

  /** Un estado dañado no llega al núcleo, que podría aceptarlo o quedarse colgado. */
  loadState(data: Uint8Array): boolean {
    const state = this.loaded ? unseal(data) : null;
    return state !== null && this.restore(state);
  }

  setClockHour(hour: number | null): void {
    this.clock.setHour(hour);
  }

  clockHour(): number {
    return this.clock.currentHour();
  }

  regions(): MemoryRegion[] {
    return this.memoryMap;
  }

  read(name: string, part?: MemoryPart): MemoryView | null {
    const region = this.memoryMap[0];
    if (!this.loaded || !region || region.name !== name) return null;
    if (!part) {
      if (!this.whole) {
        const bytes = this.core.memory(MEMORY_SYSTEM_RAM);
        this.whole = bytes && new MemoryView(region, bytes);
      }
      return this.whole;
    }
    const offset = offsetInRegion(region, part.address, part.length);
    const bytes = offset === null ? null : this.core.memory(MEMORY_SYSTEM_RAM, { offset, length: part.length });
    return bytes ? new MemoryView({ name, base: part.address, size: part.length }, bytes) : null;
  }

  write(name: string, address: number, bytes: Uint8Array): boolean {
    const region = this.memoryMap[0];
    if (!this.loaded || !region || region.name !== name) return false;
    const offset = offsetInRegion(region, address, bytes.length);
    if (offset === null) return false;
    this.whole = null; // no se cambia: quien ya la tenga conserva lo que leyó
    return this.core.writeMemory(MEMORY_SYSTEM_RAM, bytes, offset);
  }

  /**
   * melonDS traduce el código del juego y guarda la traducción. Escribir desde fuera no la tira, pero cargar un estado sí:
   * se escribe, se guarda un estado y se vuelve a él al momento (unos 55 ms).
   */
  writeCode(name: string, pieces: readonly MemoryPiece[]): boolean {
    const before: MemoryPiece[] = [];
    for (const { address, bytes } of pieces) {
      const now = this.read(name, { address, length: bytes.length });
      if (!now) return false;
      before.push({ address, bytes: now.raw });
    }
    for (const { address, bytes } of pieces) this.write(name, address, bytes);
    const state = this.core.serialize();
    if (state && this.restore(state)) return true;
    for (const { address, bytes } of before.reverse()) this.write(name, address, bytes);
    return false;
  }

  checkpoint(): { back(): boolean } | null {
    const state = this.loaded ? this.core.serialize() : null;
    return state && { back: () => this.restore(state) };
  }

  private restore(state: Uint8Array): boolean {
    this.whole = null;
    return this.core.unserialize(state);
  }

  unload(): void {
    if (!this.alive) return;
    this.alive = false;
    this.loaded = false;
    this.whole = null;
    this.core.unload();
    this.clock.release();
  }
}
