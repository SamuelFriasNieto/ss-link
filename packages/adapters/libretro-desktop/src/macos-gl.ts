// El OpenGL de macOS para el núcleo (ADR 0081): CGL abre un contexto sin ninguna ventana. Lo usa hidden-gl.ts, que explica
// las reglas. Aquí no se puede escribir código máquina como en Windows: las dos funciones las lleva nuestro núcleo.
import koffi from 'koffi';
import type { GlContext } from './gl-context';

/** Apple lo dejó aquí: sin el modo `compute` de melonDS, que pide 4.3. */
const VERSION = { major: 4, minor: 1 };

/** Lo que se le pide a `CGLChoosePixelFormat`: con la tarjeta gráfica, aunque no tenga pantalla, y OpenGL moderno (perfil «core»). */
const CGL = { ACCELERATED: 73, WITHOUT_SCREEN: 96, PROFILE: 99, CORE_4_1: 0x4100, END: 0 };

/** Lanza un error si este equipo no puede dar un contexto de OpenGL 4.1. */
export class MacosGl implements GlContext {
  readonly version = VERSION;
  private readonly core;
  private readonly cgl = (() => {
    const opengl = koffi.load('/System/Library/Frameworks/OpenGL.framework/OpenGL');
    return {
      choosePixelFormat: opengl.func('int CGLChoosePixelFormat(const int *attributes, _Out_ void **format, _Out_ int *count)'),
      destroyPixelFormat: opengl.func('int CGLDestroyPixelFormat(void *format)'),
      createContext: opengl.func('int CGLCreateContext(void *format, void *share, _Out_ void **context)'),
      setCurrentContext: opengl.func('int CGLSetCurrentContext(void *context)'),
      destroyContext: opengl.func('int CGLDestroyContext(void *context)'),
    };
  })();
  private context: any = null;
  readonly find: (name: string) => any;

  constructor(corePath: string) {
    this.core = koffi.load(corePath);
    this.find = this.core.func('void *sslink_gl_proc(const char *name)');
    try {
      this.open();
    } catch (err) {
      this.close();
      throw err;
    }
  }

  forCore(fbo: number): { framebuffer: any; proc: any } {
    this.core.func('void sslink_set_gl_framebuffer(uintptr_t fbo)')(fbo);
    return { framebuffer: this.core.symbol('sslink_gl_framebuffer'), proc: this.core.symbol('sslink_gl_proc') };
  }

  close(): void {
    if (!this.context) return;
    this.cgl.setCurrentContext(null);
    this.cgl.destroyContext(this.context);
    this.context = null;
  }

  private open(): void {
    const { cgl } = this;
    const format = [null];
    cgl.choosePixelFormat(Int32Array.of(CGL.ACCELERATED, CGL.WITHOUT_SCREEN, CGL.PROFILE, CGL.CORE_4_1, CGL.END), format, [0]);
    if (!format[0]) throw new Error(`Sin OpenGL ${VERSION.major}.${VERSION.minor}`);
    const context = [null];
    cgl.createContext(format[0], null, context);
    cgl.destroyPixelFormat(format[0]);
    this.context = context[0];
    if (!this.context || cgl.setCurrentContext(this.context) !== 0) throw new Error('macOS no abre el contexto de OpenGL');
  }
}
