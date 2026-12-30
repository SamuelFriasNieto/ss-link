import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MAX_COVER = 2 * 1024 * 1024;
const DAY = 86400000;

async function download(url: string, request: typeof fetch) {
  const response = await request(url, { signal: AbortSignal.timeout(8000), redirect: 'error' });
  if (!response.ok || !response.body) throw Error('Carátula no disponible');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.length;
    if (size > MAX_COVER) {
      await reader.cancel();
      throw Error('Carátula demasiado grande');
    }
    chunks.push(value);
  }
}

/** El tamaño de un PNG o un JPEG, de su cabecera; null si no lo es. Se mira antes de abrirlo: una imagen enorme cabe en pocos bytes. */
export function pictureSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length >= 24 && bytes.readUInt32BE(0) === 0x89504e47) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes.length < 2 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  // Un JPEG son bloques seguidos, cada uno con lo que mide. El tamaño de la imagen está en el SOF: de C0 a CF, menos C4, C8 y CC.
  for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff; at += 2 + bytes.readUInt16BE(at + 2)) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
  }
  return null;
}

/** Solo recibe direcciones registradas por los motores. El archivo vacío marca un fallo temporal. */
export async function cover(dir: string, url: string, request: typeof fetch, valid: (data: Buffer) => boolean): Promise<Uint8Array | null> {
  const file = join(dir, createHash('sha256').update(url).digest('hex') + '.png');
  try {
    await mkdir(dir, { recursive: true });
    const cached = await stat(file).catch(() => null);
    if (cached) {
      if (!cached.size && Date.now() - cached.mtimeMs < DAY) return null;
      if (cached.size && cached.size <= MAX_COVER) {
        const bytes = await readFile(file);
        if (valid(bytes)) return bytes;
      }
    }
    const bytes = await download(url, request);
    if (!valid(bytes)) throw Error('Imagen dañada');
    await writeFile(file, bytes);
    return bytes;
  } catch {
    await writeFile(file, '').catch(() => {});
    return null;
  }
}
