// Qué servidor de salas usa la app (ADR 0014). La CSP de la ventana solo deja conectar con el configurado y con uno
// local, así que `--rooms-url` solo vale para un servidor local de desarrollo.
import { isRoomsServerUrl } from '../build/csp';

const LOCAL = /^ws:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/?$/;

const trim = (url: string) => url.replace(/\/+$/, '');

/**
 * La dirección de `--rooms-url` si es un servidor local; si no, la configurada (solo `wss://` y un host); null si no
 * hay. `ignoredFlag`: se pasó `--rooms-url` y no vale (quien crea estar probando en local acabaría en la sala real).
 * `release`: la versión publicada, cuya CSP no deja conectar con un servidor local.
 */
export function pickRoomsUrl(flag: string | undefined, configured: string, { release = false } = {}): { url: string | null; ignoredFlag: boolean } {
  if (flag !== undefined && !release && LOCAL.test(flag)) return { url: trim(flag), ignoredFlag: false };
  return { url: isRoomsServerUrl(configured) ? trim(configured) : null, ignoredFlag: flag !== undefined };
}
