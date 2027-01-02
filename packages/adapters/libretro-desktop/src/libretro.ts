import { mkdirSync, readFileSync } from 'node:fs';
import type { Locale } from '@ss-link/core';
import koffi from 'koffi';
import { CoreOptions } from './core-options';
import type { HardwareRender } from './hidden-gl';
import { AUDIO_VIDEO, ENV, MEMORY_SYSTEM_RAM, PIXEL_FORMAT } from './libretro-types';
import { blocked, refusal } from './cannot-load';
import { type MappedZone, readMemoryMap } from './memory-map';

export interface CoreCallbacks {
  video(rgba: Uint8ClampedArray<ArrayBuffer>, width: number, height: number): void;
  /** Muestras estéreo intercaladas (L, R, L, R...). */
  audio(samples: Int16Array): void;
  input(port: number, device: number, index: number, id: number): number;
}

export interface AvInfo {
  fps: number;
  sampleRate: number;
  width: number;
  height: number;
}

// Tipos C compartidos por todas las instancias (koffi no permite declarar dos veces el mismo nombre).
const T = (() => {
  const SystemInfo = koffi.struct('retro_system_info', {
    library_name: 'const char *',
    library_version: 'const char *',
    valid_extensions: 'const char *',
    need_fullpath: 'bool',
    block_extract: 'bool',
  });
  const GameInfo = koffi.struct('retro_game_info', {
    path: 'const char *',
    data: 'void *',
    size: 'size_t',
    meta: 'const char *',
  });
  const Geometry = koffi.struct('retro_game_geometry', {
    base_width: 'unsigned int',
    base_height: 'unsigned int',
    max_width: 'unsigned int',
    max_height: 'unsigned int',
    aspect_ratio: 'float',
  });
  const Timing = koffi.struct('retro_system_timing', { fps: 'double', sample_rate: 'double' });
  const AvInfoT = koffi.struct('retro_system_av_info', { geometry: Geometry, timing: Timing });
  return {
    SystemInfo,
    GameInfo,
    AvInfoT,
    Env: koffi.proto('bool retro_environment_t(unsigned int cmd, void *data)'),
    Video: koffi.proto('void retro_video_refresh_t(const void *data, unsigned int width, unsigned int height, size_t pitch)'),
    Sample: koffi.proto('void retro_audio_sample_t(int16_t left, int16_t right)'),
    Batch: koffi.proto('size_t retro_audio_sample_batch_t(const int16_t *data, size_t frames)'),
    Poll: koffi.proto('void retro_input_poll_t()'),
    State: koffi.proto('int16_t retro_input_state_t(unsigned int port, unsigned int device, unsigned int index, unsigned int id)'),
  };
})();

// Electron no permite vistas directas sobre memoria nativa (koffi.view): siempre se copia.
// Copiar 4 MiB tarda ~0,5 ms: quien lea en cada fotograma, que pida solo un trozo (ADR 0028).

// koffi no admite arrays de más de 64 Mi elementos: las copias grandes (la ROM, 128 MiB) van por trozos.
const CHUNK = 32 << 20;

/** Copia `len` bytes de memoria nativa a un Uint8Array de JavaScript. */
export function readNative(ptr: any, len: number, at = 0): Uint8Array<ArrayBuffer> {
  if (len <= CHUNK) return koffi.decode(ptr, at, koffi.array('uint8_t', len, 'Typed')) as Uint8Array<ArrayBuffer>;
  const out = new Uint8Array(len);
  for (let off = 0; off < len; off += CHUNK) {
    const n = Math.min(CHUNK, len - off);
    out.set(koffi.decode(ptr, at + off, koffi.array('uint8_t', n, 'Typed')) as Uint8Array, off);
  }
  return out;
}

let memcpy: ((to: Uint8Array, from: unknown, size: number) => unknown) | null = null;

/**
 * Llena un búfer de JavaScript que ya existe con memoria nativa. A triple resolución tarda un tercio que `readNative`, que
 * crea otro cada vez. Nunca dentro de una llamada del núcleo a JavaScript (ver hidden-gl.ts).
 */
export function copyNative(ptr: any, into: Uint8Array): void {
  memcpy ??= koffi.load('msvcrt.dll').func('void *memcpy(_Out_ uint8_t *to, const void *from, size_t size)');
  memcpy(into, ptr, into.length);
}

/** Copia bytes de JavaScript a memoria nativa. */
export function writeNative(ptr: any, bytes: Uint8Array, at = 0): void {
  for (let off = 0; off < bytes.length; off += CHUNK) {
    const part = bytes.subarray(off, Math.min(off + CHUNK, bytes.length));
    koffi.encode(ptr, at + off, koffi.array('uint8_t', part.length), part);
  }
}

/** Cadena C persistente (no la libera el recolector mientras viva el núcleo). */
function cString(s: string): any {
  const bytes = Buffer.from(s + '\0', 'utf8');
  const mem = koffi.alloc('uint8_t', bytes.length);
  writeNative(mem, bytes);
  return mem;
}

function openDll(path: string, locale: Locale) {
  try {
    return koffi.load(path);
  } catch (err) {
    throw blocked(path, err, locale);
  }
}

/** Anfitrión libretro: carga la DLL del núcleo, le da los callbacks y expone una API pequeña. */
export class LibretroCore {
  private readonly fn: Record<string, (...args: any[]) => any>;
  /** Una función de la DLL por su declaración en C: las que un núcleo propio añade a las de libretro. */
  readonly func: (declaration: string) => (...args: any[]) => any;
  private readonly registered: bigint[] = [];
  private readonly systemDir: any;
  private readonly saveDir: any;
  private pixelFormat: number = 0; // 0RGB1555 por defecto; el núcleo suele pedir XRGB8888
  private frame: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(0);
  private drawing = true;
  private silent = false;
  /** Con OpenGL, tras cargar el juego y hasta el primer fotograma: ver `wake`. */
  private asleep = false;
  /** Lo que mide la imagen que el núcleo acaba de dar y falta por leer. `data`: dónde está, o null si está en OpenGL. */
  private unread: { data: any; width: number; height: number } | null = null;
  /** Lo último que el núcleo ha querido decir al jugador. */
  private message: string | null = null;
  /** La memoria de la consola, si el núcleo la anuncia por trozos. Al descargarlo, ya no hay. */
  mapped: readonly MappedZone[] = [];
  private romMem: any = null;
  private loaded = false;
  private alive = true;

  constructor(
    dllPath: string,
    dirs: { system: string; save: string },
    private readonly cb: CoreCallbacks,
    readonly options = new CoreOptions(),
    /** Para que el núcleo dibuje con OpenGL (ADR 0070). Sin él, por software. */
    private readonly hardware: HardwareRender | null = null,
    /** El idioma del motivo si el núcleo no se abre, que lo lee el jugador (ADR 0075). */
    locale: Locale = 'es',
  ) {
    const lib = openDll(dllPath, locale);
    const f = (this.func = (decl: string) => lib.func(decl));
    this.fn = {
      setEnvironment: f('void retro_set_environment(retro_environment_t *cb)'),
      setVideo: f('void retro_set_video_refresh(retro_video_refresh_t *cb)'),
      setSample: f('void retro_set_audio_sample(retro_audio_sample_t *cb)'),
      setBatch: f('void retro_set_audio_sample_batch(retro_audio_sample_batch_t *cb)'),
      setPoll: f('void retro_set_input_poll(retro_input_poll_t *cb)'),
      setState: f('void retro_set_input_state(retro_input_state_t *cb)'),
      init: f('void retro_init()'),
      deinit: f('void retro_deinit()'),
      systemInfo: f('void retro_get_system_info(_Out_ retro_system_info *info)'),
      avInfo: f('void retro_get_system_av_info(_Out_ retro_system_av_info *info)'),
      loadGame: f('bool retro_load_game(const retro_game_info *game)'),
      unloadGame: f('void retro_unload_game()'),
      run: f('void retro_run()'),
      memData: f('void *retro_get_memory_data(unsigned int id)'),
      memSize: f('size_t retro_get_memory_size(unsigned int id)'),
      serializeSize: f('size_t retro_serialize_size()'),
      serialize: f('bool retro_serialize(void *data, size_t size)'),
      unserialize: f('bool retro_unserialize(const void *data, size_t size)'),
    };
    // Cores such as Azahar create their subfolder with a single-level mkdir and fall back to a global folder if save does not exist yet (#588).
    if (dirs.save) mkdirSync(dirs.save, { recursive: true });
    this.systemDir = cString(dirs.system);
    this.saveDir = cString(dirs.save);

    const reg = (fnc: (...args: any[]) => unknown, type: any) => {
      const p = koffi.register(fnc, koffi.pointer(type));
      this.registered.push(p);
      return p;
    };
    this.fn.setEnvironment(reg((cmd: number, data: any) => this.environment(cmd, data), T.Env));
    this.fn.init();
    this.fn.setVideo(reg((d: any, w: number, h: number, pitch: number) => this.video(d, w, h, Number(pitch)), T.Video));
    this.fn.setSample(reg((l: number, r: number) => this.audio(Int16Array.of(l, r)), T.Sample));
    this.fn.setBatch(
      reg((d: any, frames: number) => {
        const n = Number(frames);
        if (d && n > 0) this.audio(koffi.decode(d, koffi.array('int16_t', n * 2, 'Typed')) as Int16Array);
        return n;
      }, T.Batch),
    );
    this.fn.setPoll(reg(() => {}, T.Poll));
    this.fn.setState(reg((p: number, dev: number, i: number, id: number) => this.cb.input(p, dev, i, id) | 0, T.State));
  }

  systemInfo(): { name: string; version: string; needFullpath: boolean } {
    const info: any = {};
    this.fn.systemInfo(info);
    return { name: info.library_name, version: info.library_version, needFullpath: !!info.need_fullpath };
  }

  /** `locale`: el idioma del motivo si la ROM no carga, que lo lee el jugador (ADR 0075). */
  loadGame(romPath: string, data?: Uint8Array, locale: Locale = 'es'): AvInfo {
    const { needFullpath } = this.systemInfo();
    const game: any = { path: romPath, data: null, size: 0, meta: null };
    if (!needFullpath) {
      const rom = data ?? readFileSync(romPath);
      this.romMem = koffi.alloc('uint8_t', rom.length); // el núcleo puede leerla en sitio mientras dure la partida
      writeNative(this.romMem, rom);
      game.data = this.romMem;
      game.size = rom.length;
    }
    if (!this.fn.loadGame(game)) throw refusal(romPath, this.message, locale);
    this.loaded = true;
    const av: any = {};
    this.fn.avInfo(av);
    if (this.hardware?.active) {
      this.hardware.start(av.geometry.base_width, av.geometry.base_height);
      this.asleep = true;
    }
    return {
      fps: av.timing.fps,
      sampleRate: av.timing.sample_rate,
      width: av.geometry.base_width,
      height: av.geometry.base_height,
    };
  }

  /**
   * Con OpenGL, el núcleo no arranca la consola hasta el primer fotograma, y entonces borra su RAM y le da la partida al
   * cartucho. Quien vaya a tocar la consola antes necesita ese fotograma: se da aquí, sin imagen ni sonido. Nunca en
   * `loadGame`, ni al escribir la partida: el juego arrancaría sin ella. Este fotograma ve la hora del PC aunque se
   * haya elegido otra (`CoreClock`): el siguiente ya la corrige.
   */
  private wake(): void {
    if (!this.asleep) return;
    this.silent = true;
    try {
      this.runFrame(false);
    } finally {
      this.silent = false;
    }
  }

  /** Con `draw` a false no se prepara la imagen ni se avisa a `video`: el fotograma no se va a ver. */
  runFrame(draw = true): void {
    this.asleep = false;
    this.drawing = draw;
    this.fn.run();
    if (!this.unread) return;
    // Aquí y no en `video`: allí se está dentro de una llamada del núcleo (ver hidden-gl.ts).
    const { data, width, height } = this.unread;
    this.unread = null;
    this.cb.video(data ? this.copyPicture(data, width, height) : this.hardware!.read(width, height), width, height);
  }

  /** La imagen que el núcleo da ya como la quiere la ventana. */
  private copyPicture(data: any, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
    const frame = this.frameOf(width, height);
    copyNative(data, new Uint8Array(frame.buffer));
    return frame;
  }

  /** El búfer de la imagen: el mismo mientras no cambie de tamaño. */
  private frameOf(width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
    const need = width * height * 4;
    if (this.frame.length !== need) this.frame = new Uint8ClampedArray(need);
    return this.frame;
  }

  /** Copia de una zona de memoria del núcleo, o de un trozo. 0 = guardado, 2 = RAM principal. Null si no hay o no cabe. */
  memory(id: 0 | 2, part?: { offset: number; length: number }): Uint8Array | null {
    if (id === MEMORY_SYSTEM_RAM) this.wake();
    const ptr = this.fn.memData(id);
    const size = Number(this.fn.memSize(id));
    if (!ptr || !size) return null;
    if (!part) return readNative(ptr, size);
    return part.offset + part.length <= size ? readNative(ptr, part.length, part.offset) : null;
  }

  /** Escribe en una zona de memoria del núcleo, desde `offset`. Lo que no cabe se descarta. */
  writeMemory(id: 0 | 2, data: Uint8Array, offset = 0): boolean {
    if (id === MEMORY_SYSTEM_RAM) this.wake();
    const ptr = this.fn.memData(id);
    const size = Number(this.fn.memSize(id));
    if (!ptr || offset >= size) return false;
    writeNative(ptr, data.subarray(0, size - offset), offset);
    return true;
  }

  /** Estado de guardado del núcleo, o null si ahora no puede darlo. El tamaño se pide cada vez: solo vale con la ROM ya cargada. */
  serialize(): Uint8Array | null {
    if (!this.loaded) return null;
    this.wake();
    const size = Number(this.fn.serializeSize());
    if (!size) return null;
    const mem = koffi.alloc('uint8_t', size);
    try {
      return this.fn.serialize(mem, size) ? readNative(mem, size) : null;
    } finally {
      koffi.free(mem);
    }
  }

  /** Vuelve a un estado de `serialize`. False si el núcleo lo rechaza. */
  unserialize(data: Uint8Array): boolean {
    if (!this.loaded || data.length === 0) return false;
    this.wake();
    const mem = koffi.alloc('uint8_t', data.length);
    try {
      writeNative(mem, data);
      return !!this.fn.unserialize(mem, data.length);
    } finally {
      koffi.free(mem);
    }
  }

  unload(): void {
    if (!this.alive) return;
    this.hardware?.stop();
    if (this.loaded) this.fn.unloadGame();
    this.loaded = false;
    this.mapped = [];
    this.fn.deinit();
    this.hardware?.dispose();
    if (this.romMem) koffi.free(this.romMem); // la copia de la ROM (128 MiB) ya no la usa nadie
    this.romMem = null;
    for (const p of this.registered) koffi.unregister(p);
    this.alive = false;
  }

  private environment(cmd: number, data: any): boolean {
    switch (cmd & 0xffff) {
      case ENV.GET_CAN_DUPE:
        if (data) koffi.encode(data, 'bool', true);
        return !!data;
      case ENV.SET_MESSAGE: {
        const text = data && koffi.decode(data, 'void *');
        if (text) this.message = koffi.decode(text, 'char', -1);
        return !!text;
      }
      case ENV.GET_SYSTEM_DIRECTORY:
        if (data) koffi.encode(data, 'void *', this.systemDir);
        return !!data;
      case ENV.GET_SAVE_DIRECTORY:
        if (data) koffi.encode(data, 'void *', this.saveDir);
        return !!data;
      case ENV.SET_PIXEL_FORMAT: {
        const fmt = data ? koffi.decode(data, 'int') : -1;
        if (!Object.values<number>(PIXEL_FORMAT).includes(fmt)) return false;
        this.pixelFormat = fmt;
        return true;
      }
      case ENV.SET_VARIABLES:
        return this.options.announce(data);
      case ENV.SET_MEMORY_MAPS:
        this.mapped = readMemoryMap(data);
        return !!data;
      case ENV.GET_VARIABLE:
        return this.options.answer(data);
      case ENV.GET_AUDIO_VIDEO_ENABLE:
        // El sonido siempre; la imagen, solo si el fotograma se va a ver. El núcleo propio deja de dibujar el 2D (ADR 0032).
        if (data) koffi.encode(data, 'int', AUDIO_VIDEO.AUDIO | (this.drawing ? AUDIO_VIDEO.VIDEO : 0));
        return !!data;
      case ENV.SET_HW_RENDER:
        return this.hardware?.accept(data) ?? false;
      default:
        return false;
    }
  }

  private audio(samples: Int16Array): void {
    if (!this.silent) this.cb.audio(samples);
  }

  private video(data: any, width: number, height: number, pitch: number): void {
    if (!this.drawing) return; // copiarla y convertirla cuesta más de un 10 % del fotograma
    if (!data) return; // fotograma repetido: la pantalla mantiene el anterior
    const ours = this.pixelFormat === PIXEL_FORMAT.RGBA8888;
    if (ours || this.hardware?.active) {
      this.unread = { data: ours ? data : null, width, height };
      return;
    }
    const src = readNative(data, pitch * height);
    const out = this.frameOf(width, height);
    if (this.pixelFormat === PIXEL_FORMAT.XRGB8888) {
      // De cuatro en cuatro bytes: a triple resolución son 1,7 millones de píxeles por imagen.
      const from = new Uint32Array(src.buffer, src.byteOffset, (pitch * height) >> 2);
      const to = new Uint32Array(out.buffer);
      const stride = pitch >> 2;
      for (let y = 0; y < height; y++) {
        for (let s = y * stride, o = y * width, end = o + width; o < end; s++, o++) {
          const c = from[s];
          to[o] = 0xff000000 | (c & 0xff00) | ((c & 0xff) << 16) | ((c >>> 16) & 0xff);
        }
      }
    } else {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const s = y * pitch + x * 2;
          const v = src[s] | (src[s + 1] << 8);
          const rgb565 = this.pixelFormat === PIXEL_FORMAT.RGB565;
          const r = rgb565 ? (v >> 11) & 0x1f : (v >> 10) & 0x1f;
          const g = rgb565 ? ((v >> 5) & 0x3f) << 2 : ((v >> 5) & 0x1f) << 3;
          const b = v & 0x1f;
          const o = (y * width + x) * 4;
          out[o] = r << 3;
          out[o + 1] = g;
          out[o + 2] = b << 3;
          out[o + 3] = 255;
        }
      }
    }
    this.cb.video(out, width, height);
  }
}
