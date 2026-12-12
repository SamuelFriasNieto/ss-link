// Criterio de revisión (ADR 0012): ¿este cambio necesita la revisión del agente revisor?

export const REVIEW_LINE_THRESHOLD = 20;

/** Rutas que son contrato: cualquier cambio, por pequeño que sea, necesita revisión. */
const CONTRACT = [
  /^packages\/core\/src\//,
  /^packages\/families\/[^/]+\/src\/capabilities\.ts$/,
  /^packages\/families\/[^/]+\/src\/wire\//,
];

/**
 * El propio harness: la puerta, las reglas de capas y de lint, qué versión se reparte sola a los jugadores (ADR 0017), los permisos y agentes de Claude Code, las reglas para
 * agentes (CLAUDE.md de la raíz), el gancho de git (package.json de la raíz) y la CI. Siempre con revisión, aunque sea
 * una línea, un test o un .md: un agente bloqueado por una comprobación no debe poder debilitarla sin que nadie lo vea.
 */
const HARNESS = [
  /^tools\/harness\//,
  /^tools\/layers\//,
  /^tools\/release\//,
  /^\.claude\//,
  /^\.github\//,
  /^CLAUDE\.md$/,
  /^package\.json$/,
  /^eslint\.config\.mjs$/,
  /^tsconfig\.base\.json$/,
];

/** Rutas que no cuentan como líneas de código. */
const NOT_CODE = [/\.md$/i, /^docs\//, /(^|\/)pnpm-lock\.yaml$/, /\.test\.[a-z]+$/, /(^|\/)test\//, /(^|\/)fixtures\//];

const isNewPackage = (c) => c.status === 'A' && /^packages\/.+\/package\.json$/.test(c.path);
const isContract = (c) => isNewPackage(c) || (!NOT_CODE.some((re) => re.test(c.path)) && CONTRACT.some((re) => re.test(c.path)));

/** @param {{ path: string, added: number, removed: number, status: string }[]} changes */
export function classifyChange(changes) {
  const harness = changes.filter((c) => HARNESS.some((re) => re.test(c.path))).map((c) => c.path);
  if (harness.length) return { needsReview: true, reason: `toca el harness: ${harness.join(', ')}` };
  const contract = changes.filter(isContract).map((c) => c.path);
  if (contract.length) return { needsReview: true, reason: `toca un contrato: ${contract.join(', ')}` };
  const lines = changes.filter((c) => !NOT_CODE.some((re) => re.test(c.path))).reduce((n, c) => n + c.added + c.removed, 0);
  if (lines >= REVIEW_LINE_THRESHOLD) return { needsReview: true, reason: `${lines} líneas de código desde la última revisión` };
  return { needsReview: false, reason: lines ? `cambio minúsculo (${lines} líneas de código)` : 'sin cambios de código' };
}
