// Criterio de revisión (ADR 0034): ¿qué revisión necesita este cambio? none | light (revisor-ligero) | full (revisor).

export const REVIEW_LINE_THRESHOLD = 20;
/** Un cambio solo de interfaz por debajo de este tamaño no se revisa: se ve al probar la app. */
export const UI_LINE_THRESHOLD = 80;

/** Rutas que son contrato: cualquier cambio, por pequeño que sea, necesita la revisión completa. */
const CONTRACT = [
  /^packages\/core\/src\//,
  /^packages\/families\/[^/]+\/src\/capabilities\.ts$/,
  /^packages\/families\/[^/]+\/src\/wire\//,
  /^packages\/families\/pokemon\/src\/trade\.ts$/, // la capacidad de los intercambios y la ficha que llega del otro
  // formatos de red que no están en la familia: un fallo deja sin entenderse a amigos con versiones distintas de la app
  /^packages\/adapters\/network-[^/]+\/src\/protocol\.ts$/,
  /^apps\/rooms-server\/src\/room\.ts$/,
  /^packages\/features\/.+\/wire\.ts$/,
  /^packages\/features\/friend-panel\/src\/logic\/state\.ts$/,
  /^packages\/features\/friends-on-map\/src\/logic\/index\.ts$/,
  /^apps\/desktop\/src\/renderer\/room-chat\.ts$/,
  /^packages\/adapters\/storage-[^/]+\/src\//, // escribe la partida guardada
];

/**
 * El propio harness: la puerta, las reglas de capas y de lint, qué versión se reparte a los jugadores y con qué número (ADR 0017), los permisos y agentes de Claude Code, las reglas para
 * agentes (CLAUDE.md de la raíz), los ganchos de git (package.json de la raíz), la caché de las comprobaciones y la CI. Siempre con revisión completa, aunque sea
 * una línea, un test o un .md: un agente bloqueado por una comprobación no debe poder debilitarla sin que nadie lo vea.
 */
const HARNESS = [
  /^tools\/harness\//,
  /^tools\/layers\//,
  /^tools\/release\//,
  /^release-please-config\.json$/,
  /^\.release-please-manifest\.json$/,
  /^\.claude\//,
  /^\.github\//,
  /^CLAUDE\.md$/,
  /^package\.json$/,
  /^\.oxlintrc\.json$/,
  /^\.oxfmtrc\.json$/,
  /^tsconfig\.base\.json$/,
  /^turbo\.json$/, // qué comprobaciones se pueden saltar
];

/** ¿Es `path` parte del harness? */
export const isHarnessPath = (path) => HARNESS.some((re) => re.test(path.replaceAll('\\', '/')));

/** Rutas que no cuentan como líneas de código. */
const NOT_CODE = [/\.md$/i, /^docs\//, /(^|\/)pnpm-lock\.yaml$/, /\.test\.[a-z]+$/, /(^|\/)test\//, /(^|\/)fixtures\//];

/** Interfaz: lo que se ve al probar la app (componentes y estilos). La lógica de la ventana (`renderer/*.ts`) no. */
const UI = [/\/src\/ui\/.+\.tsx$/, /^apps\/[^/]+\/src\/renderer\/.+\.(tsx|html)$/, /\.css$/i];

const isNewPackage = (c) => c.status === 'A' && /^packages\/.+\/package\.json$/.test(c.path);
const isContract = (c) => isNewPackage(c) || (!NOT_CODE.some((re) => re.test(c.path)) && CONTRACT.some((re) => re.test(c.path)));

const RANK = { none: 0, light: 1, full: 2 };
/** El más exigente de dos niveles. */
export const maxLevel = (a, b) => (RANK[a] >= RANK[b] ? a : b);

/**
 * @param {{ path: string, added: number, removed: number, status: string }[]} changes
 * @returns {{ level: 'none'|'light'|'full', reason: string }}
 */
export function classifyChange(changes) {
  const harness = changes.filter((c) => isHarnessPath(c.path)).map((c) => c.path);
  if (harness.length) return { level: 'full', reason: `toca el harness: ${harness.join(', ')}` };
  const contract = changes.filter(isContract).map((c) => c.path);
  if (contract.length) return { level: 'full', reason: `toca un contrato: ${contract.join(', ')}` };
  const code = changes.filter((c) => !NOT_CODE.some((re) => re.test(c.path)));
  const lines = code.reduce((n, c) => n + c.added + c.removed, 0);
  if (lines < REVIEW_LINE_THRESHOLD) {
    return { level: 'none', reason: lines ? `cambio minúsculo (${lines} líneas de código)` : 'sin cambios de código' };
  }
  if (code.every((c) => UI.some((re) => re.test(c.path))) && lines < UI_LINE_THRESHOLD) {
    return { level: 'none', reason: `solo interfaz (${lines} líneas)` };
  }
  return { level: 'light', reason: `${lines} líneas de código desde la última revisión` };
}
