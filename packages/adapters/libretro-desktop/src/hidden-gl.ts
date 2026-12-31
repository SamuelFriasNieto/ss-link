// OpenGL sin ventana a la vista, para que el núcleo dibuje a más resolución que la consola (ADR 0070). Aquí, lo que es
// igual en todos los sistemas; el contexto lo abre windows-gl.ts o macos-gl.ts.
// Dos reglas, y sin cualquiera de ellas el proceso se cae a ratos:
// - Dentro de una llamada del núcleo a JavaScript no se llama a código nativo (V8 aborta, `IsOnCentralStack`): el contexto
//   se crea antes que el núcleo, y la imagen se lee cuando `retro_run` ya ha vuelto.
// - Quien busca las funciones de OpenGL no puede ser JavaScript: el núcleo pide unas 1000 en una sola llamada.
import koffi from 'koffi';
import { functionAt, type GlContext, glFunction } from './gl-context';
import { MacosGl } from './macos-gl';
import { WindowsGl } from './windows-gl';

/** Lo que el anfitrión necesita de OpenGL para dejar dibujar al núcleo. */
export interface HardwareRender {
  /** SET_HW_RENDER: el núcleo dice cómo quiere el contexto, y se le contesta dónde dibujar. False: no se le puede dar. */
  accept(data: any): boolean;
  /** El núcleo ha aceptado y dibuja con OpenGL. */
  readonly active: boolean;
  /** Con el juego cargado y sabiendo lo que mide la imagen: el núcleo ya puede usar OpenGL. */
  start(width: number, height: number): void;
  /** La imagen del último fotograma, en RGBA y con la primera fila arriba. El búfer se reutiliza. */
  read(width: number, height: number): Uint8ClampedArray<ArrayBuffer>;
  /** Antes de descargar el juego: el núcleo suelta lo suyo. */
  stop(): void;
  /** Con el núcleo ya descargado. */
  dispose(): void;
}

/** `retro_hw_render_callback` en 64 bits: dónde está cada campo. */
const HW = { type: 0, reset: 8, framebuffer: 16, proc: 24, major: 36, minor: 40, destroy: 48 };
/** `retro_hw_context_type`: sin contexto, y OpenGL moderno (perfil «core»). */
const CONTEXT = { NONE: 0, OPENGL_CORE: 3 };

const GL = {
  TEXTURE_2D: 0x0de1,
  RGBA8: 0x8058,
  RGBA: 0x1908,
  UNSIGNED_BYTE: 0x1401,
  FRAMEBUFFER: 0x8d40,
  READ: 0x8ca8,
  DRAW: 0x8ca9,
  COLOR0: 0x8ce0,
  COLOR_BIT: 0x4000,
  NEAREST: 0x2600,
  COMPLETE: 0x8cd5,
  SCISSOR_TEST: 0x0c11,
  PACK_BUFFER: 0x88eb,
} as const;

/** Más que la imagen de cualquier consola a la resolución más alta que se ofrece. */
const PROBE = 2048;

interface Target {
  fbo: number;
  texture: number;
}

/** Lanza un error si este equipo no puede dar el contexto de OpenGL que pide el núcleo. */
export class HiddenGl implements HardwareRender {
  private readonly context: GlContext;
  /** Las funciones que se le dan al núcleo. */
  private forCore!: ReturnType<GlContext['forCore']>;
  private f!: ReturnType<HiddenGl['functions']>;
  /** Donde dibuja el núcleo, y una copia con las filas del revés: OpenGL guarda la primera abajo. */
  private drawn!: Target;
  private flipped!: Target;
  private size = { width: 0, height: 0 };
  private out = new Uint8ClampedArray(0);
  private hw: { reset: any; destroy: any } | null = null;

  constructor(corePath: string) {
    this.context = process.platform === 'darwin' ? new MacosGl(corePath) : new WindowsGl();
    try {
      this.open();
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  get active(): boolean {
    return this.hw !== null;
  }

  /** Llega desde dentro del núcleo: aquí solo se leen y se escriben sus datos. */
  accept(data: any): boolean {
    this.hw = null;
    if (!data) return false;
    const type = koffi.decode(data, HW.type, 'int') as number;
    if (type === CONTEXT.NONE) return true;
    const [major, minor] = [HW.major, HW.minor].map((at) => koffi.decode(data, at, 'unsigned int') as number);
    const { version } = this.context;
    if (type !== CONTEXT.OPENGL_CORE || major > version.major || (major === version.major && minor > version.minor)) return false;
    koffi.encode(data, HW.framebuffer, 'void *', this.forCore.framebuffer);
    koffi.encode(data, HW.proc, 'void *', this.forCore.proc);
    this.hw = { reset: koffi.decode(data, HW.reset, 'void *'), destroy: koffi.decode(data, HW.destroy, 'void *') };
    return true;
  }

  start(width: number, height: number): void {
    if (!this.hw) return;
    this.resize(width, height);
    this.call(this.hw.reset);
  }

  read(width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
    const { f } = this;
    this.resize(width, height);
    f.disable(GL.SCISSOR_TEST); // el núcleo puede dejarlo puesto, y recortaría la copia
    f.bindBuffer(GL.PACK_BUFFER, 0);
    f.bind(GL.READ, this.drawn.fbo);
    f.bind(GL.DRAW, this.flipped.fbo);
    f.blit(0, 0, width, height, 0, height, width, 0, GL.COLOR_BIT, GL.NEAREST);
    f.bind(GL.READ, this.flipped.fbo);
    f.readPixels(0, 0, width, height, GL.RGBA, GL.UNSIGNED_BYTE, this.out);
    f.bind(GL.FRAMEBUFFER, 0);
    return this.out;
  }

  stop(): void {
    if (this.hw?.destroy) this.call(this.hw.destroy);
    this.hw = null;
  }

  dispose(): void {
    this.context.close();
    this.hw = null;
  }

  private open(): void {
    this.f = this.functions();
    this.drawn = this.target();
    this.flipped = this.target();
    this.resize(PROBE, PROBE); // si no puede con una imagen grande, que se sepa aquí: aún se puede ir por software
    this.forCore = this.context.forCore(this.drawn.fbo);
  }

  private functions() {
    const E = 'uint32_t';
    const I = 'int';
    return {
      bind: this.gl('glBindFramebuffer', 'void', E, E),
      blit: this.gl('glBlitFramebuffer', 'void', I, I, I, I, I, I, I, I, E, E),
      readPixels: this.gl('glReadPixels', 'void', I, I, I, I, E, E, '_Out_ void *'),
      disable: this.gl('glDisable', 'void', E),
      bindBuffer: this.gl('glBindBuffer', 'void', E, E),
      bindTexture: this.gl('glBindTexture', 'void', E, E),
      texImage: this.gl('glTexImage2D', 'void', E, I, I, I, I, I, E, E, 'const void *'),
      attach: this.gl('glFramebufferTexture2D', 'void', E, E, E, E, I),
      status: this.gl('glCheckFramebufferStatus', E, E),
      genTextures: this.gl('glGenTextures', 'void', I, '_Out_ uint32_t *'),
      genFramebuffers: this.gl('glGenFramebuffers', 'void', I, '_Out_ uint32_t *'),
    };
  }

  private target(): Target {
    const one = (gen: (n: number, out: Uint32Array) => void) => {
      const id = new Uint32Array(1);
      gen(1, id);
      return id[0];
    };
    return { texture: one(this.f.genTextures), fbo: one(this.f.genFramebuffers) };
  }

  private resize(width: number, height: number): void {
    if (this.size.width === width && this.size.height === height) return;
    const { f } = this;
    for (const { fbo, texture } of [this.drawn, this.flipped]) {
      f.bindTexture(GL.TEXTURE_2D, texture);
      f.texImage(GL.TEXTURE_2D, 0, GL.RGBA8, width, height, 0, GL.RGBA, GL.UNSIGNED_BYTE, null);
      f.bind(GL.FRAMEBUFFER, fbo);
      f.attach(GL.FRAMEBUFFER, GL.COLOR0, GL.TEXTURE_2D, texture, 0);
      const status = f.status(GL.FRAMEBUFFER);
      if (status !== GL.COMPLETE) throw new Error(`OpenGL no puede con una imagen de ${width}×${height} (0x${status.toString(16)})`);
    }
    f.bindTexture(GL.TEXTURE_2D, 0);
    f.bind(GL.FRAMEBUFFER, 0);
    this.size = { width, height };
    this.out = new Uint8ClampedArray(width * height * 4);
  }

  private gl(name: string, ret: string, ...args: string[]): (...a: any[]) => any {
    return glFunction(this.context, name, ret, ...args);
  }

  private call(fn: any): void {
    if (fn) functionAt(fn, 'void')();
  }
}
