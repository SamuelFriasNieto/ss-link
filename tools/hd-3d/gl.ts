/* eslint-disable @typescript-eslint/no-explicit-any -- FFI con punteros sin tipo, como en libretro-desktop */
// Prototipo (issue #373): un contexto de OpenGL sin ventana visible para el núcleo, y la imagen de vuelta a JavaScript.
// Solo Windows. No es código de la app: cambia por fuera los métodos privados de `LibretroCore`.
import koffi from 'koffi';
import { LibretroCore } from '../../packages/adapters/libretro-desktop/src/libretro';

const user32 = koffi.load('user32.dll');
const gdi32 = koffi.load('gdi32.dll');
const kernel32 = koffi.load('kernel32.dll');
const VirtualAlloc = kernel32.func('void *VirtualAlloc(void *at, size_t size, uint32_t type, uint32_t protect)');
const opengl32 = koffi.load('opengl32.dll');

const CreateWindowExA = user32.func('void *CreateWindowExA(uint32_t ex, const char *cls, const char *name, uint32_t style, int x, int y, int w, int h, void *parent, void *menu, void *inst, void *param)');
const GetDC = user32.func('void *GetDC(void *hwnd)');
const ChoosePixelFormat = gdi32.func('int ChoosePixelFormat(void *dc, const void *pfd)');
const SetPixelFormat = gdi32.func('bool SetPixelFormat(void *dc, int format, const void *pfd)');
const wglCreateContext = opengl32.func('void *wglCreateContext(void *dc)');
const wglMakeCurrent = opengl32.func('bool wglMakeCurrent(void *dc, void *rc)');
const wglDeleteContext = opengl32.func('bool wglDeleteContext(void *rc)');
const wglGetProcAddress = opengl32.func('void *wglGetProcAddress(const char *name)');
const GetModuleHandleA = kernel32.func('void *GetModuleHandleA(const char *name)');
const GetProcAddress = kernel32.func('void *GetProcAddress(void *mod, const char *name)');

const T = {
  Reset: koffi.proto('void hd_context_reset()'),
};

const GL = { TEXTURE_2D: 0x0de1, RGBA8: 0x8058, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, FRAMEBUFFER: 0x8d40, READ: 0x8ca8, DRAW: 0x8ca9, COLOR0: 0x8ce0, COLOR_BIT: 0x4000, NEAREST: 0x2600, COMPLETE: 0x8cd5, PACK: 0x88eb, STREAM_READ: 0x88e1, MAP_READ: 1 };

/** `retro_hw_render_callback` en 64 bits. */
const HW = { type: 0, reset: 8, framebuffer: 16, proc: 24 };

const opengl = GetModuleHandleA('opengl32.dll');
/** wglGetProcAddress no da las funciones de OpenGL 1.1: esas están en la propia DLL. */
const address = (name: string): any => {
  const p = wglGetProcAddress(name);
  return p ? p : GetProcAddress(opengl, name);
};

/**
 * Lo mismo que `address`, en código máquina, para dárselo al núcleo. Pide unas 1000 funciones dentro de una sola llamada, y
 * con una función de JavaScript por medio el proceso se cae al volver (koffi 3.4.1).
 */
function nativeResolver(): any {
  const imm = (v: any) => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(BigInt(v));
    return b;
  };
  const code = Buffer.concat([
    Buffer.from([0x53, 0x48, 0x83, 0xec, 0x20, 0x48, 0x89, 0xcb, 0x48, 0xb8]), // push rbx; sub rsp,32; mov rbx,rcx; mov rax,…
    imm(GetProcAddress(opengl, 'wglGetProcAddress')),
    Buffer.from([0xff, 0xd0, 0x48, 0x8d, 0x48, 0x01, 0x48, 0x83, 0xf9, 0x04, 0x77, 0x19, 0x48, 0xb9]), // call rax; ¿-1, 0, 1, 2 o 3?; mov rcx,…
    imm(opengl),
    Buffer.from([0x48, 0x89, 0xda, 0x48, 0xb8]), // mov rdx,rbx; mov rax,…
    imm(GetProcAddress(GetModuleHandleA('kernel32.dll'), 'GetProcAddress')),
    Buffer.from([0xff, 0xd0, 0x48, 0x83, 0xc4, 0x20, 0x5b, 0xc3]), // call rax; add rsp,32; pop rbx; ret
  ]);
  return executable(code);
}

/** Una función que solo devuelve `value`: mov eax,…; ret. */
function nativeConstant(value: number): any {
  const code = Buffer.from([0xb8, 0, 0, 0, 0, 0xc3]);
  code.writeUInt32LE(value, 1);
  return executable(code);
}

function executable(code: Buffer): any {
  const mem = VirtualAlloc(null, 4096, 0x3000, 0x40);
  koffi.encode(mem, koffi.array('uint8_t', code.length), code);
  return mem;
}

let nproto = 0;
/** Una función de OpenGL, por su firma. */
function gl(name: string, ret: string, ...args: string[]): (...a: any[]) => any {
  const p = address(name);
  if (!p) throw new Error(`OpenGL no tiene ${name}`);
  return (koffi as any).decode(p, koffi.proto(`${ret} hd_gl_${nproto++}(${args.join(', ')})`));
}

export interface GlStats { version: string; renderer: string; readMs: number; reads: number }

export class HiddenGl {
  readonly stats: GlStats = { version: '', renderer: '', readMs: 0, reads: 0 };
  private readonly dc: any;
  private rc: any = null;
  private f: Record<string, (...a: any[]) => any> = {};
  private drawFbo = 0;
  private flipFbo = 0;
  private pbo = [0, 0];
  private turn = 0;
  private hw: any = null;
  private readonly resolver: any;
  private readonly framebuffer: any;
  private out: Uint8ClampedArray<ArrayBuffer>;
  readonly width: number;
  readonly height: number;

  /** Con `late`, la lectura no espera a la tarjeta gráfica: entrega la imagen del fotograma anterior. */
  constructor(scale: number, readonly late = false, major = 4, minor = 3) {
    this.width = 256 * scale;
    this.height = 384 * scale;
    this.out = new Uint8ClampedArray(this.width * this.height * 4);
    const hwnd = CreateWindowExA(0, 'STATIC', 'ss-link-gl', 0x80000000, 0, 0, 1, 1, null, null, null, null);
    if (!hwnd) throw new Error('No se pudo crear la ventana oculta');
    this.dc = GetDC(hwnd);
    const pfd = Buffer.alloc(40);
    pfd.writeUInt16LE(40, 0);
    pfd.writeUInt16LE(1, 2);
    pfd.writeUInt32LE(0x4 | 0x20 | 0x1, 4); // para ventana, con OpenGL y doble búfer
    pfd[9] = 32;
    const format = ChoosePixelFormat(this.dc, pfd);
    if (!format || !SetPixelFormat(this.dc, format, pfd)) throw new Error('Sin formato de píxel para OpenGL');
    const old = wglCreateContext(this.dc);
    if (!old || !wglMakeCurrent(this.dc, old)) throw new Error('Sin OpenGL');
    const create = gl('wglCreateContextAttribsARB', 'void *', 'void *dc', 'void *share', 'const int *attribs');
    this.rc = create(this.dc, null, Int32Array.of(0x2091, major, 0x2092, minor, 0x9126, 1, 0)); // perfil core
    if (!this.rc || !wglMakeCurrent(this.dc, this.rc)) throw new Error(`Sin OpenGL ${major}.${minor}`);
    wglDeleteContext(old);
    this.prepare();
    this.resolver = nativeResolver();
    this.framebuffer = nativeConstant(this.drawFbo);
  }

  /**
   * SET_HW_RENDER: apunta a quién avisar y le da las funciones. Aquí no se llama a código nativo, ni tampoco en `video`:
   * llega desde dentro del núcleo, y con llamadas nativas anidadas V8 aborta a ratos (`IsOnCentralStack`).
   */
  accept(data: any): boolean {
    const type = koffi.decode(data, HW.type, 'int') as number;
    if (type === 0) {
      this.hw = null;
      return true;
    }
    koffi.encode(data, HW.framebuffer, 'void *', this.framebuffer);
    koffi.encode(data, HW.proc, 'void *', this.resolver);
    this.hw = koffi.decode(data, HW.reset, 'void *');
    return true;
  }

  /** Tras cargar el juego: avisa al núcleo de que ya puede usar OpenGL. */
  reset(): void {
    if (this.hw) (koffi as any).decode(this.hw, T.Reset)();
  }

  get active(): boolean {
    return this.hw !== null;
  }

  finish(): void {
    if (this.active) this.f.finish();
  }

  /** La imagen del fotograma, ya con la primera fila arriba. */
  read(): Uint8ClampedArray<ArrayBuffer> {
    const t = performance.now();
    const { f, width: w, height: h } = this;
    f.bind(GL.READ, this.drawFbo);
    f.bind(GL.DRAW, this.flipFbo);
    f.blit(0, 0, w, h, 0, h, w, 0, GL.COLOR_BIT, GL.NEAREST); // OpenGL guarda la primera fila abajo
    f.bind(GL.READ, this.flipFbo);
    if (this.late) {
      f.bindBuffer(GL.PACK, this.pbo[this.turn]);
      f.readAt(0, 0, w, h, GL.RGBA, GL.UNSIGNED_BYTE, 0);
      this.turn ^= 1;
      f.bindBuffer(GL.PACK, this.pbo[this.turn]);
      f.getBuffer(GL.PACK, 0, this.out.byteLength, this.out);
      f.bindBuffer(GL.PACK, 0);
    } else {
      f.readTo(0, 0, w, h, GL.RGBA, GL.UNSIGNED_BYTE, this.out);
    }
    f.bind(GL.FRAMEBUFFER, 0);
    this.stats.readMs += performance.now() - t;
    this.stats.reads++;
    return this.out;
  }

  private prepare(): void {
    const E = 'uint32_t';
    this.f = {
      getString: gl('glGetString', 'const char *', E),
      finish: gl('glFinish', 'void'),
      bind: gl('glBindFramebuffer', 'void', E, E),
      blit: gl('glBlitFramebuffer', 'void', 'int', 'int', 'int', 'int', 'int', 'int', 'int', 'int', E, E),
      readTo: gl('glReadPixels', 'void', 'int', 'int', 'int', 'int', E, E, '_Out_ void *'),
      readAt: gl('glReadPixels', 'void', 'int', 'int', 'int', 'int', E, E, 'intptr_t'),
      bindBuffer: gl('glBindBuffer', 'void', E, E),
      getBuffer: gl('glGetBufferSubData', 'void', E, 'intptr_t', 'intptr_t', '_Out_ void *'),
    };
    this.stats.version = this.f.getString(0x1f02);
    this.stats.renderer = this.f.getString(0x1f01);
    const gen = (name: string) => {
      const id = new Uint32Array(1);
      gl(name, 'void', 'int', '_Out_ uint32_t *')(1, id);
      return id[0];
    };
    const target = () => {
      const tex = gen('glGenTextures');
      gl('glBindTexture', 'void', E, E)(GL.TEXTURE_2D, tex);
      gl('glTexImage2D', 'void', E, 'int', 'int', 'int', 'int', 'int', E, E, 'const void *')(GL.TEXTURE_2D, 0, GL.RGBA8, this.width, this.height, 0, GL.RGBA, GL.UNSIGNED_BYTE, null);
      const fbo = gen('glGenFramebuffers');
      this.f.bind(GL.FRAMEBUFFER, fbo);
      gl('glFramebufferTexture2D', 'void', E, E, E, E, 'int')(GL.FRAMEBUFFER, GL.COLOR0, GL.TEXTURE_2D, tex, 0);
      const status = gl('glCheckFramebufferStatus', E, E)(GL.FRAMEBUFFER);
      if (status !== GL.COMPLETE) throw new Error(`Framebuffer incompleto: 0x${status.toString(16)}`);
      return fbo;
    };
    this.drawFbo = target();
    this.flipFbo = target();
    this.pbo = [gen('glGenBuffers'), gen('glGenBuffers')];
    for (const b of this.pbo) {
      this.f.bindBuffer(GL.PACK, b);
      gl('glBufferData', 'void', E, 'intptr_t', 'const void *', E)(GL.PACK, this.out.byteLength, null, GL.STREAM_READ);
    }
    this.f.bindBuffer(GL.PACK, 0);
    this.f.bind(GL.FRAMEBUFFER, 0);
  }
}

/** Desde aquí, los núcleos que se creen dibujan con `hidden`. Hay que llamarla antes de crear el emulador. */
export function useGl(hidden: HiddenGl): void {
  const proto = LibretroCore.prototype as any;
  const { environment, video, loadGame, runFrame } = proto;
  let pending: { w: number; h: number } | null = null;
  proto.environment = function (cmd: number, data: any) {
    return (cmd & 0xffff) === 14 ? hidden.accept(data) : environment.call(this, cmd, data);
  };
  proto.video = function (data: any, w: number, h: number, pitch: number) {
    if (!hidden.active) return video.call(this, data, w, h, pitch);
    if (this.drawing && data) pending = { w, h };
  };
  proto.runFrame = function (draw = true) {
    runFrame.call(this, draw);
    if (!pending) return;
    const { w, h } = pending;
    pending = null;
    this.cb.video(hidden.read(), w, h);
  };
  proto.loadGame = function (path: string, rom: Uint8Array) {
    const av = loadGame.call(this, path, rom);
    hidden.reset();
    return av;
  };
}
