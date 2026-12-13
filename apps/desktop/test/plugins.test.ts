import { isRoomId, ROOM_LIMITS } from '@ss-link/core';
import { loadVersions } from '@ss-link/engine-pokemon-hgss';
import { expect, test } from 'vitest';
import { plugins } from '../src/plugins';
import { isAppChannel } from '../src/renderer/room-link';

// Los ids van en el anuncio de juego (ADR 0013): si alguno no cupiera, ese jugador desaparecería de la sala sin aviso.
test('los ids de sistemas, familias, motores, versiones y funcionalidades caben en la sala', () => {
  const ids = [
    ...plugins.systems.map((p) => p.id),
    ...plugins.families.map((p) => p.id),
    ...plugins.engines.map((p) => p.id),
    ...plugins.features.map((p) => p.id),
    ...loadVersions().map((v) => v.id),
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
