// Qué servidor de salas usa la app (ADR 0014). La CSP de la ventana solo deja conectar con el configurado y con uno
// local, así que `--rooms-url` solo vale para un servidor local de desarrollo.

import { isRoomsServerUrl } from '../build/csp';

const LOCAL = /^ws:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/?$/;

const trim = (url: string) => url.replace(/\/+$/, '');

/** La dirección de `--rooms-url` si es un servidor local; si no, la configurada (solo `wss://`); null si no hay. */
export function pickRoomsUrl(flag: string | undefined, configured: string): string | null {
  if (flag !== undefined && LOCAL.test(flag)) return trim(flag);
  return isRoomsServerUrl(configured) ? trim(configured) : null;
}
