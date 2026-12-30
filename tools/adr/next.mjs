// Siguiente ADR. Uso: node tools/adr/next.mjs "Título del ADR"  → crea el archivo desde la plantilla e imprime su ruta.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const slug = (title) =>
  title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // quita tildes; la ñ pasa a n
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Ruta (relativa a `root`, con `/`) del siguiente ADR para `title`. */
export function nextAdrPath(root, title) {
  const dir = join(root, 'docs', 'adr');
  const numbers = existsSync(dir)
    ? readdirSync(dir)
        .map((f) => /^(\d{4})-/.exec(f)?.[1])
        .filter(Boolean)
        .map(Number)
    : [];
  const next = Math.max(0, ...numbers) + 1;
  return `docs/adr/${String(next).padStart(4, '0')}-${slug(title)}.md`;
}

/** El ADR nuevo: la plantilla con su número (sacado de `rel`), su título y la fecha. */
export function fillTemplate(template, rel, title, today) {
  const number = rel.slice('docs/adr/'.length, 'docs/adr/'.length + 4);
  return template.replace('# 0000. Título', `# ${number}. ${title}`).replace('AAAA-MM-DD', today);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const title = process.argv.slice(2).join(' ').trim();
  if (!title) {
    console.error('Uso: node tools/adr/next.mjs "Título del ADR"');
    process.exit(1);
  }
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const rel = nextAdrPath(root, title);
  const template = readFileSync(join(root, 'docs', 'adr', '0000-plantilla.md'), 'utf8');
  writeFileSync(join(root, rel), fillTemplate(template, rel, title, new Date().toISOString().slice(0, 10)));
  console.log(rel);
}
