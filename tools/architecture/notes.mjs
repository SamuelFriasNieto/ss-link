// Lo que el código no puede contar de sí mismo: cuánto cuesta algo y qué está pendiente de arreglar. Está en `notes.json`,
// escrito a mano, así que cada nota dice cuándo se supo y de dónde sale. Solo entra lo que tiene fuente: ni estimaciones ni
// opiniones. `packages` la une al mapa; si un paquete cambia de nombre o desaparece, falla `notes.test.mjs`.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** `performance`: lo medido. `debt`: lo pendiente. */
export const readNotes = () => JSON.parse(readFileSync(new URL('./notes.json', import.meta.url), 'utf8'));

/** Lo que está mal en las notas, con los nombres de los paquetes que hay hoy. Una fuente es un archivo del repositorio o una página. */
export function checkNotes(notes, names, exists = (path) => existsSync(join(ROOT, path))) {
  return [...notes.performance, ...notes.debt].flatMap(({ what, packages, date, sources }) => {
    const wrong = packages.filter((p) => !names.includes(p)).map((p) => `no existe el paquete '${p}'`);
    if (!packages.length) wrong.push('no dice de qué paquete es');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) wrong.push(`la fecha tiene que ser año-mes-día, y es '${date}'`);
    if (!sources.length) wrong.push('no dice de dónde sale');
    for (const s of sources) if (!/^https:\/\//.test(s) && !exists(s)) wrong.push(`no existe su fuente '${s}'`);
    return wrong.map((w) => `«${what}»: ${w}`);
  });
}
