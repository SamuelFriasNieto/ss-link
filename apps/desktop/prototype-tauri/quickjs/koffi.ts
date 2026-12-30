// PROTOTIPO (#544). Sin koffi: lo que aún lo usa (dibujar a más resolución con OpenGL) no está en este prototipo.
// Se puede declarar; al leer o escribir memoria con él, falla.
const nothing: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing });
const no = () => {
  throw new Error('Esto no está en el prototipo del motor en Rust');
};
export default new Proxy({ encode: no, decode: no, alloc: no, register: no } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? nothing });
