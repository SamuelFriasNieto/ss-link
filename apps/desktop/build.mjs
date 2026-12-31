// Empaqueta la app de escritorio con esbuild: proceso principal, motor, preload e interfaz.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentSecurityPolicy } from './src/build/csp.ts';
import { devVersion } from './src/build/dev-version.ts';
import { FONT_PACKAGE, FONTS } from './src/build/fonts.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** De qué versión publicada parte este código, o null (sin git o sin etiquetas). */
function describe() {
  try {
    return execFileSync('git', ['describe', '--tags', '--long', '--dirty', '--match', 'v*'], {
      cwd: here,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

/**
 * @param {{ outDir?: string, product?: import('./src/build/product.ts').Product | null, commit?: string | null }} options
 * `product`: qué app es la versión publicada (ADR 0016); sin él es la de desarrollo, que no busca actualizaciones y admite un
 * servidor de salas local. `commit`: de cuál sale, para Ajustes → Diagnóstico; solo lo dice la de macOS (ADR 0081).
 */
export async function buildApp({ outDir = join(here, 'dist'), product = null, commit = null } = {}) {
  const release = product !== null;
  // Sin ella la app no envía estadísticas (ADR 0079). La pone release.yml: así no las ensucian ni el desarrollo ni las copias.
  const posthogKey = (release && process.env.POSTHOG_KEY) || null;
  const common = {
    bundle: true,
    // La publicada lleva los mapas (sin el código, que es público) para decir en qué archivo y línea ha fallado, y los nombres
    // de las funciones: sin ellos, el mismo error parecería otro en cada versión (ADR 0079).
    sourcemap: release ? 'external' : true,
    sourcesContent: !release,
    minifyWhitespace: release,
    minifySyntax: release,
    logLevel: 'warning',
    absWorkingDir: here,
    define: {
      __PRODUCT__: JSON.stringify(product),
      __POSTHOG_KEY__: JSON.stringify(posthogKey),
      __DEV_VERSION__: JSON.stringify(release ? null : devVersion(describe())),
      __COMMIT__: JSON.stringify(commit),
      ...(release && { 'process.env.NODE_ENV': '"production"' }),
    },
  };
  const node = { ...common, platform: 'node', format: 'cjs' };
  const out = (name) => join(outDir, name);
  mkdirSync(outDir, { recursive: true });

  await Promise.all([
    build({ ...node, entryPoints: ['src/main/main.ts'], outfile: out('main.js'), external: ['electron'] }),
    build({ ...node, entryPoints: ['src/engine/entry.ts'], outfile: out('engine.js'), external: ['electron', 'koffi'] }),
    build({ ...node, entryPoints: ['src/preload/preload.ts'], outfile: out('preload.js'), external: ['electron'] }),
    build({ ...common, entryPoints: ['src/renderer/main.tsx'], outfile: out('renderer.js'), platform: 'browser', format: 'iife', jsx: 'automatic' }),
    build({ ...common, entryPoints: ['src/renderer/speakers.ts'], outfile: out('speakers.js'), platform: 'browser', format: 'iife' }), // el hilo del sonido
  ]);
  copyFileSync(join(here, 'src/renderer/style.css'), out('style.css'));
  const { resolve } = createRequire(import.meta.url);
  for (const file of FONTS) copyFileSync(resolve(`${FONT_PACKAGE}/files/${file}`), out(file));

  // La CSP de la ventana deja conectar con el servidor de salas de rooms.json y, en desarrollo, con uno local (ADR 0013, 0014).
  const rooms = JSON.parse(readFileSync(join(here, 'rooms.json'), 'utf8'));
  const html = readFileSync(join(here, 'src/renderer/index.html'), 'utf8');
  const CSP = /(<meta http-equiv="Content-Security-Policy" content=")[^"]*(")/;
  if (!CSP.test(html)) throw new Error('index.html no tiene la CSP');
  writeFileSync(out('index.html'), html.replace(CSP, `$1${contentSecurityPolicy(rooms.url ?? '', { release })}$2`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildApp();
