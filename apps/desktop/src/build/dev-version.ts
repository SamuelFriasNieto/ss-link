// Qué versión enseña la app de desarrollo (la usa build.mjs, que carga este archivo con Node: no puede importar nada).
// El número de package.json solo dice cuál fue la última versión (lo pone release-please, ADR 0017): git dice además
// cuántos commits van desde ella.

/** `described`: lo que da `git describe --tags --long --dirty`, o null si no se puede saber. */
export function devVersion(described: string | null): string {
  const m = /^v(\S+?)-(\d+)-g([0-9a-f]+)(-dirty)?$/.exec(described?.trim() ?? '');
  if (!m) return 'Desarrollo';
  const [, version, ahead, commit, dirty] = m;
  const more = ahead === '0' ? '' : ` más ${ahead} ${ahead === '1' ? 'commit' : 'commits'}`;
  return `Desarrollo: ${version}${more} (${commit}${dirty ? ', con cambios sin commit' : ''})`;
}
