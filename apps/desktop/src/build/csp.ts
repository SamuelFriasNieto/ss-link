// CSP de la ventana (la genera build.mjs, que carga este archivo con Node: no puede importar nada). La ventana lleva la
// conexión con el servidor de salas (ADR 0013), así que `connect-src` deja conectar con el configurado y con uno local
// de desarrollo; con nada más.

/**
 * La forma de la dirección del servidor de salas publicado (ADR 0014): `wss://` y un nombre de host (con puerto), nada
 * más. La usa también la elección del servidor (main/rooms-url.ts): si una aceptara algo que la otra no, la app
 * intentaría conectar con un servidor que la CSP bloquea.
 */
export const isRoomsServerUrl = (url: string) => /^wss:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/?$/.test(url);

export function contentSecurityPolicy(roomsUrl: string): string {
  const rooms = isRoomsServerUrl(roomsUrl) ? [new URL(roomsUrl).origin] : [];
  const connect = ["'self'", ...rooms, 'ws://localhost:*', 'ws://127.0.0.1:*'].join(' ');
  return `default-src 'self'; script-src 'self'; style-src 'self'; connect-src ${connect}`;
}
