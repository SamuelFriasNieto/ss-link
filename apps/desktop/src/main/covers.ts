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
