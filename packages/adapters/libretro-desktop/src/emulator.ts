import type { AvInfo, Emulator, InputState, Locale, Memory, MemoryPart, MemoryPiece, MemoryRegion, VideoFrame } from '@ss-link/core';
import type { MemoryView } from '@ss-link/core';
import type { ConsoleClock } from './core-clock';
import { CoreOptions } from './core-options';
import { type CoreProfile, MELONDS } from './core-profiles';
import type { GameMemory } from './game-memory';
import type { GameSave } from './game-save';
import { HiddenGl, type HardwareRender } from './hidden-gl';
import { LibretroCore } from './libretro';
import { ANALOG, DEVICE_ANALOG, DEVICE_JOYPAD, DEVICE_POINTER, POINTER } from './libretro-types';
import { seal, unseal } from './state-seal';

/** Valor de entrada que pide el núcleo libretro, a partir del estado de los mandos. */
export function inputValue(state: InputState, port: number, device: number, index: number, id: number): number {
  if (port !== 0) return 0;
  if (device === DEVICE_JOYPAD) return (state.buttons >> id) & 1;
  if (device === DEVICE_ANALOG && index === ANALOG.LEFT) {
    if (id === ANALOG.X) return state.stick?.x ?? 0;
    if (id === ANALOG.Y) return state.stick?.y ?? 0;
  }
  if (device === DEVICE_POINTER) {
    if (id === POINTER.X) return state.pointer.x;
    if (id === POINTER.Y) return state.pointer.y;
    if (id === POINTER.PRESSED) return state.pointer.pressed ? 1 : 0;
  }
  return 0;
}

export interface VideoOptions {
  /** Cuántas veces la resolución de la consola: un entero. Con 1, por software. Se fija para todo el proceso (ADR 0070). */
  resolution?: number;
  /** Abre el contexto de OpenGL, o lanza un error si este equipo no puede. */
  openGl?: () => HardwareRender;
}

export interface EmulatorOptions extends VideoOptions {
  /** El idioma de lo que lee el jugador (ADR 0075). Sin él, español. */
  locale?: Locale;
}

/** Null si no hace falta OpenGL, el núcleo no lo usa o este equipo no puede: entonces, a la resolución de la consola. */
function hardwareFor({ upscaling }: CoreProfile, { resolution = 1, openGl = () => new HiddenGl() }: VideoOptions): HardwareRender | null {
  if (resolution === 1 || upscaling !== 'our-gl') return null;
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
 * Solo se lee y se escribe la región principal del sistema. Lo que cambia de un núcleo a otro está en su `CoreProfile`.
 */
export class LibretroEmulator implements Emulator, Memory {
  private readonly core: LibretroCore;
  private readonly hardware: HardwareRender | null;
  private readonly clock: ConsoleClock;
  private readonly memory: GameMemory | null;
  private readonly save: GameSave;
  /** No está si el núcleo no sabe hacerlo. */
  readonly setSoundSlowdown?: (slowdown: number) => boolean;
  private input: InputState = { buttons: 0, pointer: { x: 0, y: 0, pressed: false } };
  private videoCb: (f: VideoFrame) => void = () => {};
  private audioCb: (s: Int16Array) => void = () => {};
  private loaded = false;
  private alive = true;

  constructor(
    dllPath: string,
    dirs: { system: string; save: string },
    private readonly memoryMap: MemoryRegion[],
    private readonly options: EmulatorOptions = {},
    private readonly profile: CoreProfile = MELONDS,
  ) {
    this.hardware = hardwareFor(profile, options); // antes que el núcleo (ver hidden-gl.ts)
    this.core = new LibretroCore(
      dllPath,
      dirs,
      {
        video: (rgba, width, height) => this.videoCb({ rgba, width, height }),
        audio: (samples) => this.audioCb(samples),
        input: (port, device, index, id) => inputValue(this.input, port, device, index, id),
      },
      new CoreOptions(profile.options(this.resolutionWith(!!this.hardware))),
      this.hardware,
      options.locale,
    );
    this.clock = profile.clock(this.core);
    this.memory = memoryMap[0] ? profile.memory(this.core, memoryMap[0]) : null;
    this.save = profile.save(this.core, dirs.save);
    this.setSoundSlowdown = profile.soundSlowdown?.(this.core);
  }

  /** Cuántas veces la resolución de la consola tiene la imagen de verdad: 1 si este equipo o el núcleo no pueden con la pedida. Vale con el juego cargado. */
  get resolution(): number {
    return this.resolutionWith(!!this.hardware?.active);
  }

  /** ¿Sabe este núcleo dibujar a más resolución que la consola? Que este equipo pueda es otra cosa: lo dice `resolution`. */
  get canUpscale(): boolean {
    return this.profile.upscaling !== 'none';
  }

  private resolutionWith(ourGl: boolean): number {
    const { upscaling } = this.profile;
    return upscaling === 'own' || (upscaling === 'our-gl' && ourGl) ? (this.options.resolution ?? 1) : 1;
  }

  /** Nombre y versión del núcleo («melonDS DS 1.4.0»): va en cada estado de guardado, para diagnosticar. */
  coreVersion(): string {
    const { name, version } = this.core.systemInfo();
    return `${name} ${version}`;
  }

  /** Una partida de esta ROM que el núcleo dejó en otro sitio (#588), o null. Antes de `load`, y solo si no hay otra. */
  misplacedSave(romPath: string): Uint8Array | null {
    return this.save.misplaced?.(romPath) ?? null;
  }

  load(rom: Uint8Array | null, path: string): AvInfo {
    if (!this.alive) throw new Error('El emulador ya se descargó: cada ROM necesita un proceso nuevo');
    this.save.start(path);
    const av = this.core.loadGame(path, rom ?? undefined, this.options.locale);
    this.loaded = true;
    return av;
  }

  runFrame(draw = true): void {
    if (!this.loaded) return;
    this.clock.update();
    this.core.runFrame(draw);
    this.save.advanced();
    this.memory?.changed();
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
    return this.loaded ? this.save.read() : null;
  }

  writeSaveRam(data: Uint8Array): boolean {
    return this.loaded ? this.save.write(data) : false;
  }

  /** El estado del núcleo, con la partida si él no la repone, y sellado: melonDS no comprueba lo que se le da a cargar. */
  saveState(): Uint8Array | null {
    const state = this.loaded ? this.core.serialize() : null;
    return state && seal(this.save.addToState?.(state) ?? state);
  }

  /** Un estado dañado no llega al núcleo, que podría aceptarlo o quedarse colgado. */
  loadState(data: Uint8Array): boolean {
    const whole = this.loaded ? unseal(data) : null;
    if (!whole) return false;
    const parts = this.save.fromState ? this.save.fromState(whole) : { state: whole, restore: () => true };
    if (!parts) return false;
    this.memory?.changed();
    return this.core.unserialize(parts.state) && parts.restore();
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
    return this.region(name)?.read(part) ?? null;
  }

  write(name: string, address: number, bytes: Uint8Array): boolean {
    return this.region(name)?.write(address, bytes) ?? false;
  }

  writeCode(name: string, pieces: readonly MemoryPiece[]): boolean {
    return this.region(name)?.writeCode(pieces) ?? false;
  }

  checkpoint(): { back(): boolean } | null {
    return this.loaded ? (this.memory?.checkpoint() ?? null) : null;
  }

  /** Lo que el juego tiene en uso ahora mismo, para volcarlo: en una consola con huecos, la región entera no se puede leer. */
  zones(): MemoryPart[] {
    return this.loaded ? (this.memory?.zones() ?? []) : [];
  }

  /** La memoria del juego, si está cargado y la región se llama así. */
  private region(name: string): GameMemory | null {
    return this.loaded && this.memoryMap[0]?.name === name ? this.memory : null;
  }

  unload(): void {
    if (!this.alive) return;
    this.alive = false;
    this.loaded = false;
    this.memory?.changed();
    this.core.unload();
    this.clock.release();
  }
}
