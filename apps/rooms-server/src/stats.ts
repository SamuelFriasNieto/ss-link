// Estadísticas del servidor de salas (docs/estadisticas.md): cada 5 minutos, un evento a PostHog con cuánta gente
// hay en las salas y qué parte del plan gratuito de Cloudflare se ha gastado hoy. Solo números: ni códigos de sala, ni
// nombres, ni juegos. Sin `POSTHOG_KEY` no se cuenta ni se envía nada.

/** Lo que usamos de otro Durable Object. */
export interface Stub {
  fetch(request: Request): Promise<Response>;
}

export interface StatsEnv {
  ROOMS?: { idFromString(id: string): unknown; get(id: unknown): Stub };
  CENSUS?: { idFromName(name: string): unknown; get(id: unknown): Stub };
  /** La clave de proyecto de PostHog. */
  POSTHOG_KEY?: string;
  /** Para probar en local; si no, PostHog en la UE. */
  POSTHOG_HOST?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  /** Permiso «Account Analytics: Read», y nada más. */
  CLOUDFLARE_ANALYTICS_TOKEN?: string;
}

type Send = (url: string, init: RequestInit) => Promise<Response>;

/** Lo que usamos del estado del Durable Object del censo. */
export interface CensusState {
  storage: {
    get(key: string): Promise<unknown>;
    put(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<unknown>;
    list(): Promise<Map<string, unknown>>;
  };
}

interface Row {
  players: number;
  /** Cuándo lo dijo la sala. */
  at: number;
}

const STALE_MS = 3_600_000;
/** A cuántas salas se pregunta como mucho cada vez: las que falten, en la siguiente. */
const ASK_MAX = 40;

/** El enlace con el censo. */
export const census = (env: StatsEnv): Stub => env.CENSUS!.get(env.CENSUS!.idFromName('all'));

/** La sala `room` (el id de su Durable Object, no su código) tiene ahora `players` jugadores. */
export async function tellCensus(to: Stub, room: string, players: number): Promise<void> {
  await to.fetch(new Request('https://census/', { method: 'POST', body: JSON.stringify({ room, players }) }));
}

/**
 * Cuánta gente hay en cada sala; solo hay uno. Son las salas las que avisan, al entrar o salir alguien: preguntar a
 * todas cada 5 minutos las despertaría y gastaría el mismo cupo que se quiere vigilar. Una baja se puede perder (al
 * publicar el servidor se cortan todas las conexiones), así que a la que lleva una hora callada sí se le pregunta. Si se
 * pierde el aviso de una sala nueva, no cuenta hasta que entre o salga alguien más.
 */
export class CensusObject {
  constructor(
    private readonly state: CensusState,
    private readonly env: StatsEnv,
  ) {}

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'POST') {
      const { room, players } = (await request.json()) as { room: string; players: number };
      await this.write(room, players);
      return new Response();
    }
    await this.askStale();
    const rows = [...(await this.rows()).values()];
    return Response.json({ players: rows.reduce((n, r) => n + r.players, 0), rooms: rows.length });
  }

  private rows() {
    return this.state.storage.list() as Promise<Map<string, Row>>;
  }

  private async write(room: string, players: number): Promise<void> {
    if (players > 0) await this.state.storage.put(room, { players, at: Date.now() } satisfies Row);
    else await this.state.storage.delete(room);
  }

  private async askStale(): Promise<void> {
    const stale = [...(await this.rows())]
      .filter(([, row]) => Date.now() - row.at > STALE_MS)
      .sort(([, a], [, b]) => a.at - b.at)
      .slice(0, ASK_MAX);
    await Promise.all(
      stale.map(async ([room, { at }]) => {
        try {
          const ns = this.env.ROOMS!;
          const { players } = (await (await ns.get(ns.idFromString(room)).fetch(new Request('https://room/'))).json()) as { players: number };
          const now = (await this.state.storage.get(room)) as Row | undefined;
          if (now?.at === at) await this.write(room, players); // si ha avisado mientras tanto, vale el aviso
        } catch {
          // no contesta: se queda como estaba y se le vuelve a preguntar en la siguiente
        }
      }),
    );
  }
}

/** Peticiones a Durable Objects que da el plan gratuito al día, para toda la cuenta. */
const FREE_REQUESTS = 100_000;
/** Las métricas cuentan cada mensaje de WebSocket recibido; el cupo, uno de cada 20. */
const MESSAGES_PER_REQUEST = 20;

interface UsageAnswer {
  data?: { viewer: { accounts: { durableObjectsInvocationsAdaptiveGroups: { dimensions: { type: string }; sum: { requests: number } }[] }[] } } | null;
  errors?: { message: string }[] | null;
}

/** Lo gastado hoy (el día de Cloudflare, en UTC) y qué tanto por ciento del plan gratuito es; null sin permiso configurado. */
export async function planUsage(env: StatsEnv, send: Send, now: number): Promise<{ requests: number; plan_used: number } | null> {
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_ANALYTICS_TOKEN) return null;
  const today = new Date(now).toISOString().slice(0, 10);
  const query = `{ viewer { accounts(filter: { accountTag: ${JSON.stringify(env.CLOUDFLARE_ACCOUNT_ID)} }) {
    durableObjectsInvocationsAdaptiveGroups(filter: { date_geq: "${today}" }, limit: 1000) { dimensions { type } sum { requests } }
  } } }`;
  const res = await send('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_ANALYTICS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`Cloudflare no da las métricas: ${res.status}`);
  const answer = (await res.json()) as UsageAnswer;
  const account = answer.data?.viewer.accounts[0];
  if (answer.errors?.length || !account) throw new Error(`Cloudflare no da las métricas: ${answer.errors?.[0]?.message ?? 'la cuenta no existe'}`);
  let requests = 0;
  for (const g of account.durableObjectsInvocationsAdaptiveGroups) {
    requests += g.dimensions.type === 'hibernation' ? g.sum.requests / MESSAGES_PER_REQUEST : g.sum.requests;
  }
  return { requests: Math.round(requests), plan_used: Math.round((requests / FREE_REQUESTS) * 1000) / 10 };
}

/** Lo que falle va al registro de Cloudflare y no impide enviar lo demás. */
const orNothing = (what: string, value: Promise<object | null>) =>
  value.catch((err: unknown) => {
    console.error(`${what}:`, err);
    return null;
  });

/** El evento de cada 5 minutos. Si PostHog no lo acepta, falla: así se ve en los eventos del Worker. */
export async function sendStats(env: StatsEnv, send: Send, now: number): Promise<void> {
  if (!env.POSTHOG_KEY) return;
  const [online, plan] = await Promise.all([
    orNothing('No se sabe cuánta gente hay', (async () => (await census(env).fetch(new Request('https://census/'))).json() as Promise<object>)()),
    orNothing('No se sabe cuánto cupo se ha gastado', planUsage(env, send, now)),
  ]);
  const res = await send(`${env.POSTHOG_HOST ?? 'https://eu.i.posthog.com'}/i/v0/e/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: env.POSTHOG_KEY,
      event: 'rooms_status',
      distinct_id: 'rooms-server',
      timestamp: new Date(now).toISOString(),
      properties: { ...online, ...plan, $process_person_profile: false, $geoip_disable: true },
    }),
  });
  if (!res.ok) throw new Error(`PostHog no acepta el evento: ${res.status}`);
}
