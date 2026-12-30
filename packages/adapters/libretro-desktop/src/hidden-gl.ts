// OpenGL sin ventana a la vista, para que el núcleo dibuje a más resolución que la consola (ADR 0070). Solo Windows.
// Dos reglas, y sin cualquiera de ellas el proceso se cae a ratos:
// - Dentro de una llamada del núcleo a JavaScript no se llama a código nativo (V8 aborta, `IsOnCentralStack`): el contexto
//   se crea antes que el núcleo, y la imagen se lee cuando `retro_run` ya ha vuelto.
// - Quien busca las funciones de OpenGL no puede ser JavaScript: el núcleo pide unas 1000 en una sola llamada.
import koffi from 'koffi';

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
/** El modo `compute` de melonDS pide OpenGL 4.3. El clásico, que pide menos, deja costuras negras en el suelo. */
const VERSION = { major: 4, minor: 3 };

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

/** Una ventana que solo recibe mensajes: ni se ve, ni cuenta para Windows entre las que tienen que contestar. */
const HWND_MESSAGE = -3;
const WS_POPUP = 0x80000000;
const PFD = { SIZE: 40, FLAGS: 0x4 | 0x20 | 0x1 }; // para ventana, con OpenGL y doble búfer
const CONTEXT_ATTRIBS = { MAJOR: 0x2091, MINOR: 0x2092, PROFILE: 0x9126, CORE: 1 };
const MEM = { COMMIT_RESERVE: 0x3000, RELEASE: 0x8000, READWRITE: 0x04, EXECUTE_READ: 0x20 };

/** Más que la imagen de cualquier consola a la resolución más alta que se ofrece. */
const PROBE = 2048;

/** koffi no deja repetir el nombre de un tipo. */
let types = 0;

interface Target {
  fbo: number;
  texture: number;
}

/** Lanza un error si este equipo no puede dar un contexto de OpenGL 4.3. */
export class HiddenGl implements HardwareRender {
  private readonly win = (() => {
    const [user32, gdi32, kernel32, opengl32] = ['user32.dll', 'gdi32.dll', 'kernel32.dll', 'opengl32.dll'].map((dll) => koffi.load(dll));
    return {
      createWindow: user32.func(
        'void *CreateWindowExA(uint32_t ex, const char *cls, const char *name, uint32_t style, int x, int y, int w, int h, intptr_t parent, void *menu, void *inst, void *param)',
      ),
      destroyWindow: user32.func('bool DestroyWindow(void *hwnd)'),
      getDC: user32.func('void *GetDC(void *hwnd)'),
      releaseDC: user32.func('int ReleaseDC(void *hwnd, void *dc)'),
      choosePixelFormat: gdi32.func('int ChoosePixelFormat(void *dc, const void *pfd)'),
      setPixelFormat: gdi32.func('bool SetPixelFormat(void *dc, int format, const void *pfd)'),
      createContext: opengl32.func('void *wglCreateContext(void *dc)'),
      makeCurrent: opengl32.func('bool wglMakeCurrent(void *dc, void *rc)'),
      deleteContext: opengl32.func('bool wglDeleteContext(void *rc)'),
      wglGetProcAddress: opengl32.func('void *wglGetProcAddress(const char *name)'),
      moduleHandle: kernel32.func('void *GetModuleHandleA(const char *name)'),
      getProcAddress: kernel32.func('void *GetProcAddress(void *mod, const char *name)'),
      virtualAlloc: kernel32.func('void *VirtualAlloc(void *at, size_t size, uint32_t type, uint32_t protect)'),
      virtualProtect: kernel32.func('bool VirtualProtect(void *at, size_t size, uint32_t protect, _Out_ uint32_t *old)'),
      virtualFree: kernel32.func('bool VirtualFree(void *at, size_t size, uint32_t type)'),
    };
  })();
  private readonly opengl = this.win.moduleHandle('opengl32.dll');
  private hwnd: any = null;
  private dc: any = null;
  private rc: any = null;
  /** Las funciones en código máquina que se le dan al núcleo. */
  private code: any = null;
  private f!: ReturnType<HiddenGl['functions']>;
  /** Donde dibuja el núcleo, y una copia con las filas del revés: OpenGL guarda la primera abajo. */
  private drawn!: Target;
  private flipped!: Target;
  private size = { width: 0, height: 0 };
  private out = new Uint8ClampedArray(0);
  private hw: { reset: any; destroy: any } | null = null;

  constructor() {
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
    if (type !== CONTEXT.OPENGL_CORE || major > VERSION.major || (major === VERSION.major && minor > VERSION.minor)) return false;
    koffi.encode(data, HW.framebuffer, 'void *', this.code);
    koffi.encode(data, HW.proc, 'void *', this.code + BigInt(RESOLVER_AT));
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
    const { win } = this;
    if (this.rc) {
      win.makeCurrent(null, null);
      win.deleteContext(this.rc);
    }
    if (this.dc) win.releaseDC(this.hwnd, this.dc);
    if (this.hwnd) win.destroyWindow(this.hwnd);
    if (this.code) win.virtualFree(this.code, 0, MEM.RELEASE);
    this.rc = this.dc = this.hwnd = this.code = this.hw = null;
  }

  private open(): void {
    const { win } = this;
    this.hwnd = win.createWindow(0, 'STATIC', 'ss-link', WS_POPUP, 0, 0, 1, 1, HWND_MESSAGE, null, null, null);
    if (!this.hwnd) throw new Error('No se pudo crear la ventana oculta');
    this.dc = win.getDC(this.hwnd);
    const pfd = Buffer.alloc(PFD.SIZE);
    pfd.writeUInt16LE(PFD.SIZE, 0);
    pfd.writeUInt16LE(1, 2);
    pfd.writeUInt32LE(PFD.FLAGS, 4);
    pfd[9] = 32; // bits de color
    const format = win.choosePixelFormat(this.dc, pfd);
    if (!format || !win.setPixelFormat(this.dc, format, pfd)) throw new Error('Sin formato de píxel para OpenGL');

    // El contexto moderno se pide con una función que solo da otro contexto ya abierto.
    const old = win.createContext(this.dc);
    if (!old) throw new Error('Sin OpenGL');
    try {
      if (!win.makeCurrent(this.dc, old)) throw new Error('Sin OpenGL');
      const create = this.gl('wglCreateContextAttribsARB', 'void *', 'void *', 'void *', 'const int *');
      const { MAJOR, MINOR, PROFILE, CORE } = CONTEXT_ATTRIBS;
      this.rc = create(this.dc, null, Int32Array.of(MAJOR, VERSION.major, MINOR, VERSION.minor, PROFILE, CORE, 0));
      if (!this.rc || !win.makeCurrent(this.dc, this.rc)) throw new Error(`Sin OpenGL ${VERSION.major}.${VERSION.minor}`);
    } finally {
      win.deleteContext(old);
    }
    this.f = this.functions();
    this.drawn = this.target();
    this.flipped = this.target();
    this.resize(PROBE, PROBE); // si no puede con una imagen grande, que se sepa aquí: aún se puede ir por software
    this.code = this.machineCode(this.drawn.fbo);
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

  /** Una función de OpenGL, por su firma. Las de la versión 1.1 no las da wglGetProcAddress: están en la propia DLL. */
  private gl(name: string, ret: string, ...args: string[]): (...a: any[]) => any {
    const p = this.win.wglGetProcAddress(name) || this.win.getProcAddress(this.opengl, name);
    if (!p) throw new Error(`OpenGL no tiene ${name}`);
    return koffi.decode(p, koffi.proto(`${ret} sslink_gl_${types++}(${args.join(', ')})`));
  }

  private call(fn: any): void {
    if (fn) koffi.decode(fn, koffi.proto(`void sslink_hw_${types++}()`))();
  }

  /** `get_current_framebuffer` y, en `RESOLVER_AT`, `get_proc_address`: lo mismo que `gl`, sin pasar por JavaScript. */
  private machineCode(fbo: number): any {
    const { win } = this;
    const address = (v: any) => {
      const b = Buffer.alloc(8);
      b.writeBigUInt64LE(BigInt(v));
      return b;
    };
    const framebuffer = Buffer.alloc(RESOLVER_AT, 0xcc);
    framebuffer[0] = 0xb8; // mov eax, fbo
    framebuffer.writeUInt32LE(fbo, 1);
    framebuffer[5] = 0xc3; // ret
    const code = Buffer.concat([
      framebuffer,
      Buffer.from([0x53, 0x48, 0x83, 0xec, 0x20, 0x48, 0x89, 0xcb, 0x48, 0xb8]), // push rbx; sub rsp,32; mov rbx,rcx; mov rax,…
      address(win.getProcAddress(this.opengl, 'wglGetProcAddress')),
      Buffer.from([0xff, 0xd0, 0x48, 0x8d, 0x48, 0x01, 0x48, 0x83, 0xf9, 0x04, 0x77, 0x19, 0x48, 0xb9]), // call rax; si da -1, 0, 1, 2 o 3, no la tiene: mov rcx,…
      address(this.opengl),
      Buffer.from([0x48, 0x89, 0xda, 0x48, 0xb8]), // mov rdx,rbx; mov rax,…
      address(win.getProcAddress(win.moduleHandle('kernel32.dll'), 'GetProcAddress')),
      Buffer.from([0xff, 0xd0, 0x48, 0x83, 0xc4, 0x20, 0x5b, 0xc3]), // call rax; add rsp,32; pop rbx; ret
    ]);
    const mem = win.virtualAlloc(null, code.length, MEM.COMMIT_RESERVE, MEM.READWRITE);
    if (!mem) throw new Error('Sin memoria para las funciones de OpenGL');
    koffi.encode(mem, koffi.array('uint8_t', code.length), code);
    if (!win.virtualProtect(mem, code.length, MEM.EXECUTE_READ, new Uint32Array(1))) {
      win.virtualFree(mem, 0, MEM.RELEASE);
      throw new Error('Windows no deja preparar las funciones de OpenGL');
    }
    return mem;
  }
}

/** Dónde empieza la segunda función de `machineCode`. */
const RESOLVER_AT = 16;
