import { isRoomId, MEMORY, NETWORK, PortRegistry, ROM, ROOM_LIMITS, startSession, UI_BRIDGE } from '@ss-link/core';
import { loadVersions as loadGen4 } from '@ss-link/engine-pokemon-gen4';
import { loadVersions as loadGen5 } from '@ss-link/engine-pokemon-gen5';
import { expect, test } from 'vitest';
import { plugins } from '../src/plugins';
import { gameWarnings } from '../src/renderer/game-warning';
import { isAppChannel } from '../src/renderer/room-link';

// Los ids van en el anuncio de juego (ADR 0013): si alguno no cupiera, ese jugador desaparecería de la sala sin aviso.
test('los ids de sistemas, familias, motores, versiones y funcionalidades caben en la sala', () => {
  const ids = [
    ...plugins.systems.map((p) => p.id),
    ...plugins.families.map((p) => p.id),
    ...plugins.engines.map((p) => p.id),
    ...plugins.features.map((p) => p.id),
    ...[...loadGen4(), ...loadGen5()].map((v) => v.id),
  ];
  for (const id of ids) expect(isRoomId(id), id).toBe(true);
  expect(plugins.features.length).toBeLessThanOrEqual(ROOM_LIMITS.features);
});

// Los canales `app.*` de la sala son de la app (ADR 0019): una funcionalidad con ese id no podría hablar por la sala.
test('ninguna funcionalidad usa un id de canal reservado a la app', () => {
  for (const f of plugins.features) expect(isAppChannel(f.id), f.id).toBe(false);
});

// El explorador de memoria era una herramienta de desarrollo: para buscar direcciones están las de `tools/`.
test('la app no lleva el explorador de memoria', () => {
  expect(plugins.features.map((f) => f.id)).not.toContain('memory-explorer');
});

/** Una sesión con la ROM de ese código, con los puertos justos. */
function sessionOf(gameCode: string) {
  const match = plugins.engines.map((e) => e.identify({ sha1: '', header: { title: '', gameCode }, systemId: 'nds' })).find((m) => m);
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, { channel: () => ({ post: () => {}, on: () => ({ dispose() {} }) }) });
  ports.set(MEMORY, { regions: () => [{ name: 'main', base: 0x02000000, size: 0x400000 }], read: () => null, write: () => false, writeCode: () => false, checkpoint: () => null });
  ports.set(ROM, { read: async () => new Uint8Array() });
  ports.set(NETWORK, { channel: () => ({ send: () => {}, on: () => ({ dispose() {} }) }), peers: () => [], onPeers: () => ({ dispose() {} }) } as never);
  return startSession({ rom: { sha1: '', header: { title: '', gameCode }, systemId: 'nds' }, match: match! }, plugins, ports);
}

// Platino aún no ofrece la historia ni los combates en pareja, pero ninguna funcionalidad entera depende de eso.
test('con Platino, todas las funcionalidades están disponibles y la columna no avisa de nada', () => {
  const session = sessionOf('CPUS');
  expect(session.features.map((f) => f.id)).toContain('friends-on-map');
  expect(gameWarnings({ level: 'exact', features: session.features })).toEqual([]);
  session.dispose();
});

test.each([['Diamante', 'ADAS'], ['Perla', 'APAE']])('con %s, todas las funcionalidades están disponibles y la columna no avisa de nada', (_, code) => {
  const session = sessionOf(code);
  expect(session.features.map((f) => f.id)).toContain('friends-on-map');
  expect(gameWarnings({ level: 'exact', features: session.features })).toEqual([]);
  session.dispose();
});

// ADR 0062: el selector y la biblioteca guardan estos ids.
test('los juegos de los motores no comparten id ni prefijo', () => {
  const games = plugins.engines.flatMap((e) => e.games);
  expect(games.map((g) => g.id)).toEqual(expect.arrayContaining(['white', 'black']));
  for (const list of [games.map((g) => g.id), games.flatMap((g) => g.prefixes)]) expect(new Set(list).size).toBe(list.length);
});

// Blanco y Negro solo leen por ahora: lo que no está hecho no se ofrece y dice por qué.
test.each([['Blanco', 'IRAS'], ['Negro', 'IRBS']])('con %s están «Tu equipo», los amigos y el rival, y lo demás dice por qué no', (_, code) => {
  const session = sessionOf(code);
  const status = new Map(session.features.map((f) => [f.id, f]));
  for (const id of ['status-panel', 'friend-panel', 'encounter-panel']) expect(status.get(id)?.available, id).toBe(true);
  for (const id of ['friends-on-map', 'wild-panel', 'item-panel']) expect(status.get(id), id).toMatchObject({ available: false, reason: 'Todavía no está hecho para este juego' });
  session.dispose();
});
