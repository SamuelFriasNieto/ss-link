// Busca un dato en volcados de RAM de `tools/headless` (lo que hacía el explorador de memoria de la app): las direcciones
// cuyo valor cambia entre volcado y volcado como se le dice. Para hacerla estable, después, `tools/chains.py`.

export type Width = 8 | 16 | 32;

/** Cómo cambia el valor de un volcado al siguiente: sube, baja, igual, cambia, o en una cantidad exacta (+N, -N). */
export type Step = string;

export interface ScanQuery {
  width: Width;
  /** Una relación entre cada dos volcados seguidos. */
  steps: Step[];
  /** El valor conocido en cada volcado, o null. */
  values: (number | null)[];
}

const WIDTHS: Width[] = [8, 16, 32];
const WORDS = ['sube', 'baja', 'igual', 'cambia'];
const DELTA = /^[+-]\d+$/;
const SAFE_NAME = /^[\w.-]+$/;
/** Un valor conocido: decimal o hexadecimal con 0x. Uno negativo no cabe y se rechaza después (`-0x…` ni se entiende). */
const NUMBER = /^-?(\d+|0x[\da-f]+)$/i;

function holds(step: Step, before: number, after: number): boolean {
  switch (step) {
    case 'sube':
      return after > before;
    case 'baja':
      return after < before;
    case 'igual':
      return after === before;
    case 'cambia':
      return after !== before;
    default:
      return after - before === Number(step);
  }
}

/** Los desplazamientos (desde el principio del volcado) que cumplen todo. Cada ancho va alineado a su tamaño. */
export function scan(dumps: Uint8Array[], { width, steps, values }: ScanQuery): number[] {
  const size = dumps[0]?.length ?? 0;
  if (dumps.some((d) => d.length !== size)) throw new Error('Los volcados tienen que ser del mismo tamaño');
  const bytes = width / 8;
  const views = dumps.map((d) => new DataView(d.buffer, d.byteOffset, d.byteLength));
  const read = (v: DataView, at: number) => (width === 8 ? v.getUint8(at) : width === 16 ? v.getUint16(at, true) : v.getUint32(at, true));
  const found: number[] = [];
  for (let at = 0; at + bytes <= size; at += bytes) {
    const seen = views.map((v) => read(v, at));
    if (seen.every((v, i) => values[i] === null || values[i] === undefined || v === values[i]) && steps.every((s, i) => holds(s, seen[i], seen[i + 1])))
      found.push(at);
  }
  return found;
}

/**
 * Los argumentos de la línea de órdenes: el ancho y luego volcados con una relación entre cada dos. Un volcado puede
 * llevar su valor conocido: `runA-a=695` o `runA-a=0x2B7`.
 */
export function parseScanArgs(args: string[]): ScanQuery & { dumps: string[] } {
  const [w, ...rest] = args;
  const width = Number(w) as Width;
  if (!WIDTHS.includes(width)) throw new Error(`El ancho tiene que ser 8, 16 o 32, no «${w}»`);
  if (rest.length === 0) throw new Error('Falta al menos un volcado');
  const dumps: string[] = [];
  const steps: Step[] = [];
  const values: (number | null)[] = [];
  rest.forEach((arg, i) => {
    if (i % 2 === 1) {
      if (!WORDS.includes(arg) && !DELTA.test(arg)) throw new Error(`«${arg}» no es una relación (${WORDS.join(', ')}, +N o -N)`);
      if (i === rest.length - 1) throw new Error(`Falta un volcado después de «${arg}»`);
      steps.push(arg);
      return;
    }
    const [name, ...after] = arg.split('=');
    const value = after.length ? after.join('=') : undefined;
    if (!SAFE_NAME.test(name)) throw new Error(`«${arg}» no es un nombre de volcado: va sin rutas ni extensión`);
    if (WORDS.includes(name) || DELTA.test(name)) throw new Error(`Falta un volcado antes de «${name}»`);
    const known = value === undefined ? null : NUMBER.test(value) ? Number(value) : NaN;
    if (Number.isNaN(known)) throw new Error(`«${value}» no es un valor: escribe un número, decimal o 0x…`);
    if (known !== null && (known < 0 || known >= 2 ** width)) throw new Error(`${known} no cabe en ${width} bits sin signo: nunca coincidiría`);
    dumps.push(name);
    values.push(known);
  });
  return { width, dumps, steps, values };
}
