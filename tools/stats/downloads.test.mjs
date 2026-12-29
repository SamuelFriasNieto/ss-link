import { expect, test } from 'vitest';
import { countInstallers, run } from './downloads.mjs';

const release = (tag, ...assets) => ({ tag_name: tag, assets: assets.map(([name, download_count]) => ({ name, download_count })) });
const RELEASES = [
  release('v0.12.0', ['RELEASES', 7], ['ss-link-Setup.exe', 12], ['sslink-0.12.0-full.nupkg', 2]),
  release('core-1.4.0-sslink.1', ['melondsds_libretro-sslink-win64.zip', 588]),
  release('v0.11.0', ['ss-link-Setup.exe', 4]),
];

test('solo cuenta el instalador, por versión: ni las actualizaciones ni los núcleos', () => {
  expect(countInstallers(RELEASES)).toEqual([
    { version: '0.12.0', downloads: 12 },
    { version: '0.11.0', downloads: 4 },
  ]);
});

/** GitHub con sus páginas de 100, y PostHog, que guarda lo que le llega. */
const internet = (pages, posthog = 200) => {
  const sent = [];
  const request = async (url, init) => {
    if (url.startsWith('https://api.github.com/')) return Response.json(pages[Number(new URL(url).searchParams.get('page')) - 1] ?? []);
    sent.push({ url, body: JSON.parse(init.body) });
    return new Response('{}', { status: posthog });
  };
  return { sent, request };
};
const env = { POSTHOG_KEY: 'phc_x', GITHUB_REPOSITORY: 'yo/ss-link', GITHUB_TOKEN: 't' };

test('lo envía de una vez, sin perfil ni ubicación y con la fecha del día que acaba de terminar', async () => {
  const full = Array.from({ length: 100 }, (_, i) => release(`v1.0.${i}`, ['ss-link-Setup.exe', 2]));
  const { sent, request } = internet([full, RELEASES]);
  await run(env, request, Date.UTC(2026, 11, 29, 3, 17));
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toBe('https://eu.i.posthog.com/batch/');
  expect(sent[0].body.api_key).toBe('phc_x');
  expect(sent[0].body.batch).toHaveLength(102);
  expect(sent[0].body.batch[100]).toEqual({
    event: 'installer_downloads',
    distinct_id: 'github',
    timestamp: '2026-12-28T15:17:00.000Z',
    properties: { version: '0.12.0', downloads: 12, $process_person_profile: false, $geoip_disable: true },
  });
});

test('sin clave no hace nada (el repositorio de quien colabora)', async () => {
  const { sent, request } = internet([RELEASES]);
  await run({ ...env, POSTHOG_KEY: '' }, request);
  expect(sent).toEqual([]);
});

test('falla si GitHub o PostHog no contestan bien', async () => {
  await expect(run(env, async () => new Response('', { status: 403 }))).rejects.toThrow('403');
  await expect(run(env, internet([RELEASES], 401).request)).rejects.toThrow('401');
});
