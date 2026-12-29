import { afterEach, describe, expect, test, vi } from 'vitest';
import { Usage, type UsageDeps } from '../../src/main/usage';

const NOON = Date.UTC(2026, 11, 28, 12);
const DAY = 86_400_000;

const setup = (over: Partial<UsageDeps> = {}) => {
  const sent: { url: string; body: { api_key: string; event: string; distinct_id: string; properties: Record<string, unknown> } }[] = [];
  let day: unknown;
  const usage = new Usage({
    key: 'phc_x',
    version: '0.13.0',
    send: async (url, init) => (sent.push({ url, body: JSON.parse(init.body as string) }), new Response('{}')),
    lastDay: () => day,
    remember: (d) => void (day = d),
    ...over,
  });
  return { sent, usage };
};

afterEach(() => vi.restoreAllMocks());

describe('Usage (el aviso anónimo al iniciar un juego, ADR 0079)', () => {
  test('envía el juego, la versión y si es el primero del día, y nada más', async () => {
    const { sent, usage } = setup();
    await usage.started('soul-silver', NOON);
    expect(sent).toEqual([
      {
        url: 'https://eu.i.posthog.com/i/v0/e/',
        body: {
          api_key: 'phc_x',
          event: 'game_started',
          distinct_id: expect.any(String),
          properties: { game: 'soul-silver', app_version: '0.13.0', first_today: true, $process_person_profile: false, $geoip_disable: true },
        },
      },
    ]);
  });

  test('solo el primero de cada día (en UTC, como los cuenta PostHog) lleva first_today', async () => {
    const { sent, usage } = setup();
    for (const at of [NOON, NOON + 1, NOON + DAY]) await usage.started('platinum', at);
    expect(sent.map((s) => s.body.properties.first_today)).toEqual([true, false, true]);
  });

  test('cada envío lleva un identificador distinto: no se puede seguir a nadie', async () => {
    const { sent, usage } = setup();
    await usage.started('platinum', NOON);
    await usage.started('platinum', NOON);
    expect(sent[0]!.body.distinct_id).not.toBe(sent[1]!.body.distinct_id);
  });

  test('de una ROM que no se reconoce no dice nada más', async () => {
    const { sent, usage } = setup();
    await usage.started(null, NOON);
    expect(sent[0]!.body.properties.game).toBe('unknown');
  });

  test('sin clave (en desarrollo y en las pruebas) no envía nada', async () => {
    const { sent, usage } = setup({ key: null });
    await usage.started('platinum', NOON);
    expect(sent).toEqual([]);
  });

  test.each([
    ['sin internet', () => Promise.reject(new Error('sin red'))],
    ['si PostHog lo rechaza', async () => new Response('', { status: 500 })],
  ])('%s no falla, y el siguiente sigue siendo el primero del día', async (_name, send) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const remember = vi.fn();
    const { usage } = setup({ send, remember });
    await usage.started('platinum', NOON);
    expect(remember).not.toHaveBeenCalled();
  });

  test('dos juegos abiertos antes de que conteste PostHog: solo el primero es el primero del día', async () => {
    const { sent, usage } = setup();
    await Promise.all([usage.started('platinum', NOON), usage.started('x', NOON)]);
    expect(sent.map((s) => s.body.properties.first_today)).toEqual([true, false]);
  });

  test('si el primero no llega, lo será el siguiente', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first: unknown[] = [];
    let ok = false;
    const { usage } = setup({
      send: async (_url, init) => (first.push(JSON.parse(init.body as string).properties.first_today), new Response('', { status: ok ? 200 : 500 })),
    });
    await usage.started('platinum', NOON);
    ok = true;
    await usage.started('platinum', NOON);
    expect(first).toEqual([true, true]);
  });

  test('si no se puede apuntar el día, tampoco falla', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { usage } = setup({
      remember: () => {
        throw new Error('disco lleno');
      },
    });
    await expect(usage.started('platinum', NOON)).resolves.toBeUndefined();
  });
});
