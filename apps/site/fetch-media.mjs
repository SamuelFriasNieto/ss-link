// Baja de la web publicada lo que no está en git (los clips, las fotos y los iconos, ADR 0035) y lo deja en media/:
// `pnpm --filter @ss-link/site run fetch-media`. Lo que ya está no se toca.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const FROM = 'https://ss-link-app.vercel.app/media/';

/** Devuelve los archivos que ha bajado. */
export async function fetchMedia({ mediaDir = join(here, 'media'), fetch = globalThis.fetch } = {}) {
  mkdirSync(mediaDir, { recursive: true });
  const wanted = JSON.parse(readFileSync(join(here, 'media.json'), 'utf8')).filter((file) => !existsSync(join(mediaDir, file)));
  for (const file of wanted) {
    const response = await fetch(FROM + file);
    if (!response.ok) throw new Error(`No se ha podido bajar ${file}: la web responde ${response.status}.`);
    writeFileSync(join(mediaDir, file), Buffer.from(await response.arrayBuffer()));
  }
  return wanted;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const done = await fetchMedia();
    console.log(done.length ? `Bajado a media/: ${done.join(', ')}.` : 'En media/ ya está todo.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
