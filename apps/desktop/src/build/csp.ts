// CSP de la ventana (la genera build.mjs, que carga este archivo con Node: no puede importar nada). La ventana lleva la
// conexión con el servidor de salas (ADR 0013), así que `connect-src` deja conectar con el configurado y, en
// desarrollo, con uno local; con nada más.

/**
 * La forma de la dirección del servidor de salas publicado (ADR 0014): `wss://` y un nombre de host (con puerto), nada
 * más. La usa también la elección del servidor (main/rooms-url.ts): si una aceptara algo que la otra no, la app
 * intentaría conectar con un servidor que la CSP bloquea.
 */
export function isRoomsServerUrl(url: string): boolean {
  const m = /^wss:\/\/[A-Za-z0-9.-]+(?::(\d{1,5}))?\/?$/.exec(url);
  if (!m || (m[1] !== undefined && (Number(m[1]) < 1 || Number(m[1]) > 65535))) return false;
  try {
    new URL(url); // hosts que la forma admite pero no son válidos (999.1.1.1, 1.2.3.4.5…)
    return true;
  } catch {
    return false;
  }
}

/** `release`: la versión publicada, que no deja conectar con un servidor local. */
export function contentSecurityPolicy(roomsUrl: string, { release = false } = {}): string {
  const rooms = isRoomsServerUrl(roomsUrl) ? [new URL(roomsUrl).origin] : [];
  const local = release ? [] : ['ws://localhost:*', 'ws://127.0.0.1:*'];
  const connect = ["'self'", ...rooms, ...local].join(' ');
  return `default-src 'self'; script-src 'self'; style-src 'self'; connect-src ${connect}`;
}
