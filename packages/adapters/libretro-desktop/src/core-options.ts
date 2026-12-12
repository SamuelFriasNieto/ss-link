import koffi from 'koffi';

/** `retro_variable`: una opción del núcleo. `value` va como puntero para poder escribir la respuesta. */
export const CoreVariable = koffi.struct('retro_variable', { key: 'const char *', value: 'void *' });

const SIZE = koffi.sizeof(CoreVariable);
const VALUE_OFFSET = koffi.offsetof(CoreVariable, 'value');
/** Más opciones que esto no las tiene ningún núcleo: si no aparece el final de la lista, no se sigue leyendo memoria. */
const MAX_OPTIONS = 1024;

/**
 * Las opciones del núcleo. Este las anuncia al arrancar y pregunta su valor; aceptar el anuncio es imprescindible:
 * si se rechaza, melonDS DS arranca con funciones de menos (sin JIT, a menos de la mitad de velocidad).
 */
export class CoreOptions {
  /** Las claves que ha anunciado el núcleo. */
  known: string[] = [];
  /** Cadenas C ya creadas: el núcleo se queda con el puntero, así que no se liberan. */
  private readonly strings = new Map<string, unknown>();

  constructor(private readonly chosen: Readonly<Record<string, string>> = {}) {}

  /** SET_VARIABLES: la lista de opciones, terminada en una clave nula. */
  announce(data: any): boolean {
    if (!data) return false;
    const keys: string[] = [];
    while (keys.length < MAX_OPTIONS) {
      const { key } = koffi.decode(data, keys.length * SIZE, CoreVariable) as { key: string | null };
      if (key === null) break;
      keys.push(key);
    }
    this.known = keys;
    return true;
  }

  /** GET_VARIABLE: escribe el valor elegido, o responde que no hay y el núcleo usa el suyo por defecto. */
  answer(data: any): boolean {
    if (!data) return false;
    const { key } = koffi.decode(data, CoreVariable) as { key: string | null };
    if (key === null || !Object.hasOwn(this.chosen, key)) return false;
    koffi.encode(data, VALUE_OFFSET, 'void *', this.cString(this.chosen[key]));
    return true;
  }

  private cString(s: string): any {
    let mem = this.strings.get(s);
    if (!mem) {
      const bytes = Buffer.from(`${s}\0`, 'utf8');
      mem = koffi.alloc('uint8_t', bytes.length);
      koffi.encode(mem, koffi.array('uint8_t', bytes.length), bytes);
      this.strings.set(s, mem);
    }
    return mem;
  }
}
