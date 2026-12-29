import { afterEach, describe, expect, test, vi } from 'vitest';
import { CensusObject, planUsage, sendStats, type CensusState, type StatsEnv } from './stats';

const HOUR = 3_600_000;

/** El almacenamiento de un Durable Object, de mentira. */
const fakeState = () => {
  const rows = new Map<string, unknown>();
  const state: CensusState = {
    storage: {
      get: async (k) => structuredClone(rows.get(k)),
      put: async (k, v) => void rows.set(k, structuredClone(v)),
      delete: async (k) => rows.delete(k),
      list: async () => structuredClone(rows),
    },
  };
  return { rows, state };
};

/** Salas que contestan cuánta gente tienen. */
const rooms = (counts: Record<string, number | (() => Promise<Response>)>, asked: string[] = []): StatsEnv => ({
  ROOMS: {
    idFromString: (id) => id,
    get: (id) => ({
      fetch: async () => {
        asked.push(id as string);
        const c = counts[id as string];
        return typeof c === 'function' ? c() : Response.json({ players: c ?? 0 });
      },
    }),
  },
});

const report = (census: CensusObject, room: string, players: number) =>
  census.fetch(new Request('https://census/', { method: 'POST', body: JSON.stringify({ room, players }) }));
const totals = async (census: CensusObject) => (await census.fetch(new Request('https://census/'))).json();

afterEach(() => vi.useRealTimers());

describe('CensusObject (cuánta gente hay en todas las salas)', () => {
  test('suma lo último que ha dicho cada sala, y una vacía no deja nada guardado', async () => {
    const { rows, state } = fakeState();
    const census = new CensusObject(state, rooms({}));
    await report(census, 'a', 1);
    await report(census, 'a', 3);
    await report(census, 'b', 2);
    expect(await totals(census)).toEqual({ players: 5, rooms: 2 });
    await report(census, 'a', 0);
    expect(await totals(census)).toEqual({ players: 2, rooms: 1 });
    expect([...rows.keys()]).toEqual(['b']);
  });

  test('a una sala que lleva una hora sin decir nada le pregunta, por si su baja se perdió', async () => {
    vi.useFakeTimers({ now: 0 });
    const asked: string[] = [];
    const census = new CensusObject(fakeState().state, rooms({ gone: 0, long: 2 }, asked));
    await report(census, 'gone', 4);
    await report(census, 'long', 3);
    vi.setSystemTime(HOUR - 1);
    expect(await totals(census)).toEqual({ players: 7, rooms: 2 });
    expect(asked).toEqual([]);
    vi.setSystemTime(HOUR + 1);
    expect(await totals(census)).toEqual({ players: 2, rooms: 1 });
    asked.length = 0;
    await totals(census); // ya ha contestado: no se le vuelve a preguntar hasta dentro de una hora
    expect(asked).toEqual([]);
  });

  test('si la sala avisa mientras se le pregunta, vale el aviso', async () => {
    vi.useFakeTimers({ now: 0 });
    const { state } = fakeState();
    const census: CensusObject = new CensusObject(
      state,
      rooms({
        a: async () => {
          await report(census, 'a', 5);
          return Response.json({ players: 1 });
        },
      }),
    );
    await report(census, 'a', 1);
    vi.setSystemTime(HOUR + 1);
    expect(await totals(census)).toEqual({ players: 5, rooms: 1 });
  });

  test('pregunta como mucho a 40 cada vez, empezando por las que más llevan calladas', async () => {
    vi.useFakeTimers({ now: 0 });
    const asked: string[] = [];
    const counts = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`r${i}`, 1]));
    const census = new CensusObject(fakeState().state, rooms(counts, asked));
    for (let i = 0; i <= 40; i++) {
      vi.setSystemTime(40 - i); // r0 es la que ha avisado más tarde, aunque sea la primera de la lista
      await report(census, `r${i}`, 1);
    }
    vi.setSystemTime(2 * HOUR);
    expect(await totals(census)).toEqual({ players: 41, rooms: 41 });
    expect(asked).toHaveLength(40);
    expect(asked).not.toContain('r0');
  });

  test('una sala que no contesta se queda como estaba', async () => {
    vi.useFakeTimers({ now: 0 });
    const census = new CensusObject(fakeState().state, rooms({ a: () => Promise.reject(new Error('caída')) }));
    await report(census, 'a', 2);
    vi.setSystemTime(HOUR + 1);
    expect(await totals(census)).toEqual({ players: 2, rooms: 1 });
  });
});

const usage = (groups: unknown) => Response.json({ data: { viewer: { accounts: [{ durableObjectsInvocationsAdaptiveGroups: groups }] } }, errors: null });
const group = (type: string, requests: number) => ({ dimensions: { type }, sum: { requests } });

describe('planUsage (qué parte del plan gratuito se ha gastado hoy)', () => {
  const env = { CLOUDFLARE_ACCOUNT_ID: 'abc123', CLOUDFLARE_ANALYTICS_TOKEN: 'secreto' };
  const at = Date.UTC(2026, 11, 28, 23, 55);

  test('20 mensajes de WebSocket cuentan como una petición; lo demás, entero', async () => {
    const calls: [string, RequestInit][] = [];
    const request = async (url: string, init: RequestInit) => (calls.push([url, init]), usage([group('hibernation', 400_000), group('http', 5_000)]));
    expect(await planUsage(env, request, at)).toEqual({ requests: 25_000, plan_used: 25 });
    expect(calls[0]![0]).toBe('https://api.cloudflare.com/client/v4/graphql');
    expect(calls[0]![1].headers).toMatchObject({ Authorization: 'Bearer secreto' });
    expect(calls[0]![1].body).toContain('2026-12-28');
    expect(calls[0]![1].body).toContain('abc123');
  });

  test('un día sin nada es un 0 %', async () => {
    expect(await planUsage(env, async () => usage([]), at)).toEqual({ requests: 0, plan_used: 0 });
  });

  test('sin permiso configurado no pregunta', async () => {
    const request = vi.fn();
    expect(await planUsage({}, request, at)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  test('si Cloudflare contesta con un error, lo dice', async () => {
    const refused = async () => Response.json({ data: null, errors: [{ message: 'not authorized' }] });
    await expect(planUsage(env, refused, at)).rejects.toThrow('not authorized');
    await expect(planUsage(env, async () => new Response('', { status: 500 }), at)).rejects.toThrow('500');
  });
});

describe('sendStats (lo que se envía a PostHog cada 5 minutos)', () => {
  const census = (answer: () => Promise<Response>) => ({ idFromName: (n: string) => n, get: () => ({ fetch: answer }) });
  const online = census(async () => Response.json({ players: 6, rooms: 3 }));
  const cloudflare = { CLOUDFLARE_ACCOUNT_ID: 'abc123', CLOUDFLARE_ANALYTICS_TOKEN: 'secreto' };
  const at = Date.UTC(2026, 11, 28, 18, 0);

  /** Contesta por Cloudflare y por PostHog, y guarda lo que le llega a PostHog. */
  const internet = (plan: Response, posthog = new Response('{}')) => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const request = async (url: string, init: RequestInit) => {
      if (url.includes('cloudflare')) return plan;
      sent.push({ url, body: JSON.parse(init.body as string) });
      return posthog;
    };
    return { sent, request };
  };

  test('un solo evento con la gente, las salas y el cupo, sin perfil ni ubicación', async () => {
    const { sent, request } = internet(usage([group('http', 31_000)]));
    await sendStats({ ...cloudflare, POSTHOG_KEY: 'phc_x', CENSUS: online }, request, at);
    expect(sent).toEqual([
      {
        url: 'https://eu.i.posthog.com/i/v0/e/',
        body: {
          api_key: 'phc_x',
          event: 'rooms_status',
          distinct_id: 'rooms-server',
          timestamp: '2026-12-28T18:00:00.000Z',
          properties: { players: 6, rooms: 3, requests: 31_000, plan_used: 31, $process_person_profile: false, $geoip_disable: true },
        },
      },
    ]);
  });

  test('sin clave de PostHog no hace nada', async () => {
    const { sent, request } = internet(usage([]));
    await sendStats({ ...cloudflare, CENSUS: online }, request, at);
    expect(sent).toEqual([]);
  });

  test('si falla una de las dos cuentas, envía la otra', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = internet(new Response('', { status: 500 }));
    await sendStats({ ...cloudflare, POSTHOG_KEY: 'k', CENSUS: online }, a.request, at);
    expect(a.sent[0]!.body.properties).toEqual({ players: 6, rooms: 3, $process_person_profile: false, $geoip_disable: true });
    const b = internet(usage([]));
    await sendStats({ ...cloudflare, POSTHOG_KEY: 'k', CENSUS: census(() => Promise.reject(new Error('caído'))) }, b.request, at);
    expect(b.sent[0]!.body.properties).toEqual({ requests: 0, plan_used: 0, $process_person_profile: false, $geoip_disable: true });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  test('si PostHog no lo acepta, falla, para que se vea en el panel de Cloudflare', async () => {
    const { request } = internet(usage([]), new Response('', { status: 401 }));
    await expect(sendStats({ ...cloudflare, POSTHOG_KEY: 'k', CENSUS: online }, request, at)).rejects.toThrow('401');
  });
});
