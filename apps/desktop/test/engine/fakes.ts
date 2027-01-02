// Dobles de prueba del motor: un emulador y un almacenamiento de mentira, y un EngineHost que se mueve a mano.
import {
  MemoryView,
  romBytes,
  type AvInfo,
  type Emulator,
  type FeaturePlugin,
  type InputState,
  type Locale,
  type Memory,
  type Plugins,
  type Storage,
  type SystemPlugin,
  type VideoFrame,
} from '@ss-link/core';
import { gen4Engine } from '@ss-link/engine-pokemon-gen4';
import { pokemonFamily } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { EngineHost } from '../../src/engine/host';
import type { FromEngine } from '../../src/engine/protocol';

export const PATH = 'F:\\Descargas\\juego.nds';

const MAIN = { name: 'main', base: 0x02000000, size: 0x1000 };

export class FakeEmulator implements Emulator, Memory {
  frames = 0;
  inputs: InputState[] = [];
  written: Uint8Array[] = [];
  save = new Uint8Array(8);
  unloaded = false;
  /** Lo que pasa mientras se emula un fotograma (p. ej. que corra el reloj). */
  onRun: () => void = () => {};
  private video: (f: VideoFrame) => void = () => {};
  /** La ROM que le han dado, tal como estaba en ese momento. */
  rom: Uint8Array | null = null;
  /** El archivo que le han dicho que cargue. */
  path: string | null = null;
  sampleRate = 32768;
  samplesPerFrame = 547;
  /** Solo si el emulador sabe frenar el sonido. */
  setSoundSlowdown?: (slowdown: number) => boolean;
  load(rom: Uint8Array | null, path: string): AvInfo {
    this.rom = rom && rom.slice();
    this.path = path;
    return { fps: 60, sampleRate: this.sampleRate, width: 256, height: 384 };
  }
  /** La última imagen que ha dado. */
  image: ArrayBuffer | null = null;
  /** Los fotogramas en los que el juego no enseña nada nuevo: no llega imagen, aunque se pida. */
  repeats: (frame: number) => boolean = () => false;
  /** Los fotogramas que se han pedido con imagen. */
  drawn: number[] = [];
  runFrame(draw = true) {
    this.frames++;
    this.onRun();
    this.audio(new Int16Array(this.samplesPerFrame * 2).fill(1000)); // lo que suena en un fotograma
    if (!draw) return;
    this.drawn.push(this.frames);
    if (this.repeats(this.frames)) return;
    const rgba = new Uint8ClampedArray([this.frames, 0, 0, 255]);
    this.image = rgba.buffer;
    this.video({ rgba, width: 1, height: 1 });
  }
  setInput(s: InputState) {
    this.inputs.push(s);
  }
  onVideo(cb: (f: VideoFrame) => void) {
    this.video = cb;
  }
  private audio: (s: Int16Array) => void = () => {};
  onAudio(cb: (s: Int16Array) => void) {
    this.audio = cb;
  }
  saveRam() {
    return this.save.slice();
  }
  writeSaveRam(d: Uint8Array) {
    this.written.push(d.slice());
    this.save.set(d.subarray(0, this.save.length));
    return true;
  }
  /** Si false, no da estados (como el núcleo en su pantalla de error). */
  givesStates = true;
  /** Si true, rechaza el siguiente estado que le den. */
  rejectsNextState = false;
  /** Al rechazarlo, lo ha cargado a medias: el juego queda roto. */
  halfLoadsOnReject = false;
  /** Un estado es el fotograma y la memoria de guardado de ese momento: al cargarlo vuelven los dos, como en melonDS. */
  saveState() {
    if (!this.givesStates) return null;
    const state = new Uint8Array(4 + this.save.length);
    new DataView(state.buffer).setUint32(0, this.frames, true);
    state.set(this.save, 4);
    return state;
  }
  loadState(d: Uint8Array) {
    if (this.rejectsNextState) {
      this.rejectsNextState = false;
      if (this.halfLoadsOnReject) this.frames = -1;
      return false;
    }
    if (d.length !== 4 + this.save.length) return false;
    this.frames = new DataView(d.buffer, d.byteOffset).getUint32(0, true);
    this.save.set(d.subarray(4));
    return true;
  }
  /** Lo escrito en la memoria de la consola: [región, dirección, bytes]. */
  pokes: [string, number, Uint8Array][] = [];
  writeCode(): boolean {
    return false;
  }
  checkpoint() {
    return null;
  }

  write(region: string, address: number, bytes: Uint8Array) {
    this.pokes.push([region, address, bytes.slice()]);
    return true;
  }
  /** La hora en la que se ha dejado la consola; null: la del PC. */
  fixedHour: number | null = null;
  setClockHour(hour: number | null) {
    this.fixedHour = hour;
  }
  regions() {
    return [MAIN];
  }
  read() {
    return new MemoryView(MAIN, new Uint8Array(MAIN.size));
  }
  unload() {
    this.unloaded = true;
  }
}

export class FakeStorage implements Storage {
  data = new Map<string, Uint8Array>();
  puts: string[] = [];
  async get(key: string) {
    return this.data.get(key) ?? null;
  }
  /** Cuándo se guardó cada clave en una sesión anterior. */
  dates = new Map<string, number>();
  async savedAt(key: string) {
    return this.dates.get(key) ?? null;
  }
  async put(key: string, d: Uint8Array) {
    this.puts.push(key);
    this.data.set(key, d.slice());
  }
}

export function romWithCode(code: string): Uint8Array {
  const rom = new Uint8Array(0x200);
  rom.set(
    [...'POKEMON SS'].map((c) => c.charCodeAt(0)),
    0,
  );
  rom.set(
    [...code].map((c) => c.charCodeAt(0)),
    0x0c,
  );
  return rom;
}

export function setup(
  opts: {
    rom?: Uint8Array;
    features?: FeaturePlugin[];
    system?: Partial<SystemPlugin>;
    engines?: Plugins['engines'];
    coreVersion?: string;
    resolution?: () => { wanted: number; shown: number } | null;
    probe?: () => unknown;
    misplacedSave?: (romPath: string) => Uint8Array | null;
    locale?: Locale;
  } = {},
) {
  let scheduled = 0;
  const emulator = new FakeEmulator();
  const storage = new FakeStorage();
  const posted: FromEngine[] = [];
  /** Lo que ha contado para las estadísticas. */
  const problems: unknown[][] = [];
  /** Las veces que se ha leído la ROM entera. */
  let wholeReads = 0;
  let now = 0;
  const plugins: Plugins = {
    systems: [{ ...ndsSystem, ...opts.system }],
    families: [pokemonFamily],
    engines: opts.engines ?? [gen4Engine],
    features: opts.features ?? [],
  };
  const host = new EngineHost({
    emulator,
    storage,
    plugins,
    post: (m) => posted.push(m),
    readRom: async () => (wholeReads++, opts.rom ?? romWithCode('IPGS')),
    romFile: () => romBytes(opts.rom ?? romWithCode('IPGS')),
    coreVersion: opts.coreVersion,
    resolution: opts.resolution,
    locale: opts.locale ?? 'es',
    probe: opts.probe,
    misplacedSave: opts.misplacedSave,
    problem: (...args) => void problems.push(args),
    now: () => now,
    schedule: () => (scheduled++, () => {}), // el bucle se mueve a mano con step()
  });
  const advance = (ms: number) => ((now += ms), host.step());
  return {
    host,
    emulator,
    storage,
    posted,
    problems,
    advance,
    scheduled: () => scheduled,
    wholeReads: () => wholeReads,
    clock: () => now,
    /** Pasa el tiempo sin que el motor tenga turno. */
    pass: (ms: number) => void (now += ms),
    /** Emular un fotograma tarda `ms` de reloj. */
    frameCosts: (ms: number) => (emulator.onRun = () => (now += ms)),
    /** Mueve el motor como el bucle real (cada 4 ms, o enseguida si lo pide) durante `ms`, con una ventana que confirma cada fotograma al momento. */
    run: async (ms: number) => {
      let again = false;
      for (const end = now + ms; now < end;) {
        again = advance(again ? 0 : 4);
        await host.handle({ t: 'frame-ack' });
      }
    },
  };
}
