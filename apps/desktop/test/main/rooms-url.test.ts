import { describe, expect, test } from 'vitest';
import rooms from '../../rooms.json';
import { pickRoomsUrl } from '../../src/main/rooms-url';

const PROD = 'wss://ss-link-salas.ejemplo.workers.dev';
const url = (flag: string | undefined, configured: string) => pickRoomsUrl(flag, configured).url;

describe('pickRoomsUrl', () => {
  test('sin opción, la dirección configurada (solo wss:// y un host); sin configurar, ninguna', () => {
    expect(pickRoomsUrl(undefined, PROD)).toEqual({ url: PROD, ignoredFlag: false });
    expect(url(undefined, `${PROD}/`)).toBe(PROD);
    expect(url(undefined, '')).toBeNull();
    expect(url(undefined, 'ws://inseguro.example')).toBeNull();
    expect(url(undefined, 'wss://con espacios')).toBeNull();
    expect(url(undefined, 'wss://*')).toBeNull();
    expect(url(undefined, 'wss://a.example/ruta')).toBeNull();
    expect(url(undefined, 'wss://salas.example:8443')).toBe('wss://salas.example:8443');
    expect(url(undefined, 'wss://salas.example:99999')).toBeNull();
  });

  test('--rooms-url solo vale para un servidor local, en desarrollo', () => {
    expect(pickRoomsUrl('ws://127.0.0.1:8787', PROD)).toEqual({ url: 'ws://127.0.0.1:8787', ignoredFlag: false });
    expect(pickRoomsUrl('ws://localhost:8787/', '')).toEqual({ url: 'ws://localhost:8787', ignoredFlag: false });
  });

  test('una opción que no es un servidor local se ignora y se dice (la CSP no la dejaría conectar)', () => {
    expect(pickRoomsUrl('ws://malo.example:8787', PROD)).toEqual({ url: PROD, ignoredFlag: true });
    expect(pickRoomsUrl('wss://otro.example', PROD)).toEqual({ url: PROD, ignoredFlag: true });
    expect(pickRoomsUrl('ws://localhost.malo.example', '')).toEqual({ url: null, ignoredFlag: true });
  });

  test('en la versión publicada no vale ni un servidor local (su CSP lo bloquearía)', () => {
    expect(pickRoomsUrl('ws://127.0.0.1:8787', PROD, { release: true })).toEqual({ url: PROD, ignoredFlag: true });
    expect(pickRoomsUrl(undefined, PROD, { release: true })).toEqual({ url: PROD, ignoredFlag: false });
  });

  test('la dirección de rooms.json vale: con una errata la app se quedaría sin salas sin decir por qué', () => {
    expect(url(undefined, rooms.url)).toBe(rooms.url);
  });
});
