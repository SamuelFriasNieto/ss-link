import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { DISCORD_URL } from '../../src/main/links';

test('el enlace al Discord pasa por la redirección de la web: una app instalada no puede cambiarlo', () => {
  const { origin, pathname } = new URL(DISCORD_URL);
  expect(origin).toBe('https://ss-link-app.vercel.app');
  const { redirects } = JSON.parse(readFileSync('../site/src/vercel.json', 'utf8')) as { redirects: { source: string }[] };
  expect(redirects.map((r) => r.source)).toContain(pathname);
});
