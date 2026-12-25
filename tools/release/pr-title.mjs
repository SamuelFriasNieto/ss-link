// Comprueba el título de un PR (ADR 0017). Los PR se unen con squash: el título es el commit en main, y release-please
// saca de él el número de la versión (feat sube el segundo, fix el tercero) y la línea del changelog.
// Los mensajes van en inglés: los lee quien colabora desde fuera.
// La usa .github/workflows/pr-title.yml:
//   PR_TITLE="fix(desktop): …" node tools/release/pr-title.mjs
import { fileURLToPath } from 'node:url';

const TYPES = ['feat', 'fix', 'perf', 'revert', 'refactor', 'docs', 'test', 'chore', 'build', 'ci', 'style'];
const FORMAT = new RegExp(`^(${TYPES.join('|')})(\\([^()\\s]+\\))?!?: \\S`);

/** null si `title` sigue Conventional Commits; si no, qué le pasa. */
export function titleProblem(title) {
  if (FORMAT.test(title)) return null;
  return `The PR title must look like "type(scope): description" (the scope is optional), with type one of ${TYPES.join(', ')}. Got: "${title}"`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problem = titleProblem(process.env.PR_TITLE ?? '');
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  console.log('The PR title is valid.');
}
