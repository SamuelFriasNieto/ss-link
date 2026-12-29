// Construye la página, en sus dos idiomas, en dist/, lista para abrirla con doble clic o publicarla tal cual: el HTML y los estilos se copian sin tocar,
// y el programa lo junta esbuild.
import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const { resolve } = createRequire(import.meta.url);

/** Las letras van incluidas, con su licencia (SIL OFL): no se pide nada a otros sitios. style.css las declara. */
const FONTS = {
  '@fontsource-variable/figtree': 'figtree-latin-wght-normal.woff2',
  '@fontsource/geist-pixel': 'geist-pixel-latin-400-normal.woff2',
};

/** Los navegadores desde los que la página va entera: los que ya tienen `color-mix`, `svh` y `roundRect`. */
const TARGET = ['chrome111', 'edge111', 'firefox113', 'safari16.4'];

/**
 * Lo que sale del juego no está en git (ADR 0035): la página se construye igual sin ello, pero sin fotos ni clips. Devuelve los
 * archivos de la lista (media.json) que faltan.
 */
export async function buildSite({ outDir = join(here, 'dist'), mediaDir = join(here, 'media'), sourcemap = true } = {}) {
  rmSync(outDir, { recursive: true, force: true, maxRetries: 3 });
  for (const dir of ['es', 'fonts', 'media']) mkdirSync(join(outDir, dir), { recursive: true });

  await build({
    absWorkingDir: here,
    entryPoints: ['src/main.ts'],
    outfile: join(outDir, 'site.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: TARGET,
    minify: true,
    sourcemap,
    logLevel: 'warning',
  });
  for (const file of ['index.html', 'es/index.html', 'style.css', 'icon.svg', 'vercel.json']) copyFileSync(join(here, 'src', file), join(outDir, file));
  for (const [name, file] of Object.entries(FONTS)) {
    const font = resolve(`${name}/files/${file}`);
    copyFileSync(font, join(outDir, 'fonts', file));
    copyFileSync(join(dirname(font), '..', 'LICENSE'), join(outDir, 'fonts', `${name.split('/')[1]}-OFL.txt`));
  }

  const missing = [];
  for (const file of JSON.parse(readFileSync(join(here, 'media.json'), 'utf8'))) {
    const from = join(mediaDir, file);
    if (existsSync(from)) copyFileSync(from, join(outDir, 'media', file));
    else missing.push(file);
  }
  return { missing };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { missing } = await buildSite();
  if (missing.length) console.warn(`Aviso: en media/ falta ${missing.join(', ')}. La página se verá sin eso.`);
  console.log(`La página está en ${join(here, 'dist', 'index.html')}`);
}
