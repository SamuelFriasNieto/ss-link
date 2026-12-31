import { describe, expect, test } from 'vitest';
import { contentSecurityPolicy } from '../../src/build/csp';

const directive = (csp: string, name: string) =>
  csp
    .split(';')
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `));

describe('contentSecurityPolicy', () => {
  test('la ventana solo puede conectar con el servidor de salas configurado y con uno local', () => {
    const csp = contentSecurityPolicy('wss://ss-link-salas.ejemplo.workers.dev/');
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' wss://ss-link-salas.ejemplo.workers.dev ws://localhost:* ws://127.0.0.1:*");
    expect(directive(csp, 'default-src')).toBe("default-src 'self'");
    expect(directive(csp, 'script-src')).toBe("script-src 'self'");
  });

  test('sin servidor configurado, solo el local', () => {
    expect(directive(contentSecurityPolicy(''), 'connect-src')).toBe("connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
  });

  test('una dirección configurada rara no cuela directivas ni orígenes', () => {
    const csp = contentSecurityPolicy('wss://a.example; script-src *');
    expect(csp).not.toContain('script-src *');
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
    expect(directive(contentSecurityPolicy('https://web.example'), 'connect-src')).toBe("connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
    expect(directive(contentSecurityPolicy('wss://*'), 'connect-src')).toBe("connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
    expect(directive(contentSecurityPolicy('wss://salas.example:99999'), 'connect-src')).toBe("connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
    for (const odd of ['wss://999.1.1.1', 'wss://1.2.3.4.5', 'wss://salas.example:0']) {
      expect(directive(contentSecurityPolicy(odd), 'connect-src'), odd).toBe("connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
    }
  });

  test('la versión publicada solo conecta con el servidor configurado, nunca con uno local', () => {
    const csp = contentSecurityPolicy('wss://ss-link-salas.ejemplo.workers.dev', { release: true });
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' wss://ss-link-salas.ejemplo.workers.dev");
    expect(directive(contentSecurityPolicy('', { release: true }), 'connect-src')).toBe("connect-src 'self'");
  });
});
