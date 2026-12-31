import koffi from 'koffi';

/** Lo que pone cada sistema para que el núcleo dibuje con OpenGL: windows-gl.ts y macos-gl.ts. Lo demás es igual, en hidden-gl.ts. */
export interface GlContext {
  /** La versión de OpenGL que tiene el contexto, ya abierto y elegido en este hilo. */
  readonly version: { major: number; minor: number };
  /** Dónde está una función de OpenGL, si la tiene. */
  find(name: string): any;
  /** Las dos funciones que llama el núcleo, en código nativo: `get_current_framebuffer`, que da `fbo`, y `get_proc_address`. */
  forCore(fbo: number): { framebuffer: any; proc: any };
  close(): void;
}

/** koffi no deja repetir el nombre de un tipo. */
let types = 0;

/** La función que hay en una dirección, por su firma. */
export function functionAt(address: any, ret: string, ...args: string[]): (...a: any[]) => any {
  return koffi.decode(address, koffi.proto(`${ret} sslink_gl_${types++}(${args.join(', ')})`));
}

/** Una función de OpenGL, por su firma. */
export function glFunction(context: Pick<GlContext, 'find'>, name: string, ret: string, ...args: string[]): (...a: any[]) => any {
  const p = context.find(name);
  if (!p) throw new Error(`OpenGL no tiene ${name}`);
  return functionAt(p, ret, ...args);
}
