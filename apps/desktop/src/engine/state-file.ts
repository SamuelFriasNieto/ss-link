// El archivo de un estado de guardado (ADR 0025): de qué ROM es, con qué núcleo se hizo y los datos del emulador.
// Formato: "SSLS", versión (1 byte), largo de la cabecera (4 bytes, el menos significativo primero), cabecera en JSON
// y, hasta el final, los datos tal como los dio el emulador.

export interface StateMeta {
  /** Huella SHA-1 de la ROM, la de antes de preparar el sonido. */
  rom: string;
  /** El núcleo con el que se hizo: solo para diagnosticar, no se exige al cargar. */
  core: string;
}

const MAGIC = [0x53, 0x53, 0x4c, 0x53]; // "SSLS"
const VERSION = 1;
const HEAD = MAGIC.length + 1 + 4;

export function packState(meta: StateMeta, data: Uint8Array): Uint8Array {
  const header = new TextEncoder().encode(JSON.stringify({ rom: meta.rom, core: meta.core }));
  const out = new Uint8Array(HEAD + header.length + data.length);
  out.set(MAGIC);
  out[MAGIC.length] = VERSION;
  new DataView(out.buffer).setUint32(MAGIC.length + 1, header.length, true);
  out.set(header, HEAD);
  out.set(data, HEAD + header.length);
  return out;
}

/** El archivo leído, o null si no se entiende. */
export function unpackState(file: Uint8Array): { meta: StateMeta; data: Uint8Array } | null {
  if (file.length < HEAD || MAGIC.some((b, i) => file[i] !== b) || file[MAGIC.length] !== VERSION) return null;
  const length = new DataView(file.buffer, file.byteOffset).getUint32(MAGIC.length + 1, true);
  const dataAt = HEAD + length;
  if (dataAt >= file.length) return null; // sin datos del emulador
  let meta: unknown;
  try {
    meta = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file.subarray(HEAD, dataAt)));
  } catch {
    return null;
  }
  if (typeof meta !== 'object' || meta === null) return null;
  const { rom, core } = meta as Record<string, unknown>;
  if (typeof rom !== 'string' || typeof core !== 'string') return null;
  return { meta: { rom, core }, data: file.subarray(dataAt) };
}
