import { readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { AvInfo, LibretroCore } from '../core/libretro';
import { MEMORY_SAVE_RAM, MEMORY_SYSTEM_RAM } from '../core/libretro-types';
import { SaveFile } from '../core/savefile';
import { Audio } from './audio';
import { Input } from './input';
import { Video } from './video';

const MAX_CATCH_UP = 3;
const SAVE_EVERY_FRAMES = 300;

export interface EmulatorPaths {
  dll: string;
  system: string;
  saves: string;
}

/** Ejecuta el núcleo al ritmo de la DS y conecta imagen, sonido, controles y guardado. */
export class Emulator {
  private core: LibretroCore | null = null;
  private av: AvInfo | null = null;
  private save: SaveFile | null = null;
  private rom: Uint8Array | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private frames = 0;
  private readonly listeners: (() => void)[] = [];
  private readonly audio = new Audio();
  private readonly video: Video;

  constructor(canvas: HTMLCanvasElement, private readonly input: Input, private readonly paths: EmulatorPaths) {
    this.video = new Video(canvas);
  }

  async start(romPath: string): Promise<void> {
    this.stop();
    this.core = new LibretroCore(this.paths.dll, { system: this.paths.system, save: this.paths.saves }, {
      video: (rgba, w, h) => this.video.draw(rgba, w, h),
      audio: (s) => this.audio.push(s),
      input: (p, d, i, id) => this.input.state(p, d, i, id),
    });
    this.av = this.core.loadGame(romPath);
    this.rom = readFileSync(romPath);

    const saveMem = this.core.memory(MEMORY_SAVE_RAM);
    if (saveMem) {
      this.save = new SaveFile(join(this.paths.saves, `${basename(romPath, extname(romPath))}.sav`));
      if (this.save.restoreInto(saveMem)) this.core.writeMemory(MEMORY_SAVE_RAM, saveMem);
    }

    this.audio.start(this.av.sampleRate);
    this.last = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    const saveMem = this.core?.memory(MEMORY_SAVE_RAM);
    if (this.save && saveMem) this.save.flush(saveMem);
    this.core?.unload();
    this.audio.stop();
    Object.assign(this, { core: null, av: null, save: null, rom: null, frames: 0 });
  }

  ram(): Uint8Array | null {
    return this.core?.memory(MEMORY_SYSTEM_RAM) ?? null;
  }

  romBytes(): Uint8Array | null {
    return this.rom;
  }

  onFrame(cb: () => void): void {
    this.listeners.push(cb);
  }

  private tick(t: number): void {
    if (!this.core || !this.av) return;
    const frameMs = 1000 / this.av.fps;
    this.acc += t - this.last;
    this.last = t;
    let n = 0;
    while (this.acc >= frameMs && n < MAX_CATCH_UP) {
      this.core.runFrame();
      this.acc -= frameMs;
      n++;
      this.frames++;
      if (this.frames % SAVE_EVERY_FRAMES === 0) this.flushSave();
      for (const cb of this.listeners) cb();
    }
    if (n === MAX_CATCH_UP) this.acc = 0; // la máquina va lenta: no acumular retraso
    this.raf = requestAnimationFrame((t2) => this.tick(t2));
  }

  private flushSave(): void {
    const mem = this.core?.memory(MEMORY_SAVE_RAM);
    if (this.save && mem) this.save.flushIfChanged(mem);
  }
}
