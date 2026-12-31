// Una versión publicada de un núcleo no se cambia: si un PR cambia el núcleo sin subir SSLINK_BUILD, al unirlo no se
// publicaría nada y la app seguiría con el de antes sin que nadie lo notara. Un cambio de build.sh que deja el núcleo
// igual (que funcione en otro Bash, un comentario) se declara con la etiqueta `core-unchanged` en el PR: solo puede
// ponerla quien mantiene el repositorio. Los parches y source.env siempre piden versión nueva.
// Los mensajes van en inglés: los lee quien colabora desde fuera.
// Lo usan los workflows de los núcleos (core.yml, core-azahar.yml y core-mgba.yml), con GH_TOKEN, TAG y PR_NUMBER:
//   node tools/release/core-version.mjs melonds
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const UNCHANGED_LABEL = 'core-unchanged';

/**
 * `isPublished` y `labels` preguntan a GitHub, así que solo se llaman si hacen falta.
 * @param {{ core: string, tag: string, changed: string[], isPublished: () => boolean, labels: () => string[] }} pr
 * @returns {{ ok: boolean, message: string }}
 */
export function checkCoreVersion({ core, tag, changed, isPublished, labels }) {
  if (changed.length === 0) return { ok: true, message: 'This PR does not change the core.' };
  if (!isPublished()) return { ok: true, message: `${tag} is not published yet.` };
  const bump = `${tag} is already published and this PR changes ${changed.join(', ')}: raise SSLINK_BUILD in tools/core/${core}/source.env.`;
  if (changed.some((path) => path !== `tools/core/${core}/build.sh`)) return { ok: false, message: bump };
  if (labels().includes(UNCHANGED_LABEL)) {
    return { ok: true, message: `Only build.sh changes, and the "${UNCHANGED_LABEL}" label says the core stays the same: ${tag} is kept.` };
  }
  return {
    ok: false,
    message: `${bump} If the built core stays the same, a maintainer can add the "${UNCHANGED_LABEL}" label instead and re-run this job.`,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const core = process.argv[2];
  const { TAG: tag, PR_NUMBER, GITHUB_BASE_REF, GITHUB_REPOSITORY } = process.env;
  if (!core || !tag || !PR_NUMBER || !GITHUB_BASE_REF || !GITHUB_REPOSITORY) {
    throw new Error('Faltan el núcleo (melonds, azahar o mgba) o las variables TAG, PR_NUMBER, GITHUB_BASE_REF y GITHUB_REPOSITORY.');
  }
  const lines = (command, args) => execFileSync(command, args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const paths = ['patches', 'source.env', 'build.sh'].map((name) => `tools/core/${core}/${name}`);
  const { ok, message } = checkCoreVersion({
    core,
    tag,
    changed: lines('git', ['diff', '--name-only', `origin/${GITHUB_BASE_REF}...HEAD`, '--', ...paths]),
    isPublished: () => spawnSync('gh', ['release', 'view', tag, '--repo', GITHUB_REPOSITORY]).status === 0,
    // Se preguntan ahora y no se leen del evento: al relanzar el job, el evento sigue siendo el de antes de la etiqueta.
    labels: () => lines('gh', ['api', '--paginate', `repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/labels`, '--jq', '.[].name']),
  });
  console.log(ok ? message : `::error::${message}`);
  if (!ok) process.exit(1);
}
