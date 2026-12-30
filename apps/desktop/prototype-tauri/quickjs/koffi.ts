// PROTOTIPO (#544). Sin koffi: el núcleo lo lleva Rust. De lo que aún lo usa, aquí solo está la zona horaria de los núcleos
// (`msvcrtZone`); dibujar la DS a más resolución con OpenGL, no. Lo demás se puede declarar, pero al usarlo falla.
import { native } from './globals';

const nothing: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing });
const no = () => {
  throw new Error('Esto no está en el prototipo del motor en Rust');
};
/** Una variable de `msvcrt.dll`, por su nombre. */
class Variable {
  constructor(readonly name: string) {}
}
const msvcrt = { symbol: (name: string) => new Variable(name) };
let warned = false;
const own: Record<string, unknown> = {
  load: (dll: string) => (dll === 'msvcrt.dll' ? msvcrt : nothing),
  decode: (from: unknown) => (from instanceof Variable ? (native.coreZone(from.name) ?? 0) : no()),
  encode: (to: unknown, _type: string, value: number) => {
    if (!(to instanceof Variable)) return no();
    if (native.setCoreZone(to.name, value) || warned) return;
    warned = true; // el juego sigue, con la hora del aparato
    console.warn('La hora del juego todavía no se puede cambiar en este sistema');
  },
  alloc: no,
  register: no,
};
export default new Proxy(own, { get: (t, k: string) => t[k] ?? nothing });
