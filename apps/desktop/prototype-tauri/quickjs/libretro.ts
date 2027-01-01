// PROTOTIPO (#544). La misma clase que packages/adapters/libretro-desktop/src/libretro.ts, con el anfitrión en Rust.
// Es lo único del emulador que cambia: lo de encima (emulator.ts, game-memory.ts, los perfiles) es el código de siempre.
import type { Locale } from '@ss-link/core';
import { blocked, refusal } from '../../../../packages/adapters/libretro-desktop/src/cannot-load';
import type { HardwareRender } from '../../../../packages/adapters/libretro-desktop/src/hidden-gl';
import type { AvInfo, CoreCallbacks } from '../../../../packages/adapters/libretro-desktop/src/libretro';
import type { CoreOptions } from '../../../../packages/adapters/libretro-desktop/src/core-options';
import type { MappedZone } from '../../../../packages/adapters/libretro-desktop/src/memory-map';
import { native } from './globals';
export type { AvInfo, CoreCallbacks };

/** La imagen no pasa por JavaScript: va de Rust a la ventana. Aquí solo hay esta marca, que sigue el camino de siempre. */
export const FRAME = { frame: 'en Rust' } as unknown as ArrayBuffer;
const picture = { slice: () => ({ buffer: FRAME }) } as unknown as Uint8ClampedArray<ArrayBuffer>;
/** Los tests (vitest.ts) y los programas de prueba (tools/rust) sí quieren la imagen: comparan colores y hacen capturas. */
const image = () => ((globalThis as { __pixels?: boolean }).__pixels ? new Uint8ClampedArray(native.frame()) : picture);
const no = () => {
  throw new Error('Esto no está en el prototipo del motor en Rust');
};
const outside = () => {
  throw new Error('Fuera de la memoria que anuncia el núcleo');
};
/** Aquí un puntero es el número de su trozo (`mapped`): la memoria no sale de Rust. */
export const readNative = (zone: number, length: number, at = 0): Uint8Array => native.readZone(zone, at, length) ?? outside();
export const writeNative = (zone: number, bytes: Uint8Array, at = 0): void => {
  if (!native.writeZone(zone, at, bytes)) outside();
};

export class LibretroCore {
  /** Las funciones de nuestro Azahar, por su declaración en C. Las de otros núcleos no están. */
  readonly func = (declaration: string): ((...a: any[]) => any) => {
    const name = /(\w+)\(/.exec(declaration)?.[1] ?? '';
    const own: Record<string, (...a: any[]) => any> = {
      sslink_read: (address, out) => {
        const b = native.gameRead(address, out.length);
        if (b) out.set(b);
        return !!b;
      },
      sslink_write: (address, bytes) => native.gameWrite(address, bytes),
      sslink_regions: (out, max) => {
        const all = native.gameRegions(max);
        out.set(all);
        return all.length / 2;
      },
      sslink_set_clock: (ms) => native.setClock(ms),
      sslink_set_sound_slowdown: (times) => native.setSoundSlowdown(times),
    };
    return own[name] ?? no;
  };
  private frames = 0;
  /** Como `mapped` en libretro.ts. Se pide una vez por fotograma: se lee cientos de veces por segundo, y casi nunca cambia. */
  private zones: MappedZone[] | null = null;
  get mapped(): readonly MappedZone[] {
    if (!this.zones) {
      const all = native.zones();
      this.zones = Array.from({ length: all.length / 2 }, (_, i) => ({ address: all[i * 2], length: all[i * 2 + 1], ptr: i, at: 0 }));
    }
    return this.zones;
  }
  private readonly info: { name: string; version: string; needFullpath: boolean };
  constructor(
    dll: string,
    dirs: { system: string; save: string },
    private readonly cb: CoreCallbacks,
    options?: CoreOptions,
    /** Se abre antes que el núcleo (hidden-gl.ts), y desde ahí Rust ya se entiende solo con él. */
    _hardware: HardwareRender | null = null,
    locale: Locale = 'es',
  ) {
    const chosen = (options as unknown as { chosen: Record<string, string> } | undefined)?.chosen ?? {};
    try {
      this.info = JSON.parse(native.open(dll, dirs.system, dirs.save, Object.entries(chosen).flat()));
    } catch (err) {
      throw blocked(dll, err, locale);
    }
  }
  systemInfo() {
    return this.info;
  }
  loadGame(path: string, data?: Uint8Array, locale: Locale = 'es'): AvInfo {
    const av = native.load(path, data ?? null);
    if (!av) throw refusal(path, native.message() ?? null, locale);
    const [fps, sampleRate, width, height] = av;
    return { fps, sampleRate, width, height };
  }
  runFrame(draw = true): void {
    if (native.probe && ++this.frames === 300) probe();
    const { input } = this.cb;
    let buttons = 0;
    for (let id = 0; id < 12; id++) buttons |= input(0, 1, 0, id) << id;
    native.input(buttons, input(0, 6, 0, 0), input(0, 6, 0, 1), input(0, 6, 0, 2), input(0, 5, 0, 0), input(0, 5, 0, 1));
    const size = native.run(draw);
    this.zones = null;
    const samples = native.audio();
    if (samples) this.cb.audio(samples);
    if (size) this.cb.video(image(), size[0], size[1]);
  }
  memory(id: 0 | 2, part?: { offset: number; length: number }): Uint8Array | null {
    return native.memory(id, part?.offset ?? 0, part?.length ?? -1) ?? null;
  }
  writeMemory(id: 0 | 2, data: Uint8Array, offset = 0): boolean {
    return native.writeMemory(id, data, offset);
  }
  serialize(): Uint8Array | null {
    return native.serialize() ?? null;
  }
  unserialize(data: Uint8Array): boolean {
    this.zones = null;
    return native.unserialize(data);
  }
  unload(): void {
    this.zones = null;
    native.unload();
  }
}

/** Con SS_PROBE: lo que mira azahar.test.ts de la memoria, la hora y los estados, con el anfitrión de Rust. */
function probe() {
  const zones = native.gameRegions(512);
  const code = zones.indexOf(0x0010_0000);
  const at = 0x0010_0000 + zones[code + 1] - 16;
  const last = native.gameRead(at, 16)!;
  const other = last.map((b) => b ^ 0xff);
  const same = (a: Uint8Array | undefined, b: Uint8Array) => !!a && a.every((x, i) => x === b[i]);
  const written = native.gameWrite(at, other) && same(native.gameRead(at, 16), other) && native.gameWrite(at, last) && same(native.gameRead(at, 16), last);
  const clock = () => {
    const page = new DataView(native.gameRead(0x1ff8_1000, 0x60)!.buffer);
    return Number(page.getBigUint64(page.getUint32(0, true) % 2 ? 0x40 : 0x20, true)) - (Date.UTC(2000, 0, 1) - Date.UTC(1900, 0, 1));
  };
  const time = Date.UTC(2026, 11, 26, 22, 30) - Date.UTC(2000, 0, 1);
  const clockSet = native.setClock(time) && clock() === time;
  let t = native.now();
  const state = native.serialize();
  const saveMs = native.now() - t;
  t = native.now();
  const back = !!state && native.unserialize(state);
  const loadMs = native.now() - t;
  t = native.now();
  for (let i = 0; i < 20000; i++) native.gameRead(at, 16);
  native.log(
    'PRUEBA 3DS ' +
      JSON.stringify({
        zonas: zones.length / 2,
        nadaEnCero: native.gameRead(0, 16) === undefined,
        escribe: written,
        hora: clockSet,
        estadoMB: state && state.length / 1e6,
        vuelve: back,
        saveMs,
        loadMs,
        lecturaUs: (native.now() - t) / 20,
      }),
  );
}
