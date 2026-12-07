// Criterio de revisión (ADR 0012): ¿este cambio necesita la revisión del agente revisor?

export const REVIEW_LINE_THRESHOLD = 20;

/** Rutas que son contrato: cualquier cambio, por pequeño que sea, necesita revisión. */
const CONTRACT = [
  /^packages\/core\/src\//,
  /^packages\/families\/[^/]+\/src\/capabilities\.ts$/,
  /^packages\/families\/[^/]+\/src\/wire\//,
  /^tools\/layers\/rules\.mjs$/,
];

/** Rutas que no cuentan como líneas de código. */
const NOT_CODE = [/\.md$/i, /^docs\//, /(^|\/)pnpm-lock\.yaml$/, /\.test\.[a-z]+$/, /(^|\/)test\//, /(^|\/)fixtures\//];

const isNewPackage = (c) => c.status === 'A' && /^packages\/.+\/package\.json$/.test(c.path);
const isContract = (c) => isNewPackage(c) || (!NOT_CODE.some((re) => re.test(c.path)) && CONTRACT.some((re) => re.test(c.path)));

/** @param {{ path: string, added: number, removed: number, status: string }[]} changes */
export function classifyChange(changes) {
  const contract = changes.filter(isContract).map((c) => c.path);
  if (contract.length) return { needsReview: true, reason: `toca un contrato: ${contract.join(', ')}` };
  const lines = changes.filter((c) => !NOT_CODE.some((re) => re.test(c.path))).reduce((n, c) => n + c.added + c.removed, 0);
  if (lines >= REVIEW_LINE_THRESHOLD) return { needsReview: true, reason: `${lines} líneas de código desde la última revisión` };
  return { needsReview: false, reason: lines ? `cambio minúsculo (${lines} líneas de código)` : 'sin cambios de código' };
}
