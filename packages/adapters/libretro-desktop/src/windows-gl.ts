// El OpenGL de Windows para el núcleo (ADR 0070), con una ventana oculta. Lo usa hidden-gl.ts, que explica las reglas.
import koffi from 'koffi';
import { type GlContext, glFunction } from './gl-context';

/** El modo `compute` de melonDS pide OpenGL 4.3. El clásico, que pide menos, deja costuras negras en el suelo. */
const VERSION = { major: 4, minor: 3 };

/** Una ventana que solo recibe mensajes: ni se ve, ni cuenta para Windows entre las que tienen que contestar. */
const HWND_MESSAGE = -3;
const WS_POPUP = 0x80000000;
const PFD = { SIZE: 40, FLAGS: 0x4 | 0x20 | 0x1 }; // para ventana, con OpenGL y doble búfer
const CONTEXT_ATTRIBS = { MAJOR: 0x2091, MINOR: 0x2092, PROFILE: 0x9126, CORE: 1 };
const MEM = { COMMIT_RESERVE: 0x3000, RELEASE: 0x8000, READWRITE: 0x04, EXECUTE_READ: 0x20 };

/** Lanza un error si este equipo no puede dar un contexto de OpenGL 4.3. */
export class WindowsGl implements GlContext {
  readonly version = VERSION;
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

  constructor() {
    try {
      this.open();
    } catch (err) {
      this.close();
      throw err;
    }
  }

  /** Las de la versión 1.1 no las da wglGetProcAddress: están en la propia DLL. */
  find(name: string): any {
    return this.win.wglGetProcAddress(name) || this.win.getProcAddress(this.opengl, name);
  }

  forCore(fbo: number): { framebuffer: any; proc: any } {
    this.code = this.machineCode(fbo);
    return { framebuffer: this.code, proc: this.code + BigInt(RESOLVER_AT) };
  }

  close(): void {
    const { win } = this;
    if (this.rc) {
      win.makeCurrent(null, null);
      win.deleteContext(this.rc);
    }
    if (this.dc) win.releaseDC(this.hwnd, this.dc);
    if (this.hwnd) win.destroyWindow(this.hwnd);
    if (this.code) win.virtualFree(this.code, 0, MEM.RELEASE);
    this.rc = this.dc = this.hwnd = this.code = null;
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
      const create = glFunction(this, 'wglCreateContextAttribsARB', 'void *', 'void *', 'void *', 'const int *');
      const { MAJOR, MINOR, PROFILE, CORE } = CONTEXT_ATTRIBS;
      this.rc = create(this.dc, null, Int32Array.of(MAJOR, VERSION.major, MINOR, VERSION.minor, PROFILE, CORE, 0));
      if (!this.rc || !win.makeCurrent(this.dc, this.rc)) throw new Error(`Sin OpenGL ${VERSION.major}.${VERSION.minor}`);
    } finally {
      win.deleteContext(old);
    }
  }

  /** `get_current_framebuffer` y, en `RESOLVER_AT`, `get_proc_address`: lo mismo que `find`, sin pasar por JavaScript. */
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
