import koffi from 'koffi';

/** Lo que usamos de una entrada de `SYSTEM_CPU_SET_INFORMATION`, la ficha de un procesador lógico. */
const ENTRY = { size: 0, type: 4, id: 8, group: 12, core: 15, minSize: 32 } as const;
/** El único tipo de entrada que existe hoy. */
const CPU_SET = 0;

/**
 * Un procesador lógico de cada núcleo físico, a partir de la lista que da Windows. Null si no hay nada que separar: con un
 * solo núcleo, o si cada núcleo ya es un solo procesador lógico.
 */
export function oneSetPerCore(list: Buffer): number[] | null {
  const ids: number[] = [];
  const cores = new Set<string>();
  let shared = false;
  for (let at = 0; at + ENTRY.minSize <= list.length;) {
    const size = list.readUInt32LE(at + ENTRY.size);
    if (size < ENTRY.minSize) break; // no se entiende: no se sigue leyendo
    if (list.readUInt32LE(at + ENTRY.type) === CPU_SET) {
      const core = `${list.readUInt16LE(at + ENTRY.group)}:${list[at + ENTRY.core]}`;
      if (cores.has(core)) shared = true;
      else {
        cores.add(core);
        ids.push(list.readUInt32LE(at + ENTRY.id));
      }
    }
    at += size;
  }
  return shared && ids.length > 1 ? ids : null;
}

/** Los procesadores del PC y en cuáles puede correr este proceso. */
export interface CpuSets {
  list(): Buffer;
  use(ids: number[]): boolean;
}

function windowsCpuSets(): CpuSets {
  const lib = koffi.load('kernel32.dll');
  const self = lib.func('void *GetCurrentProcess()')();
  const info = lib.func('bool GetSystemCpuSetInformation(void *information, uint32_t length, _Out_ uint32_t *returned, void *process, uint32_t flags)');
  const setDefault = lib.func('bool SetProcessDefaultCpuSets(void *process, const uint32_t *ids, uint32_t count)');
  return {
    list() {
      const returned = [0];
      info(null, 0, returned, self, 0); // sin sitio donde escribir, dice cuánto necesita
      const list = Buffer.alloc(returned[0]);
      return info(list, list.length, returned, self, 0) ? list.subarray(0, returned[0]) : Buffer.alloc(0);
    },
    use: (ids) => setDefault(self, new Uint32Array(ids), ids.length),
  };
}

/**
 * Hace que los hilos del núcleo no compartan un núcleo físico del procesador (ADR 0027). melonDS usa dos a la vez, el de
 * la consola y el que dibuja el 3D. Cuando Windows los pone en los dos procesadores lógicos del mismo núcleo, cada
 * fotograma tarda un 40 % más, y lo hace a ratos: el juego acelerado cambiaba de velocidad solo.
 *
 * Es un ajuste de todo el proceso: se llama una vez, desde el proceso del motor. Devuelve en cuántos núcleos queda
 * repartido, o 0 si no se ha cambiado nada. Nunca falla: sin esto, el juego funciona igual, pero menos estable.
 * Solo en Windows: macOS no deja elegir y los reparte él.
 */
export function separateCoreThreads(open: (() => CpuSets) | null = process.platform === 'win32' ? windowsCpuSets : null): number {
  if (!open) return 0;
  try {
    const cpu = open();
    const ids = oneSetPerCore(cpu.list());
    return ids && cpu.use(ids) ? ids.length : 0;
  } catch (err) {
    console.error('No se pudieron repartir los hilos del emulador:', err);
    return 0;
  }
}
