import { describe, expect, test } from 'vitest';
import { pickRoomsUrl } from '../../src/main/rooms-url';

const PROD = 'wss://ss-link-salas.ejemplo.workers.dev';

describe('pickRoomsUrl', () => {
  test('sin opción, la dirección configurada (solo wss://); sin configurar, ninguna', () => {
    expect(pickRoomsUrl(undefined, PROD)).toBe(PROD);
    expect(pickRoomsUrl(undefined, `${PROD}/`)).toBe(PROD);
    expect(pickRoomsUrl(undefined, '')).toBeNull();
    expect(pickRoomsUrl(undefined, 'ws://inseguro.example')).toBeNull();
    expect(pickRoomsUrl(undefined, 'wss://con espacios')).toBeNull();
    expect(pickRoomsUrl(undefined, 'wss://*')).toBeNull();
    expect(pickRoomsUrl(undefined, 'wss://a.example/ruta')).toBeNull();
    expect(pickRoomsUrl(undefined, 'wss://salas.example:8443')).toBe('wss://salas.example:8443');
  });

  test('--rooms-url solo vale para un servidor local, en desarrollo', () => {
    expect(pickRoomsUrl('ws://127.0.0.1:8787', PROD)).toBe('ws://127.0.0.1:8787');
    expect(pickRoomsUrl('ws://localhost:8787/', '')).toBe('ws://localhost:8787');
  });

  test('una opción que no es un servidor local se ignora (la CSP no la dejaría conectar)', () => {
    expect(pickRoomsUrl('ws://malo.example:8787', PROD)).toBe(PROD);
    expect(pickRoomsUrl('wss://otro.example', PROD)).toBe(PROD);
    expect(pickRoomsUrl('ws://localhost.malo.example', '')).toBeNull();
  });
});
