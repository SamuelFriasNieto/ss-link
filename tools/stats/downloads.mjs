// Envía a PostHog cuántas veces se ha descargado el instalador de cada versión (docs/estadisticas.md). Lo lanza cada
// día .github/workflows/stats.yml. GitHub solo da el total acumulado: las descargas de un día son la resta entre dos.
import { pathToFileURL } from 'node:url';

const INSTALLER = 'ss-link-Setup.exe';
const PAGE = 100;
/** Se lanza de madrugada y cuenta para el día anterior, aunque GitHub la retrase unas horas. */
const HALF_DAY_MS = 12 * 3_600_000;

/** Las descargas del instalador en cada versión de la app. Lo demás son actualizaciones y núcleos, no gente nueva. */
export function countInstallers(releases) {
  return releases.flatMap((r) =>
    r.assets.filter((a) => a.name === INSTALLER).map((a) => ({ version: r.tag_name.replace(/^v/, ''), downloads: a.download_count })),
  );
}

async function allReleases(repo, token, request) {
  const all = [];
  for (let page = 1; ; page++) {
    const res = await request(`https://api.github.com/repos/${repo}/releases?per_page=${PAGE}&page=${page}`, {
      headers: { Accept: 'application/vnd.github+json', ...(token && { Authorization: `Bearer ${token}` }) },
    });
    if (!res.ok) throw new Error(`GitHub no da las versiones: ${res.status}`);
    const some = await res.json();
    all.push(...some);
    if (some.length < PAGE) return all;
  }
}

export async function run(env, request = fetch, now = Date.now()) {
  if (!env.POSTHOG_KEY) return console.log('Sin POSTHOG_KEY: no se envía nada.');
  const counts = countInstallers(await allReleases(env.GITHUB_REPOSITORY, env.GITHUB_TOKEN, request));
  const res = await request('https://eu.i.posthog.com/batch/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: env.POSTHOG_KEY,
      batch: counts.map((properties) => ({
        event: 'installer_downloads',
        distinct_id: 'github',
        timestamp: new Date(now - HALF_DAY_MS).toISOString(),
        properties: { ...properties, $process_person_profile: false, $geoip_disable: true },
      })),
    }),
  });
  if (!res.ok) throw new Error(`PostHog no acepta los eventos: ${res.status}`);
  console.log(`${counts.reduce((n, c) => n + c.downloads, 0)} descargas en ${counts.length} versiones.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await run(process.env);
