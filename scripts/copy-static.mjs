// Copia los archivos estáticos de la interfaz (html, css) a dist/.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const from = 'src/renderer';
const to = 'dist/renderer';
if (existsSync(from)) {
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from)) if (/\.(html|css)$/.test(f)) cpSync(join(from, f), join(to, f));
}
